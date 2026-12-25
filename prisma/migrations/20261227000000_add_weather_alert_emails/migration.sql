-- Opt-in weather warning emails, and what was last sent (so the same warning is not repeated).
ALTER TABLE "UserProfile" ADD COLUMN "emailAlerts" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "UserProfile" ADD COLUMN "lastAlertEmailAt" TIMESTAMP(3);
ALTER TABLE "UserProfile" ADD COLUMN "lastAlertKey" TEXT;
