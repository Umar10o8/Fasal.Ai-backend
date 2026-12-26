-- The language the user last used the app in; emails are written in it.
ALTER TABLE "UserProfile" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
