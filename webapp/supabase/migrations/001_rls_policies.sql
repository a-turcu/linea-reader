-- Enable RLS on all tables
ALTER TABLE books ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE translation_records ENABLE ROW LEVEL SECURITY;

-- Books: anyone authenticated can read (books are shared), only insert if authenticated
CREATE POLICY "Authenticated users can read books" ON books
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can insert books" ON books
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- User books: users can only access their own records
CREATE POLICY "Users can read own user_books" ON user_books
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own user_books" ON user_books
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own user_books" ON user_books
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own user_books" ON user_books
  FOR DELETE USING (auth.uid() = user_id);

-- Translation records: accessible by authenticated users (shared data)
CREATE POLICY "Authenticated users can read translation_records" ON translation_records
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can insert translation_records" ON translation_records
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
