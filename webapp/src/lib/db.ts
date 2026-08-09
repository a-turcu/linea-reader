/**
 * IndexedDB setup using Dexie.
 *
 * IDB is the local source of truth (single user, no server DB). IDB holds:
 *   - books         — the book list (source of truth)
 *   - bookContents — keyed by hash (so re-imports reuse the cache)
 *   - translations — keyed by `${bookId}-${paragraphIndex}`
 *   - wordVocab    — local vocab store for offline reads
 */

import Dexie, { type Table } from 'dexie';
import type { Book, BookContent, Paragraph } from '@/types/book';
import type { ParagraphTranslation, AlignmentPairInfo } from '@/types/translation';
import type { VocabEntry } from '@/types/vocabulary';

/**
 * Reconstitute Map objects that were serialized to plain objects by IndexedDB,
 * and migrate legacy field names (t4t → translation, t4tTokens → translationTokens,
 * t4tAlignments → alignments) from cached data.
 */
export function reconstituteMaps(data: ParagraphTranslation): ParagraphTranslation {
  for (const sentence of data.sentences) {
    // Migrate legacy t4t field names from cached IndexedDB data
    const s = sentence as unknown as Record<string, unknown>;
    if (s.t4t !== undefined && s.translation === undefined) {
      (sentence as { translation: string }).translation = s.t4t as string;
      delete s.t4t;
    }
    if (s.t4tTokens !== undefined && s.translationTokens === undefined) {
      (sentence as { translationTokens: string[] }).translationTokens = s.t4tTokens as string[];
      delete s.t4tTokens;
    }
    if (s.t4tAlignments !== undefined && s.alignments === undefined) {
      (sentence as { alignments: unknown }).alignments = s.t4tAlignments;
      delete s.t4tAlignments;
    }

    if (sentence?.alignments) {
      for (const group of sentence.alignments) {
        if (group?.pairInfo && !(group.pairInfo instanceof Map)) {
          const entries = Object.entries(group.pairInfo as unknown as Record<string, AlignmentPairInfo>);
          group.pairInfo = new Map(entries);
        }
      }
    }
  }
  return data;
}

interface TranslationRecord {
  key: string; // Format: "bookId-paragraphIndex"
  data: ParagraphTranslation;
}

/**
 * Book content record. Keyed by `hash` so the same file imported by any user
 * (or re-imported after delete) shares one cached blob. `bookId` is kept as a
 * denormalized field for convenience but is not the primary key.
 */
interface BookContentRecord {
  hash: string;
  bookId: string;
  paragraphs: Paragraph[];
  // TOC stored as JSON blob to avoid recursive type issues
  toc?: unknown;
}

class ReaderDatabase extends Dexie {
  books!: Table<Book>;
  bookContents!: Table<BookContentRecord>;
  translations!: Table<TranslationRecord>;
  wordVocab!: Table<VocabEntry>;

  constructor() {
    super('ReaderDB');

    // Version 1-3: legacy schemas kept for upgrade path
    this.version(1).stores({
      books: 'id, title, createdAt, updatedAt',
      bookContents: 'bookId',
      translations: 'key'
    });

    this.version(2).stores({
      books: 'id, title, createdAt, updatedAt, hash',
      bookContents: 'bookId',
      translations: 'key'
    });

    this.version(3).stores({
      books: 'id, title, createdAt, updatedAt, hash',
      bookContents: 'bookId',
      translations: 'key',
      wordVocab: '[surfaceForm+language], language, lastSeen'
    });

    // Version 4: drop legacy stores.
    // - Drop `books` (Postgres is source of truth).
    // - Drop `bookContents` so v5 can recreate it with a new primary key.
    //   Dexie/IndexedDB cannot alter a primary key in place ("Not yet support
    //   for changing primary key"), so the rekey must be a drop + recreate
    //   across two versions. Existing v3 rows (keyed by bookId) are discarded;
    //   content will be re-cached on next open. We don't migrate them because
    //   we don't have the hash available at migration time.
    this.version(4).stores({
      books: null,
      bookContents: null,
      translations: 'key',
      wordVocab: '[surfaceForm+language], language, lastSeen'
    });

    // Version 5: recreate bookContents keyed by hash (shareable, survives
    // delete+re-import).
    this.version(5).stores({
      bookContents: 'hash',
      translations: 'key',
      wordVocab: '[surfaceForm+language], language, lastSeen'
    });

    // Version 6: books table — local source of truth (single user, no server DB).
    this.version(6).stores({
      books: 'id, hash, language, createdAt, updatedAt',
      bookContents: 'hash',
      translations: 'key',
      wordVocab: '[surfaceForm+language], language, lastSeen'
    });
  }
}

export const db = new ReaderDatabase();

/**
 * Clear all local data (IndexedDB + localStorage).
 * Used by the settings "Clear all data" action.
 */
export async function clearAllLocalData(): Promise<void> {
  await db.delete();
  // Re-open so the DB is usable if needed before page reload
  await db.open();
  // Clear persisted Zustand stores
  localStorage.removeItem('library-storage');
  localStorage.removeItem('onboarding-storage');
  localStorage.removeItem('vocabulary-storage');
}

// Storage service functions
export const storageService = {
  // Books (local source of truth)
  async getAllBooks(): Promise<Book[]> {
    return db.books.toArray();
  },

  async getBook(id: string): Promise<Book | undefined> {
    return db.books.get(id);
  },

  async putBook(book: Book): Promise<void> {
    await db.books.put({ ...book, updatedAt: Date.now() });
  },

  async putBooks(books: Book[]): Promise<void> {
    const now = Date.now();
    await db.books.bulkPut(books.map(b => ({ ...b, updatedAt: now })));
  },

  async deleteBook(id: string): Promise<void> {
    await db.books.delete(id);
  },

  async updateBook(id: string, updates: Partial<Book>): Promise<void> {
    await db.books.update(id, { ...updates, updatedAt: Date.now() });
  },

  // Book Content (keyed by hash)
  async saveBookContentByHash(hash: string, content: BookContent): Promise<void> {
    await db.bookContents.put({
      hash,
      bookId: content.bookId,
      paragraphs: content.paragraphs,
      toc: content.toc,
    });
  },

  async getBookContentByHash(hash: string): Promise<BookContent | undefined> {
    const record = await db.bookContents.get(hash);
    if (!record) return undefined;
    return {
      bookId: record.bookId,
      paragraphs: record.paragraphs,
      toc: record.toc,
    } as BookContent;
  },

  async deleteBookContentByHash(hash: string): Promise<void> {
    await db.bookContents.delete(hash);
  },

  // Translations
  async saveTranslation(
    bookId: string,
    paragraphIndex: number,
    data: ParagraphTranslation
  ): Promise<void> {
    const key = `${bookId}-${paragraphIndex}`;
    await db.translations.put({ key, data });
  },

  async getTranslation(
    bookId: string,
    paragraphIndex: number
  ): Promise<ParagraphTranslation | undefined> {
    const key = `${bookId}-${paragraphIndex}`;
    const result = await db.translations.get(key);
    return result?.data ? reconstituteMaps(result.data) : undefined;
  },

  async getTranslationsBatch(
    bookId: string,
    startIndex: number,
    count: number
  ): Promise<Map<number, ParagraphTranslation>> {
    const results = new Map<number, ParagraphTranslation>();
    const keys = Array.from({ length: count }, (_, i) => `${bookId}-${startIndex + i}`);
    const records = await db.translations.bulkGet(keys);

    records.forEach((record, i) => {
      if (record) {
        results.set(startIndex + i, reconstituteMaps(record.data));
      }
    });

    return results;
  },

  async deleteTranslation(bookId: string, paragraphIndex: number): Promise<void> {
    const key = `${bookId}-${paragraphIndex}`;
    await db.translations.delete(key);
  },

  async clearAllTranslations(bookId: string): Promise<void> {
    const translationKeys = await db.translations
      .where('key')
      .startsWith(`${bookId}-`)
      .primaryKeys();
    await db.translations.bulkDelete(translationKeys);
  },

  /**
   * Get all translations for a book - useful when we don't know paragraph count yet
   * This enables parallel loading with book content
   */
  async getAllTranslationsForBook(bookId: string): Promise<Map<number, ParagraphTranslation>> {
    const results = new Map<number, ParagraphTranslation>();
    const prefix = `${bookId}-`;

    // Use prefix query to get all translations for this book
    const records = await db.translations
      .where('key')
      .startsWith(prefix)
      .toArray();

    records.forEach(record => {
      // Extract paragraph index from key (format: "bookId-paragraphIndex")
      const indexStr = record.key.slice(prefix.length);
      const index = parseInt(indexStr, 10);
      if (!isNaN(index)) {
        results.set(index, reconstituteMaps(record.data));
      }
    });

    return results;
  },

  async getAllTranslations(): Promise<Array<{ key: string; data: ParagraphTranslation }>> {
    return db.translations.toArray();
  },

  // Vocabulary
  async getVocabEntry(surfaceForm: string, language: string): Promise<VocabEntry | undefined> {
    return db.wordVocab.get([surfaceForm, language]);
  },

  async putVocabEntry(entry: VocabEntry): Promise<void> {
    await db.wordVocab.put(entry);
  },

  async putVocabEntries(entries: VocabEntry[]): Promise<void> {
    await db.wordVocab.bulkPut(entries);
  },

  async getAllVocab(): Promise<VocabEntry[]> {
    return db.wordVocab.toArray();
  },

  async getVocabByLanguage(language: string): Promise<VocabEntry[]> {
    return db.wordVocab.where('language').equals(language).toArray();
  },

  async getVocabCount(): Promise<number> {
    return db.wordVocab.count();
  },
};
