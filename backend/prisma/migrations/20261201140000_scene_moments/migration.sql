-- V2 step 2b: scenes belong to a Smoki moment and one life period. The v1 scenes keep NULL and are deactivated by
-- the seed (their photos stay); the 36 v2 scenes are inserted by the seed.

-- AlterTable
ALTER TABLE "Scene" ADD COLUMN     "moment" "SmokiMoment",
ADD COLUMN     "period" "LifePeriod";

-- CreateIndex
CREATE INDEX "Scene_period_isActive_idx" ON "Scene"("period", "isActive");
