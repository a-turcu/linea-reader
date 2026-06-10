import { createClient } from './server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'

const BOOKS_BUCKET = 'books'
const BOOK_COVERS_BUCKET = 'book-covers'
const LIST_LIMIT = 10000

/**
 * Upload book content JSON to Supabase Storage.
 * Path: books/{userId}/{bookHash}/content.json
 */
export async function uploadBookContent(
  userId: string,
  bookHash: string,
  content: unknown
): Promise<boolean> {
  const supabase = await createClient()
  const path = `${userId}/${bookHash}/content.json`
  const buffer = Buffer.from(JSON.stringify(content), 'utf-8')

  const { error } = await supabase.storage
    .from(BOOKS_BUCKET)
    .upload(path, buffer, { upsert: true, contentType: 'application/json' })

  if (error) {
    console.error('Failed to upload book content:', error)
    return false
  }

  return true
}

/**
 * Download book content JSON from Supabase Storage.
 * Tries user-specific path first, falls back to default/ for shared books.
 */
export async function downloadBookContent(
  userId: string,
  bookHash: string
): Promise<unknown | null> {
  const supabase = await createClient()

  const userPath = `${userId}/${bookHash}/content.json`
  const { data, error } = await supabase.storage
    .from(BOOKS_BUCKET)
    .download(userPath)

  if (!error && data) {
    try {
      const text = await data.text()
      return JSON.parse(text)
    } catch (e) {
      console.error('Failed to parse book content:', e)
    }
  }

  const defaultPath = `default/${bookHash}/content.json`
  const { data: defaultData, error: defaultError } = await supabase.storage
    .from(BOOKS_BUCKET)
    .download(defaultPath)

  if (defaultError || !defaultData) {
    return null
  }

  try {
    const text = await defaultData.text()
    return JSON.parse(text)
  } catch (e) {
    console.error('Failed to parse default book content:', e)
    return null
  }
}

/**
 * Delete book content from Supabase Storage.
 * Lists and removes all files in books/{userId}/{bookHash}/.
 */
export async function deleteBookContent(
  userId: string,
  bookHash: string
): Promise<boolean> {
  const supabase = await createClient()
  const folderPath = `${userId}/${bookHash}`

  const { data: files, error: listError } = await supabase.storage
    .from(BOOKS_BUCKET)
    .list(folderPath, { limit: LIST_LIMIT })

  if (listError) {
    console.error('Failed to list book content for deletion:', listError)
    return false
  }

  if (!files || files.length === 0) {
    return true
  }

  const paths = files.map((file) => `${folderPath}/${file.name}`)
  const { error: removeError } = await supabase.storage
    .from(BOOKS_BUCKET)
    .remove(paths)

  if (removeError) {
    console.error('Failed to delete book content:', removeError)
    return false
  }

  return true
}

/**
 * Delete all storage data for a given book (content + cover).
 * Uses admin service-role client to bypass RLS.
 */
export async function deleteBookStorage(bookId: string, bookHash: string): Promise<void> {
  const supabase = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  await Promise.allSettled([
    // Book content — try standard and default paths
    (async () => {
      const { data: files } = await supabase.storage
        .from(BOOKS_BUCKET)
        .list(`default/${bookHash}`, { limit: LIST_LIMIT })
      if (files?.length) {
        await supabase.storage
          .from(BOOKS_BUCKET)
          .remove(files.map(f => `default/${bookHash}/${f.name}`))
      }
    })(),
    // Book cover
    (async () => {
      const { data: files } = await supabase.storage
        .from(BOOK_COVERS_BUCKET)
        .list('', { limit: LIST_LIMIT, search: bookId })
      if (files?.length) {
        await supabase.storage
          .from(BOOK_COVERS_BUCKET)
          .remove(files.map(f => f.name))
      }
    })(),
  ])
}
