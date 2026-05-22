import { NextRequest, NextResponse } from 'next/server'
import { getRedis } from '@/lib/redis'
import { createClient } from '@supabase/supabase-js'
import { calculatePages } from '@/lib/pagination'
import { buildTocMapping } from '@/lib/tocMapping'
import type { PageBoundary } from '@/lib/pagination'
import type { BookContent } from '@/types/book'

const CACHE_TTL = 86400 // 24 hours

async function fetchFullContent(hash: string): Promise<BookContent | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return null

  const supabase = createClient(supabaseUrl, serviceKey)
  const defaultPath = `default/${hash}/content.json`
  const { data, error } = await supabase.storage.from('books').download(defaultPath)
  if (error || !data) return null

  const text = await data.text()
  return JSON.parse(text) as BookContent
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ hash: string }> },
) {
  const { hash } = await params
  const url = new URL(request.url)
  const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1)

  const redis = getRedis()
  const contentCacheKey = `book:content:v2:${hash}`
  const boundariesCacheKey = `book:boundaries:v2:${hash}`

  // Load content (from cache or Supabase)
  const cachedContent = await redis.get(contentCacheKey)
  let content: BookContent
  if (!cachedContent) {
    const fetched = await fetchFullContent(hash)
    if (!fetched) return NextResponse.json({ error: 'Content not found' }, { status: 404 })
    content = fetched
    await redis.set(contentCacheKey, JSON.stringify(content), { ex: CACHE_TTL })
  } else {
    content = (typeof cachedContent === 'string' ? JSON.parse(cachedContent) : cachedContent) as BookContent
  }

  // Load or compute page boundaries
  const cachedBoundaries = await redis.get(boundariesCacheKey)
  let boundaries: PageBoundary[]
  if (!cachedBoundaries) {
    boundaries = calculatePages(content.paragraphs)
    await redis.set(boundariesCacheKey, JSON.stringify(boundaries), { ex: CACHE_TTL })
  } else {
    boundaries = (typeof cachedBoundaries === 'string' ? JSON.parse(cachedBoundaries) : cachedBoundaries) as PageBoundary[]
  }

  const boundary = boundaries[page - 1]
  if (!boundary) return NextResponse.json({ error: 'Page not found' }, { status: 404 })

  const pageParagraphs = content.paragraphs.slice(boundary.startParagraphIdx, boundary.endParagraphIdx)

  // Build TOC mapping (serialized as array since Map isn't JSON-serializable)
  const tocMappingEntries = content.toc?.length
    ? Array.from(buildTocMapping(content.toc, content.paragraphs, boundaries).values())
    : undefined

  return NextResponse.json({
    paragraphs: pageParagraphs,
    totalPages: boundaries.length,
    page,
    toc: content.toc,
    tocMapping: tocMappingEntries,
  })
}
