/**
 * List all books for a specific Supabase user.
 *
 * Usage:
 *   npx tsx scripts/list-user-books.ts <userId>
 *   npx tsx scripts/list-user-books.ts              # lists all users first
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { eq, sql } from 'drizzle-orm'
import * as schema from '../src/lib/db/schema'

const { books, userBooks } = schema

const db = drizzle(postgres(process.env.DATABASE_URL!), { schema })

const userId = process.argv[2]

async function main() {
  if (!userId) {
    // List all users with book counts
    const users = await db
      .select({
        userId: userBooks.userId,
        bookCount: sql<number>`count(*)`.as('book_count'),
      })
      .from(userBooks)
      .groupBy(userBooks.userId)

    console.log(`\n=== Users with books (${users.length}) ===`)
    for (const u of users) {
      console.log(`  ${u.userId}  (${u.bookCount} book(s))`)
    }
    console.log('\nUsage: npx tsx scripts/list-user-books.ts <userId>')
    process.exit(0)
  }

  // List books for the given user
  const rows = await db
    .select({
      bookId: books.id,
      title: books.title,
      author: books.author,
      language: books.language,
      format: books.format,
      paragraphCount: books.paragraphCount,
      hash: books.hash,
      lastPage: userBooks.lastPage,
      createdAt: userBooks.createdAt,
    })
    .from(userBooks)
    .innerJoin(books, eq(userBooks.bookId, books.id))
    .where(eq(userBooks.userId, userId))

  if (rows.length === 0) {
    console.log(`\nNo books found for user ${userId}`)
    process.exit(0)
  }

  console.log(`\n=== Books for user ${userId} (${rows.length}) ===\n`)
  for (const r of rows) {
    console.log(`  ${r.bookId}`)
    console.log(`    "${r.title}" by ${r.author || 'unknown'}`)
    console.log(`    ${r.language} | ${r.format} | ${r.paragraphCount ?? '?'} paragraphs`)
    console.log(`    last page: ${r.lastPage ?? 0} | added: ${r.createdAt.toISOString().slice(0, 10)}`)
    console.log()
  }

  process.exit(0)
}

main().catch(err => { console.error(err); process.exit(1) })
