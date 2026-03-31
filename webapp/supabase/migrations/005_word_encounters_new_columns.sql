-- Add columns introduced by the two-axis knowledge model and vocabulary UI.
-- These columns were added to the Drizzle schema but not yet migrated.

ALTER TABLE word_encounters
  ADD COLUMN IF NOT EXISTS manual_adjustment integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_translation text,
  ADD COLUMN IF NOT EXISTS sightings jsonb DEFAULT '[]'::jsonb;
