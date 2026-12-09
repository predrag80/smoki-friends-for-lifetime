-- CreateIndex
CREATE INDEX "GenerationJob_inputAssetId_idx" ON "GenerationJob"("inputAssetId");

-- CreateIndex
CREATE INDEX "GenerationJob_outputAssetId_idx" ON "GenerationJob"("outputAssetId");

-- CreateIndex
CREATE INDEX "GenerationJob_type_createdAt_idx" ON "GenerationJob"("type", "createdAt");

-- CreateIndex
CREATE INDEX "Moment_sourcePhotoId_idx" ON "Moment"("sourcePhotoId");

-- CreateIndex
CREATE INDEX "ShareLink_momentId_idx" ON "ShareLink"("momentId");

-- CreateIndex
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");
