-- Default sample books available to all users
CREATE TABLE IF NOT EXISTS default_books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  source_language TEXT NOT NULL,
  target_language TEXT NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Track dismissed default books per user
CREATE TABLE IF NOT EXISTS dismissed_default_books (
  user_id UUID NOT NULL,
  default_book_id UUID NOT NULL REFERENCES default_books(id) ON DELETE CASCADE,
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, default_book_id)
);

-- RLS policies
ALTER TABLE default_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE dismissed_default_books ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can read default_books"
  ON default_books FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Users can read own dismissed_default_books"
  ON dismissed_default_books FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own dismissed_default_books"
  ON dismissed_default_books FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own dismissed_default_books"
  ON dismissed_default_books FOR DELETE
  USING (auth.uid() = user_id);
