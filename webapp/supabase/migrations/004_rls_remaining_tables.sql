-- Enable RLS on tables missed in 001_rls_policies.sql
-- These tables are only accessed server-side via Drizzle (direct Postgres),
-- so no PostgREST policies are needed — RLS blocks all Data API access.

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE default_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE dismissed_default_books ENABLE ROW LEVEL SECURITY;
