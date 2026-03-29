-- Add role column to user_preferences for dev/admin feature gating
ALTER TABLE "user_preferences" ADD COLUMN "role" text DEFAULT 'user' NOT NULL;
