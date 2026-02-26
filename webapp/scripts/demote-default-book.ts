/**
 * Demote a default book so it no longer appears in new users' libraries.
 *
 * This reverses the promote operation:
 * 1. Deletes the default_books entry (cascades to dismissed_default_books)
 * 2. Removes default/ Storage files (book content + translations)
 *
 * Existing users who already downloaded the book keep their local copy.
 *
 * Usage:
 *   npx tsx scripts/demote-default-book.ts <bookId>
 *
 * Required env vars (in .env.local):
 *   DATABASE_URL
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

import { config } from 'dotenv'
config({ path: '.env.local' })
import { createClient } from '@supabase/supabase-js'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { eq } from 'drizzle-orm'
import * as schema from '../src/lib/db/schema'

const { books, defaultBooks } = schema

// Validate args
const bookId = process.argv[2]
if (!bookId) {
  console.error('Usage: npx tsx scripts/demote-default-book.ts <bookId>')
  process.exit(1)
}

// Validate env
const requiredEnv = ['DATABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(`Missing env var: ${key}`)
    process.exit(1)
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const db = drizzle(postgres(process.env.DATABASE_URL!), { schema })

const BOOKS_BUCKET = 'books'
const TRANSLATIONS_BUCKET = 'translations'
const LIST_LIMIT = 10000

async function deleteStorageFiles(bucket: string, prefix: string) {
  const { data: files, error } = await supabase.storage
    .from(bucket)
    .list(prefix, { limit: LIST_LIMIT })

  if (error) {
    console.error(`  Failed to list ${bucket}/${prefix}:`, error.message)
    return 0
  }

  if (!files || files.length === 0) {
    console.log(`  No files found in ${bucket}/${prefix}`)
    return 0
  }

  const paths = files
    .filter(f => f.id !== null) // skip folders
    .map(f => `${prefix}/${f.name}`)

  if (paths.length === 0) return 0

  const { error: rmError } = await supabase.storage
    .from(bucket)
    .remove(paths)

  if (rmError) {
    console.error(`  Failed to delete files in ${bucket}/${prefix}:`, rmError.message)
    return 0
  }

  return paths.length
}

async function main() {
  console.log(`Demoting default book ${bookId}...\n`)

  // 1. Look up book metadata
  const [book] = await db.select().from(books).where(eq(books.id, bookId))
  if (!book) {
    console.error(`Book not found in database: ${bookId}`)
    process.exit(1)
  }

  console.log(`Book: "${book.title}" by ${book.author || 'unknown'}`)
  console.log(`Hash: ${book.hash}\n`)

  // 2. Verify it's actually a default book
  const existing = await db.select()
    .from(defaultBooks)
    .where(eq(defaultBooks.bookId, bookId))

  if (existing.length === 0) {
    console.error('This book is not a default book — nothing to demote')
    process.exit(1)
  }

  // 3. Delete default_books entry (cascades to dismissed_default_books)
  await db.delete(defaultBooks).where(eq(defaultBooks.bookId, bookId))
  console.log('Deleted default_books entry (+ cascaded dismissals)\n')

  // 4. Remove default/ storage files
  if (book.hash) {
    console.log('Removing default book content...')
    const contentDeleted = await deleteStorageFiles(
      BOOKS_BUCKET,
      `default/${book.hash}`
    )
    console.log(`  Deleted ${contentDeleted} file(s)\n`)
  }

  console.log('Removing default translations...')
  const translationsDeleted = await deleteStorageFiles(
    TRANSLATIONS_BUCKET,
    `default/${bookId}`
  )
  console.log(`  Deleted ${translationsDeleted} file(s)\n`)

  console.log('Done! This book will no longer appear in new users\' libraries.')
  console.log('Users who already have it keep their local copy.')

  process.exit(0)
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
