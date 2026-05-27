-- 0010_sense_model.sql
-- Recreate word_encounters with sense model:
--   - UUID primary key
--   - lemma and translation are now required (NOT NULL)
--   - unique constraint on (user_id, lemma, language, translation)

DROP TABLE IF EXISTS word_encounters CASCADE;

CREATE TABLE IF NOT EXISTS word_encounters (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL,
  lemma           TEXT NOT NULL,
  language        TEXT NOT NULL,
  translation     TEXT NOT NULL,
  surface_form    TEXT NOT NULL,
  type            TEXT NOT NULL DEFAULT 'word',
  encounter_count INTEGER NOT NULL DEFAULT 0,
  lookup_count    INTEGER NOT NULL DEFAULT 0,
  book_ids        TEXT[] NOT NULL DEFAULT '{}',
  first_seen      TIMESTAMPTZ NOT NULL,
  last_seen       TIMESTAMPTZ NOT NULL,
  last_lookup     TIMESTAMPTZ,
  last_context    TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, lemma, language, translation)
);

CREATE INDEX idx_we_user_lang ON word_encounters(user_id, language);
