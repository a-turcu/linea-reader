'use server'

import { db } from './drizzle'
import { books, userBooks, defaultBooks, dismissedDefaultBooks, subscriptions, usageLogs, userPreferences, wordEncounters } from './schema'
import { eq, and, sql, gt } from 'drizzle-orm'
import { createClient } from '@/lib/supabase/server'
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
}) {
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

  // Resolve the actual book ID (may differ if hash matched an existing book)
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
}

/**
 * Ensure multiple books exist on the server.
 * Accepts an array of book metadata from local IndexedDB and upserts any missing ones.
 */
export async function ensureBooksSynced(localBooks: Array<{
  id: string
  title: string
  author?: string
  language: string
  targetLanguage: string
  hash?: string
  format: string
  paragraphCount?: number
  contentStartIndex?: number
  lastPage?: number
}>) {
  const user = await getAuthenticatedUser()

  for (const bookData of localBooks) {
    // Upsert book metadata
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

    // Resolve actual book ID (hash dedup may map to different ID)
    let serverBookId = bookData.id
    if (bookData.hash) {
      const existing = await db.select({ id: books.id, contentStartIndex: books.contentStartIndex })
        .from(books)
        .where(eq(books.hash, bookData.hash))
        .limit(1)
      if (existing.length > 0) {
        serverBookId = existing[0].id
        // Backfill contentStartIndex if local has it but server doesn't
        if (bookData.contentStartIndex != null && existing[0].contentStartIndex == null) {
          await db.update(books)
            .set({ contentStartIndex: bookData.contentStartIndex })
            .where(eq(books.id, serverBookId))
        }
      }
    }

    // Create or update user-book association (push lastPage if local is ahead)
    await db.insert(userBooks).values({
      userId: user.id,
      bookId: serverBookId,
      lastPage: bookData.lastPage ?? 0,
    }).onConflictDoUpdate({
      target: [userBooks.userId, userBooks.bookId],
      set: { lastPage: sql`GREATEST(${userBooks.lastPage}, ${bookData.lastPage ?? 0})` },
    })
  }
}

export async function updateReadingProgress(bookId: string, lastPage: number) {
  const user = await getAuthenticatedUser()

  await db.update(userBooks)
    .set({ lastPage, updatedAt: new Date() })
    .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, bookId)))
}

// TODO: Use for cross-device sync — merge server-side book list with local IndexedDB
// when user logs in on a new device. Book content stays in IndexedDB; this provides
// the metadata to know which books the user has on the server.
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

  // Delete all user data from database
  await db.delete(dismissedDefaultBooks).where(eq(dismissedDefaultBooks.userId, user.id))
  await db.delete(userBooks).where(eq(userBooks.userId, user.id))
  await db.delete(userPreferences).where(eq(userPreferences.userId, user.id))
  await db.delete(subscriptions).where(eq(subscriptions.userId, user.id))
  await db.delete(usageLogs).where(eq(usageLogs.userId, user.id))
  await db.delete(wordEncounters).where(eq(wordEncounters.userId, user.id))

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
 * Batch upload translations to Supabase Storage.
 */
export async function syncTranslationsToStorage(
  bookId: string,
  translations: Record<number, unknown>
) {
  const user = await getAuthenticatedUser()
  const { uploadTranslationsBatch } = await import('@/lib/supabase/book-storage')
  const map = new Map(Object.entries(translations).map(([k, v]) => [parseInt(k), v]))
  return uploadTranslationsBatch(user.id, bookId, map)
}

/**
 * Download all translations for a book from Supabase Storage.
 */
export async function downloadTranslationsFromStorage(bookId: string) {
  const user = await getAuthenticatedUser()
  const { downloadAllTranslations } = await import('@/lib/supabase/book-storage')
  const map = await downloadAllTranslations(user.id, bookId)
  // Convert Map to plain object for serialization across server/client boundary
  const result: Record<number, unknown> = {}
  for (const [k, v] of map) {
    result[k] = v
  }
  return result
}

/**
 * Delete book storage data (content + translations) on book delete.
 */
export async function deleteBookStorageData(bookId: string, bookHash: string) {
  const user = await getAuthenticatedUser()
  const { deleteBookContent, deleteBookTranslations } = await import('@/lib/supabase/book-storage')
  await Promise.all([
    deleteBookContent(user.id, bookHash),
    deleteBookTranslations(user.id, bookId),
  ])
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

interface VocabSyncSighting {
  translation?: string
  context?: string
  timestamp: number
  source: 'lookup' | 'hover'
}

interface VocabSyncEntry {
  surfaceForm: string
  language: string
  lemma?: string
  type: 'word' | 'expression'
  encounterCount: number
  encounterTimestamps: number[]  // last 10 session timestamps (ms)
  lookupCount: number
  lookupTimestamps: number[]     // last 10 lookup timestamps (ms)
  hoverCount: number
  hoverTimestamps: number[]      // last 10 hover timestamps (ms)
  correctionCount: number
  frequencyTier: 1 | 2 | 3 | 4 | null
  manualAdjustment: number
  lastTranslation?: string
  sightings?: VocabSyncSighting[]
  bookIds: string[]
  firstSeen: number  // timestamp ms
  lastSeen: number
  lastLookup?: number
  lastContext?: string
}

/**
 * Push local vocabulary to server. Uses ON CONFLICT to merge:
 * - encounter/lookup counts take MAX (monotonically increasing)
 * - bookIds union
 * - timestamps take min for firstSeen, max for lastSeen/lastLookup
 */
export async function syncVocabularyToServer(entries: VocabSyncEntry[]): Promise<{ serverTimestamp: number }> {
  const user = await getAuthenticatedUser()
  if (entries.length === 0) return { serverTimestamp: Date.now() }

  // Batch upsert in chunks of 100
  const CHUNK_SIZE = 100
  try {
    for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
      const chunk = entries.slice(i, i + CHUNK_SIZE)
      const values = chunk.map(e => ({
        userId: user.id,
        surfaceForm: e.surfaceForm,
        language: e.language,
        lemma: e.lemma ?? null,
        type: e.type,
        encounterCount: e.encounterCount,
        encounterTimestamps: (e.encounterTimestamps ?? []).map(ts => new Date(ts)),
        lookupCount: e.lookupCount,
        lookupTimestamps: (e.lookupTimestamps ?? []).map(ts => new Date(ts)),
        hoverCount: e.hoverCount ?? 0,
        hoverTimestamps: (e.hoverTimestamps ?? []).map(ts => new Date(ts)),
        correctionCount: e.correctionCount ?? 0,
        frequencyTier: e.frequencyTier ?? null,
        manualAdjustment: e.manualAdjustment ?? 0,
        lastTranslation: e.lastTranslation ?? null,
        sightings: JSON.stringify(e.sightings ?? []),
        bookIds: e.bookIds,
        firstSeen: new Date(e.firstSeen),
        lastSeen: new Date(e.lastSeen),
        lastLookup: e.lastLookup ? new Date(e.lastLookup) : null,
        lastContext: e.lastContext ?? null,
        updatedAt: new Date(),
      }))

      await db.insert(wordEncounters)
        .values(values)
        .onConflictDoUpdate({
          target: [wordEncounters.userId, wordEncounters.surfaceForm, wordEncounters.language],
          set: {
            encounterCount: sql`GREATEST(${wordEncounters.encounterCount}, EXCLUDED.encounter_count)`,
            lookupCount: sql`GREATEST(${wordEncounters.lookupCount}, EXCLUDED.lookup_count)`,
            hoverCount: sql`GREATEST(${wordEncounters.hoverCount}, EXCLUDED.hover_count)`,
            bookIds: sql`(SELECT ARRAY(SELECT DISTINCT unnest(${wordEncounters.bookIds} || EXCLUDED.book_ids)))`,
            // Timestamp arrays: union both, sort descending, keep last 10
            encounterTimestamps: sql`(SELECT ARRAY(SELECT DISTINCT ts FROM unnest(${wordEncounters.encounterTimestamps} || EXCLUDED.encounter_timestamps) AS ts ORDER BY ts DESC LIMIT 10))`,
            lookupTimestamps: sql`(SELECT ARRAY(SELECT DISTINCT ts FROM unnest(${wordEncounters.lookupTimestamps} || EXCLUDED.lookup_timestamps) AS ts ORDER BY ts DESC LIMIT 10))`,
            hoverTimestamps: sql`(SELECT ARRAY(SELECT DISTINCT ts FROM unnest(${wordEncounters.hoverTimestamps} || EXCLUDED.hover_timestamps) AS ts ORDER BY ts DESC LIMIT 10))`,
            correctionCount: sql`GREATEST(${wordEncounters.correctionCount}, EXCLUDED.correction_count)`,
            frequencyTier: sql`COALESCE(EXCLUDED.frequency_tier, ${wordEncounters.frequencyTier})`,
            lemma: sql`COALESCE(EXCLUDED.lemma, ${wordEncounters.lemma})`,
            firstSeen: sql`LEAST(${wordEncounters.firstSeen}, EXCLUDED.first_seen)`,
            lastSeen: sql`GREATEST(${wordEncounters.lastSeen}, EXCLUDED.last_seen)`,
            lastLookup: sql`GREATEST(${wordEncounters.lastLookup}, EXCLUDED.last_lookup)`,
            lastContext: sql`COALESCE(EXCLUDED.last_context, ${wordEncounters.lastContext})`,
            manualAdjustment: sql`EXCLUDED.manual_adjustment`,
            lastTranslation: sql`COALESCE(EXCLUDED.last_translation, ${wordEncounters.lastTranslation})`,
            sightings: sql`(
              SELECT COALESCE(jsonb_agg(s ORDER BY (s->>'timestamp')::bigint DESC), '[]'::jsonb)
              FROM (
                SELECT DISTINCT ON ((s->>'timestamp')::bigint) s
                FROM jsonb_array_elements(COALESCE(${wordEncounters.sightings}, '[]'::jsonb) || COALESCE(EXCLUDED.sightings, '[]'::jsonb)) AS s
                ORDER BY (s->>'timestamp')::bigint DESC
                LIMIT 10
              ) sub
            )`,
            updatedAt: sql`EXCLUDED.updated_at`,
          },
        })
    }
  } catch (err: unknown) {
    // Table or column may not exist yet if migration hasn't been run
    const msg = err instanceof Error ? err.message : String(err)
    const causeMsg = err instanceof Error && err.cause instanceof Error ? err.cause.message : ''
    if (msg.includes('does not exist') || causeMsg.includes('does not exist')) {
      console.warn('[Vocabulary] word_encounters table/column not found — run migration 0005')
      return { serverTimestamp: Date.now() }
    }
    throw err
  }

  return { serverTimestamp: Date.now() }
}

/**
 * Pull server vocabulary for merge into local IndexedDB.
 * When `since` is provided (ms timestamp), only returns entries updated after that time.
 * On first sync (no `since`), returns all entries for the authenticated user.
 */
export async function syncVocabularyFromServer(since?: number): Promise<VocabSyncEntry[]> {
  const user = await getAuthenticatedUser()

  let rows
  try {
    const conditions = [eq(wordEncounters.userId, user.id)]
    if (since) {
      conditions.push(gt(wordEncounters.updatedAt, new Date(since)))
    }

    rows = await db.select()
      .from(wordEncounters)
      .where(and(...conditions))
  } catch (err: unknown) {
    // Table or column may not exist yet if migration hasn't been run
    const msg = err instanceof Error ? err.message : String(err)
    const causeMsg = err instanceof Error && err.cause instanceof Error ? err.cause.message : ''
    if (msg.includes('does not exist') || causeMsg.includes('does not exist')) {
      console.warn('[Vocabulary] word_encounters table/column not found — run migration 0005')
      return []
    }
    throw err
  }

  return rows.map(row => ({
    surfaceForm: row.surfaceForm,
    language: row.language,
    lemma: row.lemma ?? undefined,
    type: row.type as 'word' | 'expression',
    encounterCount: row.encounterCount,
    encounterTimestamps: (row.encounterTimestamps ?? []).map(ts => ts.getTime()),
    lookupCount: row.lookupCount,
    lookupTimestamps: (row.lookupTimestamps ?? []).map(ts => ts.getTime()),
    hoverCount: row.hoverCount ?? 0,
    hoverTimestamps: (row.hoverTimestamps ?? []).map(ts => ts.getTime()),
    correctionCount: row.correctionCount ?? 0,
    frequencyTier: row.frequencyTier as 1 | 2 | 3 | 4 | null ?? null,
    manualAdjustment: row.manualAdjustment ?? 0,
    lastTranslation: row.lastTranslation ?? undefined,
    sightings: (row.sightings as VocabSyncSighting[] | null) ?? undefined,
    bookIds: row.bookIds,
    firstSeen: row.firstSeen.getTime(),
    lastSeen: row.lastSeen.getTime(),
    lastLookup: row.lastLookup?.getTime(),
    lastContext: row.lastContext ?? undefined,
  }))
}
