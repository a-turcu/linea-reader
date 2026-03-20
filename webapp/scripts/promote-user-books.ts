/**
 * Promote ALL books of a user to default books available to all users.
 *
 * Prerequisites:
 * 1. Books must be imported and have at least some pages translated
 * 2. Books must be synced to Storage (close them in the reader first)
 *
 * Usage:
 *   npx tsx scripts/promote-user-books.ts <userId>
 *   npx tsx scripts/promote-user-books.ts <userId> --dry-run   # preview only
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
const userId = process.argv[2]
if (!userId) {
  console.error('Usage: npx tsx scripts/promote-user-books.ts <userId> [--dry-run]')
  process.exit(1)
}
const dryRun = process.argv.includes('--dry-run')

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
    console.error(`    Failed to list ${bucket}/${fromPrefix}:`, error.message)
    return 0
  }

  if (!files || files.length === 0) {
    console.log(`    No files in ${bucket}/${fromPrefix}`)
    return 0
  }

  let copied = 0
  for (const file of files) {
    if (file.id === null) continue // skip folders

    const srcPath = `${fromPrefix}/${file.name}`
    const destPath = `${toPrefix}/${file.name}`

    const { data: blob, error: dlError } = await supabase.storage
      .from(bucket)
      .download(srcPath)

    if (dlError || !blob) {
      console.error(`    Failed to download ${srcPath}:`, dlError?.message)
      continue
    }

    const buffer = Buffer.from(await blob.arrayBuffer())
    const { error: upError } = await supabase.storage
      .from(bucket)
      .upload(destPath, buffer, {
        upsert: true,
        contentType: file.metadata?.mimetype || 'application/json',
      })

    if (upError) {
      console.error(`    Failed to upload ${destPath}:`, upError.message)
      continue
    }

    copied++
  }

  return copied
}

async function main() {
  // 1. Get all books for this user
  const rows = await db
    .select({
      bookId: books.id,
      title: books.title,
      author: books.author,
      language: books.language,
      targetLanguage: books.targetLanguage,
      hash: books.hash,
      paragraphCount: books.paragraphCount,
    })
    .from(userBooks)
    .innerJoin(books, eq(userBooks.bookId, books.id))
    .where(eq(userBooks.userId, userId))

  if (rows.length === 0) {
    console.log(`No books found for user ${userId}`)
    process.exit(0)
  }

  console.log(`Found ${rows.length} book(s) for user ${userId}${dryRun ? ' (DRY RUN)' : ''}\n`)

  // 2. Check which are already defaults
  const existingDefaults = await db.select().from(defaultBooks)
  const defaultBookIds = new Set(existingDefaults.map(d => d.bookId))

  let promoted = 0
  let skipped = 0

  for (const book of rows) {
    console.log(`--- "${book.title}" by ${book.author || 'unknown'}`)
    console.log(`    ${book.language} | ${book.paragraphCount ?? '?'} paragraphs | ${book.bookId}`)

    if (defaultBookIds.has(book.bookId)) {
      console.log(`    Already a default — skipping\n`)
      skipped++
      continue
    }

    if (!book.hash) {
      console.log(`    No hash — skipping\n`)
      skipped++
      continue
    }

    if (dryRun) {
      console.log(`    Would promote\n`)
      promoted++
      continue
    }

    // Copy book content
    const contentCopied = await copyStorageFiles(
      BOOKS_BUCKET,
      `${userId}/${book.hash}`,
      `default/${book.hash}`
    )
    console.log(`    Content: ${contentCopied} file(s) copied`)

    // Copy translations
    const translationsCopied = await copyStorageFiles(
      TRANSLATIONS_BUCKET,
      `${userId}/${book.bookId}`,
      `default/${book.bookId}`
    )
    console.log(`    Translations: ${translationsCopied} file(s) copied`)

    // Create default_books entry
    await db.insert(defaultBooks).values({
      bookId: book.bookId,
      sourceLanguage: book.language,
      targetLanguage: book.targetLanguage,
    })
    console.log(`    Created default_books entry\n`)
    promoted++
  }

  console.log(`\n=== Summary ===`)
  console.log(`  Promoted: ${promoted}`)
  console.log(`  Skipped:  ${skipped}`)
  if (dryRun) console.log(`  (dry run — no changes made)`)

  process.exit(0)
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
