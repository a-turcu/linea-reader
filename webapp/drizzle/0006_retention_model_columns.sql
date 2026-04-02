-- Add retention model columns to word_encounters
-- All have defaults for zero-downtime migration

ALTER TABLE "word_encounters" ADD COLUMN "encounter_timestamps" timestamp with time zone[] DEFAULT '{}' NOT NULL;
ALTER TABLE "word_encounters" ADD COLUMN "hover_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "word_encounters" ADD COLUMN "hover_timestamps" timestamp with time zone[] DEFAULT '{}' NOT NULL;
ALTER TABLE "word_encounters" ADD COLUMN "lookup_timestamps" timestamp with time zone[] DEFAULT '{}' NOT NULL;
