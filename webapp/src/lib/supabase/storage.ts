import { createClient } from './server'

const BUCKET = 'book-covers'

export async function uploadBookCover(
  bookId: string,
  dataUrl: string
): Promise<string | null> {
  // Parse data URL on server side (fetch doesn't support data URLs in Node.js)
  const match = dataUrl.match(/^data:(.+?);base64,(.+)$/)
  if (!match) {
    console.error('Failed to upload cover: invalid data URL')
    return null
  }

  const contentType = match[1]
  const buffer = Buffer.from(match[2], 'base64')

  const ext = contentType === 'image/png' ? 'png' : 'jpg'
  const path = `${bookId}/cover.${ext}`

  const supabase = await createClient()
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, buffer, { upsert: true, contentType })

  if (error) {
    console.error('Failed to upload cover:', error)
    return null
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return data.publicUrl
}
