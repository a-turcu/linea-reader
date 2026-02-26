/**
 * Promote a user's book to a default book available to all users.
 *
 * Prerequisites:
 * 1. Import the book in the app and translate the first 5 pages
 * 2. Close the book (triggers translation sync to Storage)
 *
 * Usage:
 *   npx tsx scripts/promote-default-book.ts <bookId>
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

const { books, userBooks, defaultBooks } = schema

// Validate args
const bookId = process.argv[2]
if (!bookId) {
  console.error('Usage: npx tsx scripts/promote-default-book.ts <bookId>')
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

async function copyStorageFiles(
  bucket: string,
  fromPrefix: string,
  toPrefix: string
) {
  const { data: files, error } = await supabase.storage
    .from(bucket)
    .list(fromPrefix, { limit: LIST_LIMIT })

  if (error) {
    console.error(`  Failed to list ${bucket}/${fromPrefix}:`, error.message)
    return 0
  }

  if (!files || files.length === 0) {
    console.log(`  No files found in ${bucket}/${fromPrefix}`)
    return 0
  }

  let copied = 0
  for (const file of files) {
    if (file.id === null) continue // skip folders

    const srcPath = `${fromPrefix}/${file.name}`
    const destPath = `${toPrefix}/${file.name}`

    // Download from source
    const { data: blob, error: dlError } = await supabase.storage
      .from(bucket)
      .download(srcPath)

    if (dlError || !blob) {
      console.error(`  Failed to download ${srcPath}:`, dlError?.message)
      continue
    }

    // Upload to destination
    const buffer = Buffer.from(await blob.arrayBuffer())
    const { error: upError } = await supabase.storage
      .from(bucket)
      .upload(destPath, buffer, {
        upsert: true,
        contentType: file.metadata?.mimetype || 'application/json',
      })

    if (upError) {
      console.error(`  Failed to upload ${destPath}:`, upError.message)
      continue
    }

    copied++
  }

  return copied
}

async function main() {
  console.log(`Promoting book ${bookId} to default...\n`)

  // 1. Look up book metadata (by ID, then fall back to user_books association)
  let [book] = await db.select().from(books).where(eq(books.id, bookId))
  if (!book) {
    // The local ID may differ from the server ID due to hash deduplication.
    // Check if this user has a book association that resolved to a different ID.
    const [ub] = await db.select().from(userBooks).where(eq(userBooks.bookId, bookId))
    if (ub) {
      [book] = await db.select().from(books).where(eq(books.id, ub.bookId))
    }
  }
  if (!book) {
    console.error(`Book not found in database: ${bookId}`)
    console.error('Tip: the server may have stored it under a different ID (hash dedup).')
    console.error('Run: npx tsx scripts/list-books.ts')
    process.exit(1)
  }
  if (book.id !== bookId) {
    console.log(`Note: local ID ${bookId} resolved to server ID ${book.id} (hash dedup)\n`)
  }

  console.log(`Book: "${book.title}" by ${book.author || 'unknown'}`)
  console.log(`Language: ${book.language} -> ${book.targetLanguage}`)
  console.log(`Hash: ${book.hash}`)
  console.log(`Paragraphs: ${book.paragraphCount}\n`)

  if (!book.hash) {
    console.error('Book has no hash — cannot determine storage path')
    process.exit(1)
  }

  // 2. Find the user who owns this book (to locate their storage files)
  const [userBook] = await db.select().from(userBooks).where(eq(userBooks.bookId, book.id))
  if (!userBook) {
    console.error('No user-book association found — book may not be synced to server yet')
    process.exit(1)
  }

  const userId = userBook.userId
  console.log(`Owner userId: ${userId}\n`)

  // 3. Copy book content from user path to default path
  console.log('Copying book content...')
  const contentCopied = await copyStorageFiles(
    BOOKS_BUCKET,
    `${userId}/${book.hash}`,
    `default/${book.hash}`
  )
  console.log(`  Copied ${contentCopied} file(s)\n`)

  // 4. Copy translations from user path to default path
  console.log('Copying translations...')
  const translationsCopied = await copyStorageFiles(
    TRANSLATIONS_BUCKET,
    `${userId}/${book.id}`,
    `default/${book.id}`
  )
  console.log(`  Copied ${translationsCopied} translation(s)\n`)

  // 5. Create default_books entry (if not already exists)
  const existing = await db.select()
    .from(defaultBooks)
    .where(eq(defaultBooks.bookId, book.id))

  if (existing.length > 0) {
    console.log('Default book entry already exists — skipping insert')
  } else {
    await db.insert(defaultBooks).values({
      bookId: book.id,
      sourceLanguage: book.language,
      targetLanguage: book.targetLanguage,
    })
    console.log('Created default_books entry')
  }

  console.log('\nDone! This book will now appear in all users\' libraries.')
  console.log('Users who dismissed it will not see it again.')

  process.exit(0)
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
