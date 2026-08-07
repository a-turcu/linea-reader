import { describe, it, expect } from 'vitest';
import type { WordDefinition } from '@/types/definition';

import {
  getCachedDefinition,
  cacheDefinition,
  getCachedExpressionDefinition,
  cacheExpressionDefinition,
} from '../definitionCache';

const sampleDef: WordDefinition = {
  type: 'word',
  lemma: 'lopen',
  translation: null,
  partOfSpeech: 'verb',
  note: null,
  examples: [
    { source: 'Hij loopt snel.', translation: 'He walks fast.' },
    { source: 'Ze liep weg.', translation: 'She walked away.' },
  ],
  synonyms: ['wandelen', 'stappen'],
};

describe('getCachedDefinition', () => {
  it('returns cached definition after cacheDefinition', async () => {
    await cacheDefinition('lopen', 'walked', 'nl', sampleDef);
    const result = await getCachedDefinition('lopen', 'walked', 'nl');
    expect(result).toEqual(sampleDef);
  });

  it('returns undefined on cache miss', async () => {
    const result = await getCachedDefinition('rennen', 'ran', 'nl');
    expect(result).toBeUndefined();
  });

  it('different aligned text yields a different cache entry', async () => {
    await cacheDefinition('lopen', 'walked', 'nl', sampleDef);
    const result = await getCachedDefinition('lopen', 'running', 'nl');
    expect(result).toBeUndefined();
  });

  it('handles undefined aligned text', async () => {
    const withoutAlign = { ...sampleDef, lemma: 'lopen' };
    await cacheDefinition('lopen', undefined, 'nl', withoutAlign);
    const result = await getCachedDefinition('lopen', undefined, 'nl');
    expect(result).toEqual(withoutAlign);
  });
});

describe('cacheExpressionDefinition', () => {
  it('round-trips an expression definition', async () => {
    await cacheExpressionDefinition('met alle winden meewaaien', 'nl', { type: 'expression' });
    const result = await getCachedExpressionDefinition('met alle winden meewaaien', 'nl');
    expect(result).toEqual({ type: 'expression' });
  });

  it('returns undefined on miss', async () => {
    const result = await getCachedExpressionDefinition('niet bestaand ding', 'nl');
    expect(result).toBeUndefined();
  });

  it('language isolates entries', async () => {
    await cacheExpressionDefinition('en', 'nl', { type: 'expression' });
    const result = await getCachedExpressionDefinition('en', 'de');
    expect(result).toBeUndefined();
  });
});