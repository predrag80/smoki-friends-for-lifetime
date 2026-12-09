import { dayInZone, GENERATION_WINDOW_MS } from "@sffl/shared";
import type { Prisma } from "@prisma/client";

import { getEnv } from "../../config/env.js";
import { lockKey } from "../../lib/locks.js";
import { prisma } from "../../lib/prisma.js";
import { isBudgetSpent, isDailyCapReached, isEmailAllowed, parseAllowedEmails } from "./guard.js";

export type AiGuardFailure = { status: 403 | 429; code: "AI_NOT_ALLOWED" | "AI_DAILY_CAP_REACHED" };

type Db = Prisma.TransactionClient | typeof prisma;

/** AI photo jobs of the whole server in the rolling 24 h (AI_DAILY_CAP). */
async function aiJobsInWindow(db: Db): Promise<number> {
  return db.generationJob.count({
    where: { type: { in: ["PHOTO", "SHARED_PHOTO"] }, createdAt: { gt: new Date(Date.now() - GENERATION_WINDOW_MS) } }
  });
}

/** Metered AI cost of today (day in STATS_TIME_ZONE, as in the admin report), in micro-USD. */
export async function aiSpentToday(db: Db = prisma, now = new Date()): Promise<number> {
  const day = dayInZone(now, getEnv().STATS_TIME_ZONE);
  const rows = await db.$queryRaw<{ total: bigint | null }[]>`
    SELECT SUM("value") AS "total" FROM "DailyStat" WHERE "metric" = 'cost.micro_usd' AND "day" = ${day}::date`;
  return Number(rows[0]?.total ?? 0);
}

/** True when today's metered AI cost reached AI_DAILY_BUDGET_USD (0 = no budget). */
export async function isAiBudgetSpent(db: Db = prisma): Promise<boolean> {
  const budget = getEnv().AI_DAILY_BUDGET_USD;
  return budget > 0 && isBudgetSpent(await aiSpentToday(db), budget);
}

/**
 * Allow-list and the server-wide limits for real AI generation (see AI_ALLOWED_EMAILS, AI_DAILY_CAP,
 * AI_DAILY_BUDGET_USD). A quick check before the work of a request; routes that queue jobs check the limits again
 * with `aiCapReachedInTx`.
 */
export async function aiGuard(userId: string, options: { checkCap: boolean }): Promise<AiGuardFailure | null> {
  const env = getEnv();
  const allowed = parseAllowedEmails(env.AI_ALLOWED_EMAILS);
  if (allowed.length > 0) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user || !isEmailAllowed(user.email, allowed)) return { status: 403, code: "AI_NOT_ALLOWED" };
  }
  if (options.checkCap) {
    if (env.AI_DAILY_CAP > 0 && isDailyCapReached(await aiJobsInWindow(prisma), env.AI_DAILY_CAP)) {
      return { status: 429, code: "AI_DAILY_CAP_REACHED" };
    }
    if (await isAiBudgetSpent()) return { status: 429, code: "AI_DAILY_CAP_REACHED" };
  }
  return null;
}

/**
 * The server-wide limits checked again inside the transaction that queues `newJobs` AI jobs, under one lock for the
 * whole server, so parallel requests cannot pass AI_DAILY_CAP together.
 */
export async function aiCapReachedInTx(tx: Prisma.TransactionClient, newJobs: number): Promise<boolean> {
  const env = getEnv();
  if (env.AI_DAILY_CAP === 0 && env.AI_DAILY_BUDGET_USD === 0) return false;
  await lockKey(tx, "ai-daily-cap");
  if (env.AI_DAILY_CAP > 0 && (await aiJobsInWindow(tx)) + newJobs > env.AI_DAILY_CAP) return true;
  return isAiBudgetSpent(tx);
}
