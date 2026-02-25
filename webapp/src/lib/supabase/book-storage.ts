import { createClient } from './server'

const BOOKS_BUCKET = 'books'
const TRANSLATIONS_BUCKET = 'translations'
const LIST_LIMIT = 10000
const CONCURRENT_BATCH_SIZE = 20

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
 * Path: books/{userId}/{bookHash}/content.json
 * Fallback: books/default/{bookHash}/content.json
 */
export async function downloadBookContent(
  userId: string,
  bookHash: string
): Promise<unknown | null> {
  const supabase = await createClient()

  // Try user-specific path first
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

  // Fall back to default path for shared/default books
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
 * Upload a single paragraph translation to Supabase Storage.
 * Path: translations/{userId}/{bookId}/{paragraphIndex}.json
 */
export async function uploadTranslation(
  userId: string,
  bookId: string,
  paragraphIndex: number,
  translation: unknown
): Promise<boolean> {
  const supabase = await createClient()
  const path = `${userId}/${bookId}/${paragraphIndex}.json`
  const buffer = Buffer.from(JSON.stringify(translation), 'utf-8')

  const { error } = await supabase.storage
    .from(TRANSLATIONS_BUCKET)
    .upload(path, buffer, { upsert: true, contentType: 'application/json' })

  if (error) {
    console.error(`Failed to upload translation ${paragraphIndex}:`, error)
    return false
  }

  return true
}

/**
 * Batch upload multiple paragraph translations.
 * Returns count of successfully uploaded and failed uploads.
 */
export async function uploadTranslationsBatch(
  userId: string,
  bookId: string,
  translations: Map<number, unknown>
): Promise<{ uploaded: number; failed: number }> {
  const supabase = await createClient()
  let uploaded = 0
  let failed = 0

  const entries = Array.from(translations.entries())

  // Process in batches to avoid overwhelming the connection pool
  for (let i = 0; i < entries.length; i += CONCURRENT_BATCH_SIZE) {
    const batch = entries.slice(i, i + CONCURRENT_BATCH_SIZE)
    const results = await Promise.allSettled(
      batch.map(async ([paragraphIndex, translation]) => {
        const path = `${userId}/${bookId}/${paragraphIndex}.json`
        const buffer = Buffer.from(JSON.stringify(translation), 'utf-8')

        const { error } = await supabase.storage
          .from(TRANSLATIONS_BUCKET)
          .upload(path, buffer, { upsert: true, contentType: 'application/json' })

        if (error) throw error
      })
    )

    uploaded += results.filter(r => r.status === 'fulfilled').length
    failed += results.filter(r => r.status === 'rejected').length
  }

  return { uploaded, failed }
}

/**
 * Download all translations for a book.
 * Lists all files in translations/{userId}/{bookId}/ and downloads each.
 * Falls back to translations/default/{bookId}/ for shared books.
 * Returns a Map of paragraphIndex -> translation data.
 */
export async function downloadAllTranslations(
  userId: string,
  bookId: string
): Promise<Map<number, unknown>> {
  const supabase = await createClient()
  const result = new Map<number, unknown>()

  // Try user-specific translations
  await downloadTranslationsFromPath(supabase, `${userId}/${bookId}`, result)

  // Fall back to default translations for any missing paragraphs
  if (result.size === 0) {
    await downloadTranslationsFromPath(supabase, `default/${bookId}`, result)
  }

  return result
}

/**
 * Helper: download all translation files from a given folder path.
 */
async function downloadTranslationsFromPath(
  supabase: Awaited<ReturnType<typeof createClient>>,
  folderPath: string,
  result: Map<number, unknown>
): Promise<void> {
  const { data: files, error } = await supabase.storage
    .from(TRANSLATIONS_BUCKET)
    .list(folderPath, { limit: LIST_LIMIT })

  if (error || !files || files.length === 0) {
    return
  }

  const jsonFiles = files.filter((file) => file.name.endsWith('.json'))

  // Download in batches to avoid overwhelming the connection pool
  for (let i = 0; i < jsonFiles.length; i += CONCURRENT_BATCH_SIZE) {
    const batch = jsonFiles.slice(i, i + CONCURRENT_BATCH_SIZE)
    await Promise.all(
      batch.map(async (file) => {
        const paragraphIndex = parseInt(file.name.replace('.json', ''), 10)
        if (isNaN(paragraphIndex)) return

        const { data, error: dlError } = await supabase.storage
          .from(TRANSLATIONS_BUCKET)
          .download(`${folderPath}/${file.name}`)

        if (dlError || !data) {
          console.error(`Failed to download translation ${file.name}:`, dlError)
          return
        }

        try {
          const text = await data.text()
          result.set(paragraphIndex, JSON.parse(text))
        } catch (e) {
          console.error(`Failed to parse translation ${file.name}:`, e)
        }
      })
    )
  }
}

/**
 * Delete all translations for a book.
 * Lists and removes all files in translations/{userId}/{bookId}/.
 */
export async function deleteBookTranslations(
  userId: string,
  bookId: string
): Promise<boolean> {
  const supabase = await createClient()
  const folderPath = `${userId}/${bookId}`

  const { data: files, error: listError } = await supabase.storage
    .from(TRANSLATIONS_BUCKET)
    .list(folderPath, { limit: LIST_LIMIT })

  if (listError) {
    console.error('Failed to list translations for deletion:', listError)
    return false
  }

  if (!files || files.length === 0) {
    return true
  }

  const paths = files.map((file) => `${folderPath}/${file.name}`)
  const { error: removeError } = await supabase.storage
    .from(TRANSLATIONS_BUCKET)
    .remove(paths)

  if (removeError) {
    console.error('Failed to delete translations:', removeError)
    return false
  }

  return true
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
