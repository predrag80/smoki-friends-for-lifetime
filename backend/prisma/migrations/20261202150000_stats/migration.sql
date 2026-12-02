-- AlterTable
ALTER TABLE "GenerationJob" ADD COLUMN     "candidates" INTEGER,
ADD COLUMN     "qaPassed" BOOLEAN,
ADD COLUMN     "qaProblems" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "DailyStat" (
    "day" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "dimension" TEXT NOT NULL DEFAULT '',
    "value" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "DailyStat_pkey" PRIMARY KEY ("day","metric","dimension")
);

-- CreateIndex
CREATE INDEX "DailyStat_metric_day_idx" ON "DailyStat"("metric", "day");

