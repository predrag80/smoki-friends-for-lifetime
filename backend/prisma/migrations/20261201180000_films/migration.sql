-- Phase 5: films (story, group and master films), montages rendered by the worker. Replaces the unused v1
-- FinalFilm (one automatic film per user); jobs and share links point to Film.

-- CreateEnum
CREATE TYPE "FilmKind" AS ENUM ('STORY', 'SHARED', 'MASTER');

-- CreateEnum
CREATE TYPE "FilmStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- AlterEnum
ALTER TYPE "GenerationJobType" ADD VALUE 'FILM';

-- DropForeignKey
ALTER TABLE "FinalFilm" DROP CONSTRAINT "FinalFilm_userId_fkey";

-- DropForeignKey
ALTER TABLE "FinalFilm" DROP CONSTRAINT "FinalFilm_videoAssetId_fkey";

-- DropForeignKey
ALTER TABLE "GenerationJob" DROP CONSTRAINT "GenerationJob_finalFilmId_fkey";

-- DropForeignKey
ALTER TABLE "ShareLink" DROP CONSTRAINT "ShareLink_finalFilmId_fkey";

-- AlterTable
ALTER TABLE "GenerationJob" DROP COLUMN "finalFilmId",
ADD COLUMN     "filmId" TEXT;

-- AlterTable
ALTER TABLE "ShareLink" DROP COLUMN "finalFilmId",
ADD COLUMN     "filmId" TEXT;

-- DropTable
DROP TABLE "FinalFilm";

-- DropEnum
DROP TYPE "FinalFilmStatus";

-- CreateTable
CREATE TABLE "Film" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "FilmKind" NOT NULL,
    "storyId" TEXT,
    "sharedMomentId" TEXT,
    "status" "FilmStatus" NOT NULL DEFAULT 'PENDING',
    "videoAssetId" TEXT,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Film_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FilmFrame" (
    "id" TEXT NOT NULL,
    "filmId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "momentId" TEXT,
    "sharedMomentId" TEXT,

    CONSTRAINT "FilmFrame_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Film_storyId_key" ON "Film"("storyId");

-- CreateIndex
CREATE UNIQUE INDEX "Film_sharedMomentId_key" ON "Film"("sharedMomentId");

-- CreateIndex
CREATE UNIQUE INDEX "Film_videoAssetId_key" ON "Film"("videoAssetId");

-- CreateIndex
CREATE INDEX "Film_userId_kind_createdAt_idx" ON "Film"("userId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "FilmFrame_momentId_idx" ON "FilmFrame"("momentId");

-- CreateIndex
CREATE INDEX "FilmFrame_sharedMomentId_idx" ON "FilmFrame"("sharedMomentId");

-- CreateIndex
CREATE UNIQUE INDEX "FilmFrame_filmId_position_key" ON "FilmFrame"("filmId", "position");

-- CreateIndex
CREATE INDEX "GenerationJob_filmId_idx" ON "GenerationJob"("filmId");

-- AddForeignKey
ALTER TABLE "GenerationJob" ADD CONSTRAINT "GenerationJob_filmId_fkey" FOREIGN KEY ("filmId") REFERENCES "Film"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Film" ADD CONSTRAINT "Film_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Film" ADD CONSTRAINT "Film_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Film" ADD CONSTRAINT "Film_sharedMomentId_fkey" FOREIGN KEY ("sharedMomentId") REFERENCES "SharedMoment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Film" ADD CONSTRAINT "Film_videoAssetId_fkey" FOREIGN KEY ("videoAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FilmFrame" ADD CONSTRAINT "FilmFrame_filmId_fkey" FOREIGN KEY ("filmId") REFERENCES "Film"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FilmFrame" ADD CONSTRAINT "FilmFrame_momentId_fkey" FOREIGN KEY ("momentId") REFERENCES "Moment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FilmFrame" ADD CONSTRAINT "FilmFrame_sharedMomentId_fkey" FOREIGN KEY ("sharedMomentId") REFERENCES "SharedMoment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_filmId_fkey" FOREIGN KEY ("filmId") REFERENCES "Film"("id") ON DELETE CASCADE ON UPDATE CASCADE;

