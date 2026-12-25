-- CreateTable
CREATE TABLE "DiseaseScan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "predicted" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "top3" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiseaseScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PestScan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "topPest" TEXT,
    "summary" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PestScan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiseaseScan_userId_createdAt_idx" ON "DiseaseScan"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PestScan_userId_createdAt_idx" ON "PestScan"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "DiseaseScan" ADD CONSTRAINT "DiseaseScan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PestScan" ADD CONSTRAINT "PestScan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
