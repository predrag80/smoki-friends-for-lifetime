import { getEnv, adminEmails } from "../../config/env.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { connectRedisClient } from "../../lib/redis.js";
import { takeLimit } from "../../lib/throttle.js";

type Logger = { info: (obj: object, msg?: string) => void; error: (obj: object, msg?: string) => void };

/**
 * Email alerts to ADMIN_EMAILS until real monitoring arrives (phase 9; decided 2026-12-09): a job waiting too long,
 * no worker, many failed jobs. Checked by the API process (it still runs when the worker does not), each kind at most
 * once an hour.
 */
export type AlertKind = "QUEUE_WAITING" | "WORKER_DOWN" | "JOBS_FAILING";
export type Alert = { kind: AlertKind; detail: string };

export type AlertState = {
  /** How long the oldest due job has been waiting in the queue (ms), null when none is waiting. */
  oldestWaitingMs: number | null;
  waiting: number;
  /** Jobs that finished in the last 15 minutes, and how many of them failed. */
  finished: number;
  failed: number;
  /** null when it cannot be told (no Valkey). */
  workerAlive: boolean | null;
};

const QUEUE_WAIT_ALERT_MS = 10 * 60 * 1000;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const WORKER_ALIVE_KEY = "sffl:worker:alive";

export function alertsFor(state: AlertState): Alert[] {
  const alerts: Alert[] = [];
  if (state.workerAlive === false) {
    alerts.push({ kind: "WORKER_DOWN", detail: "Worker se nije javio više od 3 minuta." });
  }
  if (state.oldestWaitingMs !== null && state.oldestWaitingMs >= QUEUE_WAIT_ALERT_MS) {
    const minutes = Math.round(state.oldestWaitingMs / 60000);
    alerts.push({ kind: "QUEUE_WAITING", detail: `${state.waiting} poslova čeka u redu, najstariji ${minutes} min.` });
  }
  if (state.failed >= 5 && state.failed >= state.finished * 0.3) {
    const detail = `${state.failed} od ${state.finished} poslova u poslednjih 15 min nije uspelo.`;
    alerts.push({ kind: "JOBS_FAILING", detail });
  }
  return alerts;
}

/** Worker: "still here", every minute (the key expires after 3 minutes without it). */
export async function markWorkerAlive(): Promise<void> {
  const redis = await connectRedisClient().catch(() => null);
  await redis?.set(WORKER_ALIVE_KEY, String(Date.now()), "EX", 180).catch(() => undefined);
}

async function workerAlive(): Promise<boolean | null> {
  const redis = await connectRedisClient().catch(() => null);
  if (!redis) return null;
  try {
    return (await redis.exists(WORKER_ALIVE_KEY)) === 1;
  } catch {
    return null;
  }
}

async function loadAlertState(now = new Date()): Promise<AlertState> {
  const since = new Date(now.getTime() - FAILURE_WINDOW_MS);
  const [waiting, oldest, finished, failed, alive] = await Promise.all([
    prisma.generationJob.count({ where: { status: "QUEUED", runAfter: { lte: now } } }),
    prisma.generationJob.findFirst({
      where: { status: "QUEUED", runAfter: { lte: now } },
      orderBy: { runAfter: "asc" },
      select: { runAfter: true }
    }),
    prisma.generationJob.count({ where: { finishedAt: { gt: since } } }),
    prisma.generationJob.count({ where: { status: "FAILED", finishedAt: { gt: since } } }),
    workerAlive()
  ]);
  return {
    oldestWaitingMs: oldest ? now.getTime() - oldest.runAfter.getTime() : null,
    waiting,
    finished,
    failed,
    workerAlive: alive
  };
}

const lastSent = new Map<AlertKind, number>();

/** Sends the alerts that apply now, each kind at most once an hour (per process and, with Valkey, per server). */
export async function checkAlerts(logger: Logger): Promise<void> {
  const env = getEnv();
  const recipients = [...adminEmails(env)];
  if (recipients.length === 0) return;
  for (const alert of alertsFor(await loadAlertState())) {
    if (Date.now() - (lastSent.get(alert.kind) ?? 0) < 60 * 60 * 1000) continue;
    if (!(await takeLimit({ key: `alert:${alert.kind}`, max: 1, windowSeconds: 60 * 60 }))) continue;
    lastSent.set(alert.kind, Date.now());
    logger.error({ alert: alert.kind, detail: alert.detail }, "Admin alert");
    const subject = `[Smoki FFL] Upozorenje: ${alert.kind}`;
    const text = [
      alert.detail,
      "",
      `Server: ${env.API_URL}`,
      `Statistika: ${env.APP_URL}/admin`,
      "",
      "Automatska poruka, najviše jednom na sat."
    ].join("\n");
    for (const to of recipients) {
      await sendMail({ to, subject, text, html: `<pre>${text.replace(/</g, "&lt;")}</pre>` }, logger);
    }
  }
}
