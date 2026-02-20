'use server'

import { db } from './drizzle'
import { books, userBooks } from './schema'
import { eq, and } from 'drizzle-orm'
import { createClient } from '@/lib/supabase/server'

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
    translationHidden: userBooks.translationHidden,
    title: books.title,
    author: books.author,
    language: books.language,
    targetLanguage: books.targetLanguage,
    format: books.format,
    paragraphCount: books.paragraphCount,
    addedAt: userBooks.createdAt,
  })
  .from(userBooks)
  .innerJoin(books, eq(userBooks.bookId, books.id))
  .where(eq(userBooks.userId, user.id))
}

export async function removeUserBook(bookId: string) {
  const user = await getAuthenticatedUser()

  await db.delete(userBooks)
    .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, bookId)))
}

export async function updateBookCoverUrl(bookId: string, coverUrl: string) {
  await db.update(books)
    .set({ coverUrl })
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

  // Delete user's book associations
  await db.delete(userBooks).where(eq(userBooks.userId, user.id))

  // Sign out
  await supabase.auth.signOut()

  // TODO: Delete the Supabase Auth user record with supabase.auth.admin.deleteUser(user.id)
  // Requires SUPABASE_SERVICE_ROLE_KEY env var and a service-role client

  return { success: true }
}
