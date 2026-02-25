-- Storage bucket RLS policies
-- Buckets 'books' and 'translations' must be created in Supabase dashboard first.

-- Books bucket: public read for default/, user-scoped for user paths
CREATE POLICY "Public read for default books"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'books' AND (storage.foldername(name))[1] = 'default');

CREATE POLICY "Users can read own books"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'books' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can upload own books"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'books' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can update own books"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'books' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can delete own books"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'books' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Translations bucket: user-scoped + default read for pre-translated
CREATE POLICY "Public read for default translations"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'translations' AND (storage.foldername(name))[1] = 'default');

CREATE POLICY "Users can read own translations"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'translations' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can upload own translations"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'translations' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can update own translations"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'translations' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can delete own translations"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'translations' AND auth.uid()::text = (storage.foldername(name))[1]);
