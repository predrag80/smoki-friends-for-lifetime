-- Phase 7: Novosti (read state, film ready time), "film is ready" emails and reminder emails with one-click
-- unsubscribe.

-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('FIRST_STORY', 'NEW_MOMENT', 'INVITE_FRIEND');

-- AlterEnum
ALTER TYPE "AuthTokenPurpose" ADD VALUE 'UNSUBSCRIBE';

-- AlterTable
ALTER TABLE "Film" ADD COLUMN     "notifiedAt" TIMESTAMP(3),
ADD COLUMN     "readyAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "newsSeenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ReminderLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReminderLog_userId_sentAt_idx" ON "ReminderLog"("userId", "sentAt");

-- AddForeignKey
ALTER TABLE "ReminderLog" ADD CONSTRAINT "ReminderLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Films that already exist count as ready and already announced (no emails for them after the deploy).
UPDATE "Film" SET "readyAt" = "updatedAt", "notifiedAt" = CURRENT_TIMESTAMP WHERE "videoAssetId" IS NOT NULL;
