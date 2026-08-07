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
  if (!lang || !Array.isArray(words) || words.length > 500) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const lemmas: Record<string, string> = {};
  for (const w of words) {
    const lemma = await lemmatize(w, lang);
    if (lemma !== w.toLowerCase()) lemmas[w.toLowerCase()] = lemma;
  }
  return NextResponse.json({ lemmas });
}