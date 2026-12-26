-- Harvest profit estimates, and the reference market rates an admin keeps.
CREATE TABLE "ProfitEstimate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fieldId" TEXT,
    "crop" TEXT NOT NULL,
    "yieldMaunds" DOUBLE PRECISION NOT NULL,
    "totalCost" DOUBLE PRECISION NOT NULL,
    "marketRate" DOUBLE PRECISION NOT NULL,
    "profit" DOUBLE PRECISION NOT NULL,
    "input" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfitEstimate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProfitEstimate_userId_createdAt_idx" ON "ProfitEstimate"("userId", "createdAt");
CREATE INDEX "ProfitEstimate_fieldId_idx" ON "ProfitEstimate"("fieldId");

ALTER TABLE "ProfitEstimate" ADD CONSTRAINT "ProfitEstimate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfitEstimate" ADD CONSTRAINT "ProfitEstimate_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "FieldRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "MarketRate" (
    "id" TEXT NOT NULL,
    "crop" TEXT NOT NULL,
    "pricePerMaund" DOUBLE PRECISION NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketRate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketRate_crop_key" ON "MarketRate"("crop");

ALTER TABLE "MarketRate" ADD CONSTRAINT "MarketRate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
