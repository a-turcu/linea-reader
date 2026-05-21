-- 0009_nuke_dead_tables.sql
-- Comprehensive cleanup:
--   - Removes the dead usage_logs table (nothing writes to it)
--   - Removes remaining translation_records table (from unapplied migration 0008)
--   - Removes translation_hidden from user_books (from unapplied migration 0008)
--   - Creates word_encounters if missing (from unapplied migration 0005)
--   - Adds role to user_preferences if missing (from unapplied migration 0007)
--   - Drops obsolete retention/alignment columns from word_encounters (from unapplied 0006/0008)

-- DROP dead tables

DROP TABLE IF EXISTS "usage_logs";
DROP TABLE IF EXISTS "translation_records";

-- DROP obsolete column from user_books

ALTER TABLE "user_books" DROP COLUMN IF EXISTS "translation_hidden";

-- CREATE word_encounters if missing (safe if already exists)

CREATE TABLE IF NOT EXISTS "word_encounters" (
  "user_id" uuid NOT NULL,
  "surface_form" text NOT NULL,
  "language" text NOT NULL,
  "lemma" text,
  "type" text DEFAULT 'word' NOT NULL,
  "encounter_count" integer DEFAULT 0 NOT NULL,
  "lookup_count" integer DEFAULT 0 NOT NULL,
  "book_ids" text[] DEFAULT '{}' NOT NULL,
  "first_seen" timestamp with time zone NOT NULL,
  "last_seen" timestamp with time zone NOT NULL,
  "last_lookup" timestamp with time zone,
  "last_context" text,
  "last_translation" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "word_encounters_pkey" PRIMARY KEY ("user_id", "surface_form", "language")
);

-- ADD columns that may be missing if table already existed from partial migration

ALTER TABLE "word_encounters" ADD COLUMN IF NOT EXISTS "last_translation" text;
ALTER TABLE "word_encounters" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;

-- Index for user+language vocab queries

CREATE INDEX IF NOT EXISTS "word_encounters_user_language_idx" ON "word_encounters" ("user_id", "language");

-- ADD role to user_preferences (from unapplied migration 0007)

ALTER TABLE "user_preferences" ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'user' NOT NULL;

-- DROP obsolete retention/alignment columns from word_encounters

ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "encounter_timestamps";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "hover_count";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "hover_timestamps";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "lookup_timestamps";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "correction_count";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "frequency_tier";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "manual_adjustment";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "sightings";
