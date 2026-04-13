-- Enable RLS on tables added after 004_rls_remaining_tables.sql.
-- These tables are only accessed server-side via Drizzle (direct Postgres as
-- superuser, which bypasses RLS), so no PostgREST policies are needed — RLS
-- blocks all Data API (anon/authenticated key) access.

ALTER TABLE word_encounters ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
