import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, storageService } from '@/lib/db';
import type { Book } from '@/types/book';
import type { VocabEntry } from '@/types/vocabulary';

function makeVocabEntry(key: string, overrides: Partial<VocabEntry> = {}): VocabEntry {
  const [surfaceForm, language] = key.split('_');
  return {
    surfaceForm,
    language,
    type: 'word',
    encounterCount: 1,
    encounterTimestamps: [1000],
    lookupCount: 0,
    lookupTimestamps: [],
    hoverCount: 0,
    hoverTimestamps: [],
    bookIds: ['b1'],
    firstSeen: 1000,
    lastSeen: 1000,
    correctionCount: 0,
    frequencyTier: null,
    manualAdjustment: 0,
    ...overrides,
  };
}

function makeBook(id: string, overrides: Partial<Book> = {}): Book {
  return {
    id,
    title: `Book ${id}`,
    author: undefined,
    sourceLanguage: 'nl',
    targetLanguage: 'en',
    createdAt: 1000,
    updatedAt: 1000,
    progress: 0,
    paragraphCount: 10,
    format: 'txt',
    hash: `hash-${id}`,
    ...overrides,
  };
}

describe('db schema', () => {
  it('migrates to version 6 with a books table', async () => {
    expect(db.verno).toBe(6);
    expect(db.books).toBeDefined();
  });
});

describe('storageService books CRUD', () => {
  beforeEach(async () => {
    await db.books.clear();
  });

  afterAll(async () => {
    await db.delete();
    db.close();
  });

  it('putBook persists a book and stamps updatedAt without clobbering createdAt', async () => {
    await storageService.putBook(makeBook('b1', { createdAt: 111, updatedAt: 222 }));

    const stored = await db.books.get('b1');
    expect(stored).toBeDefined();
    expect(stored!.title).toBe('Book b1');
    expect(stored!.createdAt).toBe(111);
    expect(stored!.updatedAt).toBeGreaterThanOrEqual(222);
  });

  it('putBooks bulk-persists books with a single updatedAt', async () => {
    await storageService.putBooks([makeBook('b1'), makeBook('b2')]);

    const stored = await db.books.bulkGet(['b1', 'b2']);
    expect(stored).toHaveLength(2);
    expect(stored[0]!.id).toBe('b1');
    expect(stored[1]!.id).toBe('b2');
    expect(stored[0]!.updatedAt).toBe(stored[1]!.updatedAt);
  });

  it('getAllBooks returns every persisted book', async () => {
    await storageService.putBooks([makeBook('b1'), makeBook('b2')]);

    const all = await storageService.getAllBooks();
    expect(all.map(b => b.id).sort()).toEqual(['b1', 'b2']);
  });

  it('getBook returns a single book by id (undefined when missing)', async () => {
    await storageService.putBooks([makeBook('b1'), makeBook('b2')]);

    const found = await storageService.getBook('b2');
    expect(found).toBeDefined();
    expect(found!.id).toBe('b2');

    const missing = await storageService.getBook('nope');
    expect(missing).toBeUndefined();
  });

  it('deleteBook removes a book and leaves others intact', async () => {
    await storageService.putBooks([makeBook('b1'), makeBook('b2')]);

    await storageService.deleteBook('b1');

    const remaining = await storageService.getAllBooks();
    expect(remaining.map(b => b.id)).toEqual(['b2']);
  });

  it('updateBook patches fields, bumps updatedAt, keeps createdAt', async () => {
    await storageService.putBook(makeBook('b1', { createdAt: 111 }));

    await storageService.updateBook('b1', { progress: 0.5, lastPage: 7 });

    const stored = await db.books.get('b1');
    expect(stored!.progress).toBe(0.5);
    expect(stored!.lastPage).toBe(7);
    expect(stored!.createdAt).toBe(111);
    expect(stored!.updatedAt).toBeGreaterThan(stored!.createdAt);
    expect(stored!.title).toBe('Book b1');
  });
});

describe('storageService vocab persistence (fake-indexeddb round-trip)', () => {
  beforeEach(async () => {
    if (!db.isOpen()) await db.open();
    await db.wordVocab.clear();
  });

  afterAll(async () => {
    if (db.isOpen()) {
      await db.delete();
      db.close();
    }
  });

  it('putVocabEntries then getAllVocab round-trips entries with surface form and timestamps intact', async () => {
    const entries = [
      makeVocabEntry('boek_nl', { encounterCount: 3, encounterTimestamps: [3000, 2000, 1000], lastSeen: 3000, firstSeen: 1000 }),
      makeVocabEntry('het_nl', { encounterCount: 2, encounterTimestamps: [2500, 1500], lastSeen: 2500, firstSeen: 1500 }),
    ];

    await storageService.putVocabEntries(entries);

    const all = await storageService.getAllVocab();
    expect(all).toHaveLength(2);
    const boek = all.find(e => e.surfaceForm === 'boek')!;
    const het = all.find(e => e.surfaceForm === 'het')!;
    expect(boek.language).toBe('nl');
    expect(boek.encounterCount).toBe(3);
    expect(boek.encounterTimestamps).toEqual([3000, 2000, 1000]);
    expect(boek.lastSeen).toBe(3000);
    expect(boek.firstSeen).toBe(1000);
    expect(het.encounterCount).toBe(2);
    expect(het.encounterTimestamps).toEqual([2500, 1500]);
  });

  it('keys entries by [surfaceForm+language] so distinct languages do not collide', async () => {
    await storageService.putVocabEntries([
      makeVocabEntry('the_nl'),
      makeVocabEntry('the_en'),
    ]);

    const all = await storageService.getAllVocab();
    expect(all).toHaveLength(2);
    expect(all.map(e => e.language).sort()).toEqual(['en', 'nl']);
  });

  it('getVocabByLanguage returns only entries for that language', async () => {
    await storageService.putVocabEntries([
      makeVocabEntry('the_nl'),
      makeVocabEntry('the_en'),
      makeVocabEntry('het_nl'),
    ]);

    const nl = await storageService.getVocabByLanguage('nl');
    expect(nl.map(e => e.surfaceForm).sort()).toEqual(['het', 'the']);
    const en = await storageService.getVocabByLanguage('en');
    expect(en.map(e => e.surfaceForm)).toEqual(['the']);
  });

  it('getVocabEntry retrieves by composite key', async () => {
    await storageService.putVocabEntries([
      makeVocabEntry('the_nl'),
      makeVocabEntry('the_en'),
    ]);

    const found = await storageService.getVocabEntry('the', 'en');
    expect(found).toBeDefined();
    expect(found!.language).toBe('en');
    const missing = await storageService.getVocabEntry('the', 'fr');
    expect(missing).toBeUndefined();
  });

  it('re-put with same key overwrites (idempotent for store re-persist)', async () => {
    await storageService.putVocabEntries([makeVocabEntry('boek_nl', { lastSeen: 1000 })]);
    await storageService.putVocabEntries([makeVocabEntry('boek_nl', { lastSeen: 2000 })]);

    const all = await storageService.getAllVocab();
    expect(all).toHaveLength(1);
    expect(all[0]!.lastSeen).toBe(2000);
  });

  it('retains full records visible to the store initialize path (getAllVocab)', async () => {
    const entry = makeVocabEntry('expression_en', {
      type: 'expression',
      lemma: 'expression',
      encounterCount: 5,
      lookupCount: 2,
      lookupTimestamps: [1000, 900],
      hoverCount: 1,
      hoverTimestamps: [800],
      manualAdjustment: 2,
      correctionCount: 1,
      frequencyTier: 2,
      bookIds: ['b1', 'b2'],
      lastLookup: 1000,
      lastContext: 'an expression context',
      lastTranslation: 'an expression meaning',
    });
    await storageService.putVocabEntries([entry]);

    const all = await storageService.getAllVocab();
    expect(all).toHaveLength(1);
    const stored = all[0]!;
    expect(stored.type).toBe('expression');
    expect(stored.lemma).toBe('expression');
    expect(stored.lookupCount).toBe(2);
    expect(stored.lookupTimestamps).toEqual([1000, 900]);
    expect(stored.hoverCount).toBe(1);
    expect(stored.hoverTimestamps).toEqual([800]);
    expect(stored.manualAdjustment).toBe(2);
    expect(stored.correctionCount).toBe(1);
    expect(stored.frequencyTier).toBe(2);
    expect(stored.bookIds).toEqual(['b1', 'b2']);
    expect(stored.lastLookup).toBe(1000);
    expect(stored.lastContext).toBe('an expression context');
    expect(stored.lastTranslation).toBe('an expression meaning');
  });
});