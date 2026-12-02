-- Phase 7: 9:16 film versions made on request and public share links to films.

-- AlterEnum
ALTER TYPE "GenerationJobType" ADD VALUE 'FILM_VERTICAL';

-- AlterTable
ALTER TABLE "Film" ADD COLUMN     "verticalAssetId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Film_verticalAssetId_key" ON "Film"("verticalAssetId");

-- CreateIndex
CREATE INDEX "ShareLink_filmId_idx" ON "ShareLink"("filmId");

-- AddForeignKey
ALTER TABLE "Film" ADD CONSTRAINT "Film_verticalAssetId_fkey" FOREIGN KEY ("verticalAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

