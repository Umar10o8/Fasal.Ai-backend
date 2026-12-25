-- A recommendation or scan can be tied to one of the user's saved fields.
-- Deleting the field keeps the history and clears the link.
ALTER TABLE "FertilizerRecommendation" ADD COLUMN "fieldId" TEXT;
ALTER TABLE "DiseaseScan" ADD COLUMN "fieldId" TEXT;
ALTER TABLE "PestScan" ADD COLUMN "fieldId" TEXT;

CREATE INDEX "FertilizerRecommendation_fieldId_idx" ON "FertilizerRecommendation"("fieldId");
CREATE INDEX "DiseaseScan_fieldId_idx" ON "DiseaseScan"("fieldId");
CREATE INDEX "PestScan_fieldId_idx" ON "PestScan"("fieldId");

ALTER TABLE "FertilizerRecommendation" ADD CONSTRAINT "FertilizerRecommendation_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "FieldRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DiseaseScan" ADD CONSTRAINT "DiseaseScan_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "FieldRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PestScan" ADD CONSTRAINT "PestScan_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "FieldRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
