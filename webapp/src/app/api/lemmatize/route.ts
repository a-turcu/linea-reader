import { NextRequest, NextResponse } from 'next/server';
import { lemmatize } from '@/lib/lemmatize';

export async function POST(request: NextRequest) {
  let body: { words?: string[]; lang?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const { words = [], lang = '' } = body;
  if (!lang || !Array.isArray(words)) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const unique = [...new Set(words.map((w: string) => w.toLowerCase()))].slice(0, 500);
  const lemmas: Record<string, string> = {};
  for (const w of unique) {
    const lemma = await lemmatize(w, lang);
    if (lemma !== w) lemmas[w] = lemma;
  }
  return NextResponse.json({ lemmas });
}