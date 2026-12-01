-- V2 step 2a: several stories per user. A story is the Smoki moment the user picked plus up to three frames
-- (one Moment per life period inside the story instead of one per user).

-- CreateEnum
CREATE TYPE "SmokiMoment" AS ENUM ('MOVIE', 'MUSIC', 'GAMING', 'CHEERING', 'SURPRISE');

-- CreateTable
CREATE TABLE "Story" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "moment" "SmokiMoment" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Story_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Story_userId_createdAt_idx" ON "Story"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing frames: one story per user. The moment is guessed from the scene of the "Danas" frame (or the oldest
-- frame) with the V2 mapping; scenes outside every moment become "Iznenadi me".
INSERT INTO "Story" ("id", "userId", "moment", "createdAt", "updatedAt")
SELECT
    gen_random_uuid()::text,
    m."userId",
    (CASE (array_agg(m."sceneId" ORDER BY (m."period" = 'TODAY') DESC, m."createdAt" ASC))[1]
        WHEN 'movie-night-couch' THEN 'MOVIE'
        WHEN 'evening-for-two' THEN 'MOVIE'
        WHEN 'music-afternoon' THEN 'MUSIC'
        WHEN 'home-gaming' THEN 'GAMING'
        WHEN 'card-games-at-home' THEN 'GAMING'
        WHEN 'match-in-living-room' THEN 'CHEERING'
        WHEN 'match-in-cafe' THEN 'CHEERING'
        WHEN 'local-stands' THEN 'CHEERING'
        WHEN 'post-match-celebration' THEN 'CHEERING'
        ELSE 'SURPRISE'
    END)::"SmokiMoment",
    MIN(m."createdAt"),
    CURRENT_TIMESTAMP
FROM "Moment" m
GROUP BY m."userId";

-- AlterTable
ALTER TABLE "Moment" ADD COLUMN "storyId" TEXT;
UPDATE "Moment" m SET "storyId" = s."id" FROM "Story" s WHERE s."userId" = m."userId";
ALTER TABLE "Moment" ALTER COLUMN "storyId" SET NOT NULL;

-- One frame per period inside a story (was: per user).
DROP INDEX "Moment_userId_period_key";
CREATE UNIQUE INDEX "Moment_storyId_period_key" ON "Moment"("storyId", "period");
CREATE INDEX "Moment_userId_idx" ON "Moment"("userId");

-- AddForeignKey
ALTER TABLE "Moment" ADD CONSTRAINT "Moment_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
