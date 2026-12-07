-- AlterTable
ALTER TABLE "GuardianConsent" ADD COLUMN     "controlSentAt" TIMESTAMP(3),
ADD COLUMN     "guardianBirthYear" INTEGER;

-- CreateIndex
CREATE INDEX "GuardianConsent_guardianEmail_idx" ON "GuardianConsent"("guardianEmail");

-- CreateIndex
CREATE INDEX "GuardianConsent_controlSentAt_confirmedAt_idx" ON "GuardianConsent"("controlSentAt", "confirmedAt");
