import type { Prisma } from "@prisma/client";

/**
 * Serialises a check and the insert that follows it (e.g. "fewer than 3 stories today" then a new story) for one key,
 * across all API processes: a Postgres advisory lock held until the transaction ends. Without it, parallel requests
 * all pass the check before any of them inserts, and paid AI jobs exceed the limits.
 */
export async function lockKey(tx: Prisma.TransactionClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}::text))`;
}
