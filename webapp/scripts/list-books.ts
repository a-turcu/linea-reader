/**
 * Debug script: list all books and user_books, and optionally clean orphans.
 * Usage:
 *   npx tsx scripts/list-books.ts           # list only
 *   npx tsx scripts/list-books.ts --clean   # also delete orphaned books rows
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { eq, notInArray } from 'drizzle-orm'
import * as schema from '../src/lib/db/schema'

const { books, userBooks, defaultBooks } = schema

const db = drizzle(postgres(process.env.DATABASE_URL!), { schema })

const doClean = process.argv.includes('--clean')

async function main() {
  const allBooks = await db.select().from(books)
  console.log(`\n=== Books table (${allBooks.length} rows) ===`)
  for (const b of allBooks) {
    console.log(`  ${b.id}  "${b.title}"  hash=${b.hash?.slice(0, 12)}...  lang=${b.language}`)
  }

  const allUserBooks = await db.select().from(userBooks)
  console.log(`\n=== UserBooks table (${allUserBooks.length} rows) ===`)
  for (const ub of allUserBooks) {
    console.log(`  user=${ub.userId}  book=${ub.bookId}`)
  }

  const allDefaults = await db.select().from(defaultBooks)
  console.log(`\n=== DefaultBooks table (${allDefaults.length} rows) ===`)
  for (const d of allDefaults) {
    console.log(`  ${d.id}  book=${d.bookId}  ${d.sourceLanguage}->${d.targetLanguage}`)
  }

  // Find orphans: books with no user_books and no default_books reference
  const referencedIds = new Set([
    ...allUserBooks.map(ub => ub.bookId),
    ...allDefaults.map(d => d.bookId),
  ])
  const orphans = allBooks.filter(b => !referencedIds.has(b.id))

  if (orphans.length > 0) {
    console.log(`\n=== Orphaned books (${orphans.length}) ===`)
    for (const b of orphans) {
      console.log(`  ${b.id}  "${b.title}"`)
    }

    if (doClean) {
      const orphanIds = orphans.map(b => b.id)
      await db.delete(books).where(notInArray(books.id, [...referencedIds]))
      console.log(`\nDeleted ${orphans.length} orphaned book(s)`)
    } else {
      console.log('\nRun with --clean to delete orphans')
    }
  } else {
    console.log('\nNo orphaned books')
  }

  process.exit(0)
}

main().catch(err => { console.error(err); process.exit(1) })
