import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db, storageService } from '@/lib/db';
import { buildExportPayload } from '@/lib/exportData';
import type { Book } from '@/types/book';
import type { VocabEntry } from '@/types/vocabulary';
import type { ParagraphTranslation } from '@/types/translation';
import type { ExportTranslationRecord } from '@/lib/exportData';

function makeBook(id: string, overrides: Partial<Book> = {}): Book {
  return {
    id,
    title: `Book ${id}`,
    sourceLanguage: 'nl',
    targetLanguage: 'en',
    createdAt: 1000,
    updatedAt: 1000,
    progress: 0,
    paragraphCount: 10,
    format: 'txt',
    ...overrides,
  };
}

function makeVocabEntry(surfaceForm: string, overrides: Partial<VocabEntry> = {}): VocabEntry {
  return {
    surfaceForm,
    language: 'nl',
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

function makeTranslation(): ParagraphTranslation {
  return {
    sentences: [
      {
        original: 'De kat zit op de mat',
        translation: 'The cat sits on the mat',
        srcTokens: ['De', 'kat', 'zit', 'op', 'de', 'mat'],
        translationTokens: ['The', 'cat', 'sits', 'on', 'the', 'mat'],
        alignments: [
          {
            sourceWords: [1],
            targetWords: [1],
            groupId: 1,
            pairInfo: new Map([
              ['1-1', { score: 0.99, gap: 0.3, confident: true }],
              ['1-2', { score: 0.4, gap: 0.1, confident: false }],
            ]),
          },
        ],
      },
    ],
    translatedAt: 1000,
  };
}

describe('buildExportPayload', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('includes books, vocabulary, translations and an ISO exportedAt', async () => {
    await db.books.put(makeBook('b1'));
    await db.wordVocab.put(makeVocabEntry('kat'));
    await storageService.saveTranslation('b1', 0, makeTranslation());

    const payload = buildExportPayload({
      books: await storageService.getAllBooks(),
      vocabulary: await storageService.getAllVocab(),
      translations: await storageService.getAllTranslations() as ExportTranslationRecord[],
    });

    expect(payload.books).toHaveLength(1);
    expect(payload.books[0].title).toBe('Book b1');
    expect(payload.vocabulary).toHaveLength(1);
    expect(payload.vocabulary[0].surfaceForm).toBe('kat');
    expect(payload.translations).toHaveLength(1);
    expect(payload.translations[0].key).toBe('b1-0');
    expect(typeof payload.exportedAt).toBe('string');
    expect(Number.isNaN(Date.parse(payload.exportedAt))).toBe(false);
  });

  it('keeps alignments when the translation has no pairInfo maps', () => {
    const translation = makeTranslation();
    translation.sentences[0].alignments![0].pairInfo = undefined;

    const payload = buildExportPayload({
      books: [],
      vocabulary: [],
      translations: [{ key: 'b1-0', data: translation } as ExportTranslationRecord],
    });

    const roundTripped = JSON.parse(JSON.stringify(payload)) as typeof payload;
    const group = roundTripped.translations[0].data.sentences[0].alignments![0];
    expect(group.groupId).toBe(1);
    expect(group.pairInfo).toBeUndefined();
  });

  it('serializes pairInfo Maps to plain records so JSON.stringify preserves them', () => {
    const payload = buildExportPayload({
      books: [],
      vocabulary: [],
      translations: [{ key: 'b1-0', data: makeTranslation() } as ExportTranslationRecord],
    });

    const roundTripped = JSON.parse(JSON.stringify(payload)) as typeof payload;
    const group = roundTripped.translations[0].data.sentences[0].alignments![0];
    expect(group.pairInfo).toEqual({
      '1-1': { score: 0.99, gap: 0.3, confident: true },
      '1-2': { score: 0.4, gap: 0.1, confident: false },
    });
  });

  it('survives an IndexedDB round-trip (Map pairInfo is not lost)', async () => {
    await storageService.saveTranslation('b1', 0, makeTranslation());
    const records = await storageService.getAllTranslations();

    const payload = buildExportPayload({
      books: [],
      vocabulary: [],
      translations: records as ExportTranslationRecord[],
    });

    const roundTripped = JSON.parse(JSON.stringify(payload)) as typeof payload;
    const group = roundTripped.translations[0].data.sentences[0].alignments![0];
    expect(group.pairInfo).toEqual({
      '1-1': { score: 0.99, gap: 0.3, confident: true },
      '1-2': { score: 0.4, gap: 0.1, confident: false },
    });
  });
});
