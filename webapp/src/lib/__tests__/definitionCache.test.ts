import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { WordDefinition } from '@/types/definition';

const { mockGet, mockSet } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockSet: vi.fn(),
}));

vi.mock('@upstash/redis', () => ({
  Redis: class {
    get = mockGet;
    set = mockSet;
  },
}));

import { getCachedDefinition, cacheDefinition } from '../definitionCache';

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
  beforeEach(() => vi.clearAllMocks());

  it('returns cached definition when found', async () => {
    mockGet.mockResolvedValue(sampleDef);
    const result = await getCachedDefinition('lopen', 'walked', 'nl');
    expect(result).toEqual(sampleDef);
    expect(mockGet).toHaveBeenCalledWith('defcache:nl:lopen:walked');
  });

  it('returns null on cache miss', async () => {
    mockGet.mockResolvedValue(null);
    const result = await getCachedDefinition('lopen', 'walked', 'nl');
    expect(result).toBeNull();
  });

  it('returns null on Redis error', async () => {
    mockGet.mockRejectedValue(new Error('timeout'));
    const result = await getCachedDefinition('lopen', 'walked', 'nl');
    expect(result).toBeNull();
  });

  it('lowercases key components', async () => {
    mockGet.mockResolvedValue(null);
    await getCachedDefinition('Lopen', 'Walked', 'NL');
    expect(mockGet).toHaveBeenCalledWith('defcache:nl:lopen:walked');
  });
});

describe('cacheDefinition', () => {
  beforeEach(() => vi.clearAllMocks());

  it('stores definition in Redis', async () => {
    await cacheDefinition('lopen', 'walked', 'nl', sampleDef);
    expect(mockSet).toHaveBeenCalledWith('defcache:nl:lopen:walked', sampleDef);
  });

  it('does not throw on Redis error', async () => {
    mockSet.mockRejectedValue(new Error('timeout'));
    await expect(cacheDefinition('lopen', 'walked', 'nl', sampleDef)).resolves.toBeUndefined();
  });
});
