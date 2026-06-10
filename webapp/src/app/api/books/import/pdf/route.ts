import { NextRequest, NextResponse } from 'next/server'

export const maxDuration = 60

const SIDECAR_URL = process.env.HETZNER_SERVER_URL ?? 'http://localhost:8001'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file')

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json({ error: 'Only PDF files are supported' }, { status: 400 })
    }

    if (file.size > 200 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large (max 200 MB)' }, { status: 413 })
    }

    const upstream = new URL('/parse-pdf', SIDECAR_URL)
    const headers: Record<string, string> = {}
    const apiKey = process.env.HETZNER_API_KEY
    if (apiKey) headers['X-API-Key'] = apiKey

    const body = new FormData()
    body.set('file', file, file.name)

    const response = await fetch(upstream, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(120_000),
    })

    if (!response.ok) {
      const text = await response.text()
      return NextResponse.json(
        { error: `Parse service error ${response.status}: ${text}` },
        { status: 502 },
      )
    }

    const data = await response.json()
    return NextResponse.json(data)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error('[PDF Import] Failed:', message)
    return NextResponse.json(
      { error: 'Failed to parse PDF. The file may be corrupted or contains only scanned images.' },
      { status: 422 },
    )
  }
}
