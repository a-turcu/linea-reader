import type { NextRequest } from 'next/server';
import nl from '@/data/lemmas/nl.json';
import it from '@/data/lemmas/it.json';
import fr from '@/data/lemmas/fr.json';
import de from '@/data/lemmas/de.json';
import es from '@/data/lemmas/es.json';

const DICTS: Record<string, Record<string, string>> = { nl, it, fr, de, es };

export async function lemmatize(word: string, lang: string): Promise<string> {
  const key = word.toLowerCase();
  const dict = DICTS[lang];
  return dict?.[key] ?? key;
}