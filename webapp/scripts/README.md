# Managing Default Books

Default books appear in every user's library automatically. Here's how to add and remove them.

## Prerequisites

- The app running locally (`npm run dev`)
- The translation server running (`cd server && uv run python server.py`)
- `SUPABASE_SERVICE_ROLE_KEY` in `webapp/.env.local` (Supabase dashboard → Settings → API → service_role)
- Storage buckets `books` and `translations` created in Supabase dashboard
- SQL migrations 002 and 003 applied

## Steps

### 1. Import the book

Open the app at `http://localhost:3000/library` and import the EPUB file through the UI. Select the correct source language.

### 2. Translate pages

Open the book in the reader. Click "Translate ahead" to translate at least the first 5 pages (all translated pages will be included as defaults). Wait for both translation and alignment to complete.

### 3. Close the book

Navigate back to the library (click the back button or go to `/library`). This triggers a batch upload of translations to Supabase Storage.

### 4. Get the book ID

Find the book ID from the URL when reading: `/reader?bookId=<THIS>`.

Or check the browser console — it logs the book ID during translation.

### 5. Run the promote script

```bash
cd webapp
npx tsx scripts/promote-default-book.ts <bookId>
```

The script will:
- Look up the book in PostgreSQL
- Copy book content from your user path to `default/` in Storage
- Copy all translations from your user path to `default/` in Storage
- Create a `default_books` entry in PostgreSQL

### 6. Verify

Log in as a different user (or clear IndexedDB). The default book should appear in the library with the first 5 pages pre-translated.

## Repeat for each language

Run this process once per language you want to support (e.g., one Dutch book, one Italian book).

---

## Removing a Default Book

To stop a book from appearing in new users' libraries:

```bash
cd webapp
npx tsx scripts/demote-default-book.ts <bookId>
```

The script will:
- Delete the `default_books` entry in PostgreSQL (cascades to dismissed records)
- Remove book content from `default/` in Storage
- Remove translations from `default/` in Storage

Users who already have the book keep their local copy.
