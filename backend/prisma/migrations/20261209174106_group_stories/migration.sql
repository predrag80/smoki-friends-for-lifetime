-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "group" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "StoryParticipant" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoryParticipant_userId_idx" ON "StoryParticipant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "StoryParticipant_storyId_userId_key" ON "StoryParticipant"("storyId", "userId");

-- AddForeignKey
ALTER TABLE "StoryParticipant" ADD CONSTRAINT "StoryParticipant_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryParticipant" ADD CONSTRAINT "StoryParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
