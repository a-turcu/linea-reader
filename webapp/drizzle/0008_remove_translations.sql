-- 0008_remove_translations.sql
-- Removes tables and columns related to the old parallel-translation pipeline

-- Drop translation_records table (no cross-user caching needed)
DROP TABLE IF EXISTS "translation_records";

-- Remove translation_hidden column from user_books
ALTER TABLE "user_books" DROP COLUMN IF EXISTS "translation_hidden";

-- Simplify word_encounters: drop retention model and alignment columns
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "encounter_timestamps";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "hover_count";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "hover_timestamps";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "lookup_timestamps";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "correction_count";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "frequency_tier";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "manual_adjustment";
ALTER TABLE "word_encounters" DROP COLUMN IF EXISTS "sightings";
