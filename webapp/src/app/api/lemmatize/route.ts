import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const MAX_WORDS = 500;

export async function POST(request: NextRequest) {
  // Auth check
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { words: string[]; lang: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { words, lang } = body;
  if (!Array.isArray(words) || !lang) {
    return NextResponse.json({ error: 'Missing required fields: words (array), lang' }, { status: 400 });
  }

  // Deduplicate and limit
  const unique = [...new Set(words.map(w => w.toLowerCase()))].slice(0, MAX_WORDS);

  try {
    // Batch lookup: use Redis HMGET for efficiency (single round-trip)
    const results = await redis.hmget<Record<string, string | null>>(`lemma:${lang}`, ...unique);

    const lemmas: Record<string, string> = {};
    if (!results) return NextResponse.json({ lemmas });
    for (const word of unique) {
      const lemma = results[word];
      if (lemma && lemma !== word) {
        lemmas[word] = lemma;
      }
      // Omit words where lemma === surface form (saves payload)
    }

    return NextResponse.json({ lemmas });
  } catch (err) {
    console.error('Batch lemmatize error:', err);
    return NextResponse.json({ error: 'Lemmatize failed' }, { status: 502 });
  }
}
