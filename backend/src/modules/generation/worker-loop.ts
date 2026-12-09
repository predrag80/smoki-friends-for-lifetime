import { hostname } from "node:os";

import { getEnv } from "../../config/env.js";
import { withCostMeter } from "../../lib/cost-meter.js";
import { prisma } from "../../lib/prisma.js";
import { acquireProviderSlot, providerPausedFor } from "../../lib/provider-gate.js";
import { recordStat } from "../../lib/stats.js";
import { closeExpiredUnverifiedAccounts, deleteOldAuthTokens } from "../auth/accounts.js";
import { sendGuardianControlEmails } from "../guardian/control.js";
import { sendReminders } from "../reminders/data.js";
import {
  AI_JOB_TYPES,
  claimNextJob,
  FILM_JOB_TYPES,
  processJob,
  purgeDeletedAccounts,
  releaseJobs,
  requeueStaleJobs,
  touchRunningJobs
} from "./jobs.js";
import { markWorkerAlive } from "../admin/alerts.js";
import { isAiBudgetSpent } from "./ai-guard.js";
import { getAiProvider } from "./providers/index.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

/**
 * Adds the AI cost of one run of a job to the job (all attempts together) and to the daily cost statistics. The job
 * may be gone already (account purged): the cost still counts.
 */
export async function chargeJob(jobId: string, microUsd: number): Promise<void> {
  if (microUsd <= 0) return;
  const rows = await prisma.$queryRaw<{ type: string }[]>`
    UPDATE "GenerationJob" SET "costMicroUsd" = COALESCE("costMicroUsd", 0) + ${microUsd}
    WHERE "id" = ${jobId}
    RETURNING "type"::text AS "type"`;
  await recordStat("cost.micro_usd", { dimension: rows[0]?.type ?? "UNKNOWN", by: microUsd });
}

/** How long a stopping worker waits for running jobs before it gives them back (below compose stop_grace_period). */
const SHUTDOWN_WAIT_MS = 100_000;
const HEARTBEAT_MS = 60_000;
/** A claimed AI job that found no free slot goes back this long, so films behind it can run. */
const NO_SLOT_DELAY_MS = 5_000;

/** Starts the job and housekeeping loops. Returns a function that stops them and waits for or releases running jobs. */
export function startGenerationWorker(logger: Logger): () => Promise<void> {
  const env = getEnv();
  const workerId = `${hostname()}:${process.pid}`;
  const provider = getAiProvider();
  const running = new Set<Promise<void>>();
  let stopped = false;
  let currentTick: Promise<void> | null = null;
  /** Until then only films are claimed (the AI budget of this minute is used up, or the provider answered 429). */
  let aiWaitUntil = 0;
  /** AI_DAILY_BUDGET_USD, read at most once a minute: when it is spent, AI jobs wait for the next day. */
  let budget = { spent: false, checkedAt: 0 };

  async function budgetSpent(): Promise<boolean> {
    if (env.AI_DAILY_BUDGET_USD === 0) return false;
    if (Date.now() - budget.checkedAt > 60_000) {
      const spent = await isAiBudgetSpent().catch(() => budget.spent);
      if (spent && !budget.spent) logger.error({ budgetUsd: env.AI_DAILY_BUDGET_USD }, "AI daily budget spent");
      budget = { spent, checkedAt: Date.now() };
    }
    return budget.spent;
  }

  async function claim() {
    const aiAllowed = Date.now() >= aiWaitUntil && !(await budgetSpent());
    const job = await claimNextJob(workerId, aiAllowed ? null : FILM_JOB_TYPES);
    if (!job || !AI_JOB_TYPES.includes(job.type) || (await acquireProviderSlot())) return job;
    // Claimed first and only then counted, so an idle worker uses none of the budget.
    await releaseJobs(workerId, { jobId: job.id, delayMs: NO_SLOT_DELAY_MS });
    aiWaitUntil = Math.max(Date.now() + providerPausedFor(), (Math.floor(Date.now() / 60000) + 1) * 60000);
    return "retry" as const;
  }

  async function tick() {
    while (!stopped && running.size < env.WORKER_CONCURRENCY) {
      const job = await claim();
      if (job === "retry") continue;
      if (!job) break;
      const task = withCostMeter(
        () => processJob(job.id, provider, logger),
        (microUsd) => chargeJob(job.id, microUsd)
      )
        .catch((error: unknown) => logger.error({ err: error, jobId: job.id }, "Job crashed"))
        .finally(() => running.delete(task));
      running.add(task);
    }
  }

  const jobTimer = setInterval(() => {
    // A slow database or Valkey must not start a second tick next to the running one.
    if (currentTick || stopped) return;
    currentTick = tick()
      .catch((error: unknown) => logger.error({ err: error }, "Job polling failed"))
      .finally(() => {
        currentTick = null;
      });
  }, env.JOB_POLL_INTERVAL_MS);

  void markWorkerAlive();
  const heartbeatTimer = setInterval(() => {
    // For the "worker down" alert of the API (admin/alerts.ts).
    void markWorkerAlive();
    if (running.size === 0) return;
    touchRunningJobs(workerId).catch((error: unknown) => logger.error({ err: error }, "Job heartbeat failed"));
  }, HEARTBEAT_MS);

  const staleTimer = setInterval(() => {
    requeueStaleJobs()
      .then((count) => count && logger.info({ count }, "Requeued stale jobs"))
      .catch((error: unknown) => logger.error({ err: error }, "Stale job check failed"));
  }, 60 * 1000);

  // Accounts never verified are closed first (UNVERIFIED_ACCOUNT_DAYS), so the same run purges them.
  const purge = once(() =>
    closeExpiredUnverifiedAccounts()
      .then((count) => count && logger.info({ count }, "Unverified accounts closed"))
      .then(() => deleteOldAuthTokens())
      .then(() => sendGuardianControlEmails(logger))
      .then(() => purgeDeletedAccounts(logger))
      .catch((error: unknown) => logger.error({ err: error }, "Account purge failed"))
  );
  void purge();
  const purgeTimer = setInterval(purge, env.ACCOUNT_PURGE_INTERVAL_MINUTES * 60 * 1000);

  // Reminder emails (phase 7): only during the campaign and only with marketing consent.
  const remind = once(() =>
    sendReminders(logger).catch((error: unknown) => logger.error({ err: error }, "Reminder emails failed"))
  );
  const reminderTimer = setInterval(remind, env.REMINDER_INTERVAL_MINUTES * 60 * 1000);

  logger.info({ workerId, provider: provider.name, concurrency: env.WORKER_CONCURRENCY }, "Generation worker started");

  return async () => {
    stopped = true;
    clearInterval(jobTimer);
    clearInterval(staleTimer);
    clearInterval(purgeTimer);
    clearInterval(reminderTimer);
    // A tick that is claiming right now adds its job to `running` first.
    await currentTick;
    // Jobs that finish in time are saved; the rest go back to the queue at once (not after JOB_STALE_MINUTES), without
    // using up an attempt.
    const settled = Promise.allSettled([...running]).then(() => true);
    const timedOut = new Promise<false>((done) => setTimeout(() => done(false), SHUTDOWN_WAIT_MS));
    const finished = await Promise.race([settled, timedOut]);
    clearInterval(heartbeatTimer);
    if (!finished) {
      const released = await releaseJobs(workerId).catch(() => 0);
      logger.info({ released }, "Running jobs given back to the queue");
    }
  };
}

/** A periodic task never runs twice at the same time in this process (a long run overlaps the next interval). */
function once(task: () => Promise<unknown>): () => Promise<void> {
  let active = false;
  return async () => {
    if (active) return;
    active = true;
    try {
      await task();
    } finally {
      active = false;
    }
  };
}
