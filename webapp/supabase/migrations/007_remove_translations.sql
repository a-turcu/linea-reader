-- Remove all traces of the translations pipeline
-- Translations bucket is dead (nothing writes to it since chain migration)
-- translation_records table is dropped by Drizzle migration 0009

-- Drop RLS policies for translations bucket
DROP POLICY IF EXISTS "Public read for default translations" ON storage.objects;
DROP POLICY IF EXISTS "Users can read own translations" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own translations" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own translations" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own translations" ON storage.objects;

-- Drop RLS policies for translation_records table (table dropped by Drizzle)
DROP POLICY IF EXISTS "Authenticated users can read translation_records" ON translation_records;
DROP POLICY IF EXISTS "Authenticated users can insert translation_records" ON translation_records;
ALTER TABLE IF EXISTS translation_records NO FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS translation_records DISABLE ROW LEVEL SECURITY;

-- Remove RLS on usage_logs (table dropped by Drizzle migration 0009)
DROP POLICY IF EXISTS "Users can read own usage_logs" ON usage_logs;
DROP POLICY IF EXISTS "Users can insert own usage_logs" ON usage_logs;
ALTER TABLE IF EXISTS usage_logs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS usage_logs DISABLE ROW LEVEL SECURITY;
