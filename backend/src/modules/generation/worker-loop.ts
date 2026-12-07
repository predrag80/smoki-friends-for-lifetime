import { hostname } from "node:os";

import { getEnv } from "../../config/env.js";
import { withCostMeter } from "../../lib/cost-meter.js";
import { prisma } from "../../lib/prisma.js";
import { acquireProviderSlot } from "../../lib/provider-gate.js";
import { recordStat } from "../../lib/stats.js";
import { closeExpiredUnverifiedAccounts, deleteOldAuthTokens } from "../auth/accounts.js";
import { sendGuardianControlEmails } from "../guardian/control.js";
import { sendReminders } from "../reminders/data.js";
import { claimNextJob, processJob, purgeDeletedAccounts, requeueStaleJobs } from "./jobs.js";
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

/** Starts the job and housekeeping loops. Returns a function that stops them and waits for running jobs. */
export function startGenerationWorker(logger: Logger): () => Promise<void> {
  const env = getEnv();
  const workerId = `${hostname()}:${process.pid}`;
  const provider = getAiProvider();
  const running = new Set<Promise<void>>();
  let stopped = false;

  async function tick() {
    if (stopped) return;
    while (running.size < env.WORKER_CONCURRENCY) {
      if (!(await acquireProviderSlot())) break;
      const jobId = await claimNextJob(workerId);
      if (!jobId) break;
      const task = withCostMeter(
        () => processJob(jobId, provider, logger),
        (microUsd) => chargeJob(jobId, microUsd)
      )
        .catch((error: unknown) => logger.error({ err: error, jobId }, "Job crashed"))
        .finally(() => running.delete(task));
      running.add(task);
    }
  }

  const jobTimer = setInterval(() => {
    tick().catch((error: unknown) => logger.error({ err: error }, "Job polling failed"));
  }, env.JOB_POLL_INTERVAL_MS);

  const staleTimer = setInterval(() => {
    requeueStaleJobs()
      .then((count) => count && logger.info({ count }, "Requeued stale jobs"))
      .catch((error: unknown) => logger.error({ err: error }, "Stale job check failed"));
  }, 60 * 1000);

  // Accounts never verified are closed first (UNVERIFIED_ACCOUNT_DAYS), so the same run purges them.
  const purge = () =>
    closeExpiredUnverifiedAccounts()
      .then((count) => count && logger.info({ count }, "Unverified accounts closed"))
      .then(() => deleteOldAuthTokens())
      .then(() => sendGuardianControlEmails(logger))
      .then(() => purgeDeletedAccounts(logger))
      .catch((error: unknown) => logger.error({ err: error }, "Account purge failed"));
  void purge();
  const purgeTimer = setInterval(purge, env.ACCOUNT_PURGE_INTERVAL_MINUTES * 60 * 1000);

  // Reminder emails (phase 7): only during the campaign and only with marketing consent.
  const remind = () => sendReminders(logger).catch((error: unknown) => logger.error({ err: error }, "Reminder emails failed"));
  const reminderTimer = setInterval(remind, env.REMINDER_INTERVAL_MINUTES * 60 * 1000);

  logger.info({ workerId, provider: provider.name, concurrency: env.WORKER_CONCURRENCY }, "Generation worker started");

  return async () => {
    stopped = true;
    clearInterval(jobTimer);
    clearInterval(staleTimer);
    clearInterval(purgeTimer);
    clearInterval(reminderTimer);
    await Promise.allSettled([...running]);
  };
}
