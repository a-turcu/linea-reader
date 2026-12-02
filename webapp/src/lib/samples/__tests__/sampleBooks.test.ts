import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db, storageService } from '@/lib/db';
import {
  sampleBooksToSeed, ensureSampleBook, dismissSample, loadSampleBundle, __resetSampleCache,
} from '@/lib/samples/sampleBooks';
import type { SampleBundle } from '@/types/sample';

const bundle: SampleBundle = {
  version: 1,
  book: { id: 'sample-nl', title: 'Camera Obscura', author: 'Hildebrand', sourceLanguage: 'nl', source: 'x' },
  paragraphs: [{ index: 0, originalText: 'Hallo.', status: 'completed' }],
  groupings: {},
  chains: {},
};

const store: Record<string, string> = {};
beforeEach(async () => {
  await db.books.clear();
  await db.bookContents.clear();
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(bundle))));
  __resetSampleCache();
});

describe('sampleBooksToSeed', () => {
  it('returns all five samples for an empty library', () => {
    expect(sampleBooksToSeed([]).map(b => b.id).sort())
      .toEqual(['sample-de', 'sample-es', 'sample-fr', 'sample-it', 'sample-nl']);
  });
  it('skips samples already present or dismissed', () => {
    dismissSample('sample-de');
    const existing = [{ ...sampleBooksToSeed([])[0] }];
    const ids = sampleBooksToSeed(existing).map(b => b.id);
    expect(ids).not.toContain(existing[0].id);
    expect(ids).not.toContain('sample-de');
  });
  it('marks seeded books as samples with a stable hash', () => {
    const nl = sampleBooksToSeed([]).find(b => b.id === 'sample-nl')!;
    expect(nl).toMatchObject({ isSample: true, sourceLanguage: 'nl', hash: 'sample-nl-v1', title: 'Camera Obscura' });
  });
});

describe('ensureSampleBook', () => {
  it('writes book and content when missing, and clears the dismissal', async () => {
    dismissSample('sample-nl');
    await ensureSampleBook('sample-nl');
    expect(await storageService.getBook('sample-nl')).toMatchObject({ paragraphCount: 1 });
    expect((await storageService.getBookContentByHash('sample-nl-v1'))?.paragraphs).toHaveLength(1);
    expect(sampleBooksToSeed([]).map(b => b.id)).toContain('sample-nl');
  });
  it('is idempotent and fetches the bundle once', async () => {
    await ensureSampleBook('sample-nl');
    await ensureSampleBook('sample-nl');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('preserves reading progress on an existing row', async () => {
    await ensureSampleBook('sample-nl');
    await storageService.updateBook('sample-nl', { lastPage: 3 });
    await ensureSampleBook('sample-nl');
    expect((await storageService.getBook('sample-nl'))?.lastPage).toBe(3);
  });
});

describe('loadSampleBundle', () => {
  it('rejects when the bundle request fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    await expect(loadSampleBundle('de')).rejects.toThrow(/404/);
  });
});
