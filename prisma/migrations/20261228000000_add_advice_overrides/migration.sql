-- Corrections to the built-in disease and pest advice, written by an admin (agronomist).
CREATE TABLE "AdviceOverride" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdviceOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdviceOverride_kind_key_lang_field_key" ON "AdviceOverride"("kind", "key", "lang", "field");

ALTER TABLE "AdviceOverride" ADD CONSTRAINT "AdviceOverride_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
