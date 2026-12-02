import type { GroupResponse } from '@/types/group';
import type { ChainResponse } from '@/types/chain';
import { apiKeyHeaders } from '@/lib/apiKeyClient';
import { sampleLangFromId } from '@/lib/samples/config';
import { loadSampleBundle } from '@/lib/samples/sampleBooks';

export const SAMPLE_MISSING = 'Not available in the sample';

interface BookRef {
  id: string;
  sourceLanguage: string;
}

export interface ChainArgs {
  /** `${globalParagraphIndex}:${sentenceIndex}` */
  key: string;
  cacheKey: string;
  lemma: string;
  surface: string;
  sentence: string;
  model: string;
}

export async function getGrouping(book: BookRef, key: string, text: string): Promise<GroupResponse> {
  const lang = sampleLangFromId(book.id);
  if (lang) {
    const g = (await loadSampleBundle(lang)).groupings[key];
    if (!g) throw new Error(SAMPLE_MISSING);
    return g;
  }
  const r = await fetch('/api/group', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lang: book.sourceLanguage, text }),
  });
  return (await r.json()) as GroupResponse;
}

export async function getChain(book: BookRef, a: ChainArgs): Promise<ChainResponse> {
  const lang = sampleLangFromId(book.id);
  if (lang) {
    const c = (await loadSampleBundle(lang)).chains[`${a.key}:${a.cacheKey}`];
    if (!c) throw new Error(SAMPLE_MISSING);
    return c;
  }
  const r = await fetch('/api/chain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...apiKeyHeaders() },
    body: JSON.stringify({
      word: a.lemma,
      sentence: a.sentence,
      sourceLang: book.sourceLanguage,
      construction: a.surface,
      model: a.model,
    }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
  return (await r.json()) as ChainResponse;
}
