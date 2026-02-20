import { createClient } from './server'

const BUCKET = 'book-covers'

export async function uploadBookCover(
  bookId: string,
  dataUrl: string
): Promise<string | null> {
  const response = await fetch(dataUrl)
  const blob = await response.blob()

  const ext = blob.type === 'image/png' ? 'png' : 'jpg'
  const path = `${bookId}/cover.${ext}`

  const supabase = await createClient()
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { upsert: true, contentType: blob.type })

  if (error) {
    console.error('Failed to upload cover:', error)
    return null
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return data.publicUrl
}
