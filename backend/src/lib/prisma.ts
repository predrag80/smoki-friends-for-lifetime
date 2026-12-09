import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient({
  // Error messages without code frames or file paths (they end up in logs, never in responses).
  errorFormat: "minimal",
  // Defaults are 2 s to get a connection and 5 s per transaction; a busy pool at launch needs more headroom.
  transactionOptions: { maxWait: 5_000, timeout: 15_000 }
});
