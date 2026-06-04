'use server'

import { db } from './drizzle'
import { books, userBooks, defaultBooks, dismissedDefaultBooks, subscriptions, userPreferences, wordEncounters } from './schema'
import { eq, and, sql, gt } from 'drizzle-orm'
import { createClient } from '@/lib/supabase/server'
import type { VocabEntry } from '@/types/vocabulary'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'

async function getAuthenticatedUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  return user
}

export async function syncBookToServer(bookData: {
  id: string
  title: string
  author?: string
  language: string
  targetLanguage: string
  hash?: string
  format: string
  paragraphCount?: number
  contentStartIndex?: number
}): Promise<{ bookId: string }> {
  const user = await getAuthenticatedUser()

  // Upsert book metadata (may skip if hash already exists with different ID)
  await db.insert(books).values({
    id: bookData.id,
    title: bookData.title,
    author: bookData.author,
    language: bookData.language,
    targetLanguage: bookData.targetLanguage,
    hash: bookData.hash,
    format: bookData.format,
    paragraphCount: bookData.paragraphCount,
    contentStartIndex: bookData.contentStartIndex,
  }).onConflictDoNothing()

  // Resolve the canonical book ID. Hash-based dedup may map this import to
  // an existing row with a different UUID — in that case the caller must
  // use the resolved id for any further references.
  let serverBookId = bookData.id
  if (bookData.hash) {
    const existing = await db.select({ id: books.id })
      .from(books)
      .where(eq(books.hash, bookData.hash))
      .limit(1)
    if (existing.length > 0) {
      serverBookId = existing[0].id
    }
  }

  // Create user-book association
  await db.insert(userBooks).values({
    userId: user.id,
    bookId: serverBookId,
  }).onConflictDoNothing()

  return { bookId: serverBookId }
}

export async function updateReadingProgress(bookId: string, lastPage: number) {
  const user = await getAuthenticatedUser()

  await db.update(userBooks)
    .set({ lastPage, updatedAt: new Date() })
    .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, bookId)))
}

export async function getUserBooks() {
  const user = await getAuthenticatedUser()

  return db.select({
    bookId: userBooks.bookId,
    lastPage: userBooks.lastPage,
    title: books.title,
    author: books.author,
    language: books.language,
    targetLanguage: books.targetLanguage,
    format: books.format,
    paragraphCount: books.paragraphCount,
    contentStartIndex: books.contentStartIndex,
    hash: books.hash,
    coverUrl: books.coverUrl,
    addedAt: userBooks.createdAt,
  })
  .from(userBooks)
  .innerJoin(books, eq(userBooks.bookId, books.id))
  .where(eq(userBooks.userId, user.id))
}

/**
 * Single-book lookup. Returns the joined row for a bookId owned by the current user,
 * or null if no such userBook exists. Used by the reader on mount.
 */
export async function getUserBook(bookId: string) {
  const user = await getAuthenticatedUser()

  const [row] = await db.select({
    bookId: userBooks.bookId,
    lastPage: userBooks.lastPage,
    title: books.title,
    author: books.author,
    language: books.language,
    targetLanguage: books.targetLanguage,
    format: books.format,
    paragraphCount: books.paragraphCount,
    contentStartIndex: books.contentStartIndex,
    hash: books.hash,
    coverUrl: books.coverUrl,
    addedAt: userBooks.createdAt,
  })
  .from(userBooks)
  .innerJoin(books, eq(userBooks.bookId, books.id))
  .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, bookId)))
  .limit(1)

  return row ?? null
}

export async function removeUserBook(bookId: string, bookHash?: string) {
  const user = await getAuthenticatedUser()

  // Resolve the server-side book ID (may differ from local ID due to hash dedup)
  let serverBookId = bookId
  if (bookHash) {
    const [existing] = await db.select({ id: books.id })
      .from(books)
      .where(eq(books.hash, bookHash))
      .limit(1)
    if (existing) {
      serverBookId = existing.id
    }
  }

  // Delete user-book association (try both local and resolved IDs)
  await db.delete(userBooks)
    .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, serverBookId)))
  if (serverBookId !== bookId) {
    await db.delete(userBooks)
      .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, bookId)))
  }

  // Clean up orphaned books row if no users reference it
  // (skip if it's a default book — those are managed by promote/demote scripts)
  const [isDefault] = await db.select({ id: defaultBooks.id })
    .from(defaultBooks)
    .where(eq(defaultBooks.bookId, serverBookId))
    .limit(1)
  if (!isDefault) {
    const [stillReferenced] = await db.select({ bookId: userBooks.bookId })
      .from(userBooks)
      .where(eq(userBooks.bookId, serverBookId))
      .limit(1)
    if (!stillReferenced) {
      await db.delete(books).where(eq(books.id, serverBookId))
    }
  }
}

export async function updateBookCoverUrl(bookId: string, coverUrl: string) {
  await db.update(books)
    .set({ coverUrl })
    .where(eq(books.id, bookId))
}

export async function updateBookContentStartIndex(bookId: string, contentStartIndex: number) {
  await db.update(books)
    .set({ contentStartIndex })
    .where(eq(books.id, bookId))
}

export async function uploadAndSaveBookCover(bookId: string, dataUrl: string) {
  const { uploadBookCover } = await import('@/lib/supabase/storage')
  const publicUrl = await uploadBookCover(bookId, dataUrl)
  if (publicUrl) {
    await updateBookCoverUrl(bookId, publicUrl)
  }
}

export async function exportUserData() {
  const user = await getAuthenticatedUser()

  const userBookData = await db.select({
    bookId: userBooks.bookId,
    lastPage: userBooks.lastPage,
    title: books.title,
    author: books.author,
    language: books.language,
    addedAt: userBooks.createdAt,
  })
  .from(userBooks)
  .innerJoin(books, eq(userBooks.bookId, books.id))
  .where(eq(userBooks.userId, user.id))

  return {
    user: { id: user.id, email: user.email },
    books: userBookData,
    exportedAt: new Date().toISOString(),
  }
}

export async function deleteAccount() {
  const user = await getAuthenticatedUser()
  const supabase = await createClient()

  // Collect user's books before deleting associations (needed for storage cleanup)
  const userBookRows = await db.select({
    bookId: userBooks.bookId,
    hash: books.hash,
  })
    .from(userBooks)
    .innerJoin(books, eq(userBooks.bookId, books.id))
    .where(eq(userBooks.userId, user.id))

  // Delete all user data from database
  await db.delete(dismissedDefaultBooks).where(eq(dismissedDefaultBooks.userId, user.id))
  await db.delete(userBooks).where(eq(userBooks.userId, user.id))
  await db.delete(userPreferences).where(eq(userPreferences.userId, user.id))
  await db.delete(subscriptions).where(eq(subscriptions.userId, user.id))
  await db.delete(wordEncounters).where(eq(wordEncounters.userId, user.id))

  // Clean up orphaned books + Storage files
  const { deleteBookStorage } = await import('@/lib/supabase/book-storage')
  for (const { bookId, hash } of userBookRows) {
    const [isDefault] = await db.select({ id: defaultBooks.id })
      .from(defaultBooks)
      .where(eq(defaultBooks.bookId, bookId))
      .limit(1)
    if (!isDefault) {
      const [stillReferenced] = await db.select({ bookId: userBooks.bookId })
        .from(userBooks)
        .where(eq(userBooks.bookId, bookId))
        .limit(1)
      if (!stillReferenced) {
        if (hash) await deleteBookStorage(bookId, hash)
        await db.delete(books).where(eq(books.id, bookId))
      }
    }
  }

  // Sign out before deleting auth record
  await supabase.auth.signOut()

  // Delete the Supabase Auth user record (requires service role)
  const serviceClient = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  await serviceClient.auth.admin.deleteUser(user.id)

  return { success: true }
}

/**
 * Get default books that the user hasn't dismissed.
 */
export async function getDefaultBooks() {
  const user = await getAuthenticatedUser()

  const dismissed = db.select({ defaultBookId: dismissedDefaultBooks.defaultBookId })
    .from(dismissedDefaultBooks)
    .where(eq(dismissedDefaultBooks.userId, user.id))

  return db.select({
    defaultBookId: defaultBooks.id,
    bookId: defaultBooks.bookId,
    sourceLanguage: defaultBooks.sourceLanguage,
    targetLanguage: defaultBooks.targetLanguage,
    title: books.title,
    author: books.author,
    format: books.format,
    paragraphCount: books.paragraphCount,
    coverUrl: books.coverUrl,
    hash: books.hash,
  })
  .from(defaultBooks)
  .innerJoin(books, eq(defaultBooks.bookId, books.id))
  .where(sql`${defaultBooks.id} NOT IN (${dismissed})`)
}

/**
 * Dismiss a default book so it doesn't reappear.
 */
export async function dismissDefaultBook(defaultBookId: string) {
  const user = await getAuthenticatedUser()

  await db.insert(dismissedDefaultBooks).values({
    userId: user.id,
    defaultBookId,
  }).onConflictDoNothing()
}

/**
 * Dismiss a default book by its book ID (convenience for deletion flow).
 */
export async function dismissDefaultBookByBookId(bookId: string) {
  const user = await getAuthenticatedUser()

  const defaults = await db.select({ id: defaultBooks.id })
    .from(defaultBooks)
    .where(eq(defaultBooks.bookId, bookId))

  for (const def of defaults) {
    await db.insert(dismissedDefaultBooks).values({
      userId: user.id,
      defaultBookId: def.id,
    }).onConflictDoNothing()
  }
}

/**
 * Seed default books into user's library.
 * Called on library load — adds userBooks entries for default books the user doesn't have.
 */
export async function seedDefaultBooksForUser() {
  const user = await getAuthenticatedUser()

  // Get default books not dismissed by this user
  const defaults = await getDefaultBooks()

  // Get user's existing books
  const existing = await db.select({ bookId: userBooks.bookId })
    .from(userBooks)
    .where(eq(userBooks.userId, user.id))

  const existingIds = new Set(existing.map(e => e.bookId))

  // Add missing default books
  for (const def of defaults) {
    if (!existingIds.has(def.bookId)) {
      await db.insert(userBooks).values({
        userId: user.id,
        bookId: def.bookId,
      }).onConflictDoNothing()
    }
  }

  return defaults
}

/**
 * Combined seed + fetch for the library page. Runs both operations in a
 * single server action to save one HTTP round-trip on every library load.
 */
export async function loadLibraryData() {
  await seedDefaultBooksForUser()
  return getUserBooks()
}

/**
 * Upload book content to Supabase Storage (server action wrapper).
 */
export async function uploadBookContentToStorage(
  bookHash: string,
  content: { bookId: string; paragraphs: unknown[]; toc?: unknown }
) {
  const user = await getAuthenticatedUser()
  const { uploadBookContent } = await import('@/lib/supabase/book-storage')
  await uploadBookContent(user.id, bookHash, content)
}

/**
 * Download book content from Supabase Storage.
 */
export async function downloadBookContentFromStorage(bookHash: string) {
  const user = await getAuthenticatedUser()
  const { downloadBookContent } = await import('@/lib/supabase/book-storage')
  return downloadBookContent(user.id, bookHash)
}

/**
 * Delete book storage data (content + cover) on book delete.
 */
export async function deleteBookStorageData(bookId: string, bookHash: string) {
  const { deleteBookStorage } = await import('@/lib/supabase/book-storage')
  await deleteBookStorage(bookId, bookHash)
}

/**
 * Get user onboarding preferences (creates row with defaults if missing).
 */
export async function getUserPreferences() {
  const user = await getAuthenticatedUser()

  const [existing] = await db.select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))

  if (existing) return existing

  // Create default row for new user
  const [created] = await db.insert(userPreferences)
    .values({ userId: user.id })
    .onConflictDoNothing()
    .returning()

  return created ?? { readerTutorialSeen: false }
}

/**
 * Mark welcome modal or reader tutorial as seen.
 */
export async function updateUserPreference(key: 'readerTutorialSeen', value: boolean) {
  const user = await getAuthenticatedUser()

  await db.insert(userPreferences)
    .values({ userId: user.id, [key]: value })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { [key]: value, updatedAt: new Date() },
    })
}

/**
 * Get user role ('user' | 'dev'). Returns 'user' if no preferences row exists.
 */
export async function getUserRole(): Promise<string> {
  const user = await getAuthenticatedUser()
  const [prefs] = await db.select({ role: userPreferences.role })
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))
  return prefs?.role ?? 'user'
}

/**
 * Reset all vocabulary data for the current user (dev-only).
 * Deletes all word_encounters rows from the server database.
 */
export async function resetVocabulary() {
  const user = await getAuthenticatedUser()
  const role = await getUserRole()
  if (role !== 'dev') throw new Error('Unauthorized: dev role required')

  await db.delete(wordEncounters).where(eq(wordEncounters.userId, user.id))
  return { success: true }
}

// ─── Vocabulary Sync ───────────────────────────────────────────────

export async function syncVocabularyToServer(entries: VocabEntry[]) {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) throw new Error('Unauthorized')

  const synced: Array<{ id: string; translation: string; serverTimestamp: number }> = []
  const now = new Date()

  for (const entry of entries) {
    const result = await db.insert(wordEncounters)
      .values({
        userId: user.id,
        lemma: entry.lemma,
        language: entry.language,
        translation: entry.translation,
        surfaceForm: entry.surfaceForm || entry.lemma,
        type: entry.type || 'word',
        encounterCount: 1,
        lookupCount: entry.lookupCount || 1,
        bookIds: [],
        firstSeen: entry.firstSeen ? new Date(entry.firstSeen) : now,
        lastSeen: entry.lastSeen ? new Date(entry.lastSeen) : now,
        lastLookup: now,
        lastContext: entry.lastContext || null,
      })
      .onConflictDoUpdate({
        target: [wordEncounters.userId, wordEncounters.lemma, wordEncounters.language, wordEncounters.translation],
        set: {
          lookupCount: sql`GREATEST(${wordEncounters.lookupCount}, EXCLUDED.lookup_count)`,
          lastSeen: sql`GREATEST(${wordEncounters.lastSeen}, EXCLUDED.last_seen)`,
          lastLookup: sql`GREATEST(${wordEncounters.lastLookup}, EXCLUDED.last_lookup)`,
          lastContext: sql`EXCLUDED.last_context`,
          updatedAt: now,
        },
      })
      .returning({ id: wordEncounters.id })

    synced.push({
      id: result[0].id,
      translation: entry.translation,
      serverTimestamp: now.getTime(),
    })
  }

  const serverTimestamp = synced[0]?.serverTimestamp ?? Date.now()
  return { serverTimestamp, synced }
}

export async function syncVocabularyFromServer(since?: number) {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) throw new Error('Unauthorized')

  const query = db.select().from(wordEncounters)
    .where(and(
      eq(wordEncounters.userId, user.id),
      since ? gt(wordEncounters.updatedAt, new Date(since)) : undefined,
    ))

  const rows = await query
  return rows.map(row => ({
    id: row.id,
    surfaceForm: row.surfaceForm,
    language: row.language,
    lemma: row.lemma,
    type: row.type as 'word' | 'expression',
    translation: row.translation,
    lastContext: row.lastContext ?? undefined,
    lookupCount: row.lookupCount,
    firstSeen: row.firstSeen.getTime(),
    lastSeen: row.lastSeen.getTime(),
    lastLookup: row.lastLookup?.getTime(),
  }))
}
