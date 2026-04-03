/**
 * IndexedDB setup using Dexie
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

// Database-specific type to avoid Dexie's recursive type issue with TOCItem
interface BookContentRecord {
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

    // Version 1: Initial schema
    this.version(1).stores({
      books: 'id, title, createdAt, updatedAt',
      bookContents: 'bookId',
      translations: 'key'
    });

    // Version 2: Add hash index for deduplication
    this.version(2).stores({
      books: 'id, title, createdAt, updatedAt, hash',
      bookContents: 'bookId',
      translations: 'key'
    });

    // Version 3: Add vocabulary tracking table
    this.version(3).stores({
      books: 'id, title, createdAt, updatedAt, hash',
      bookContents: 'bookId',
      translations: 'key',
      wordVocab: '[surfaceForm+language], language, lastSeen'
    });
  }
}

export const db = new ReaderDatabase();

/**
 * Clear all local data (IndexedDB + localStorage).
 * Called on sign-out so the next user doesn't see stale books.
 */
export async function clearAllLocalData(): Promise<void> {
  await db.delete();
  // Re-open so the DB is usable if needed before page reload
  await db.open();
  // Clear persisted Zustand stores
  localStorage.removeItem('library-storage');
  localStorage.removeItem('onboarding-storage');
  localStorage.removeItem('vocabulary-storage');
  // Clear the stored user ID
  localStorage.removeItem('reader-local-user-id');
}

/**
 * Check if the local cache belongs to the given user.
 * If not, clear it so stale data from another user isn't shown.
 */
export async function ensureLocalDataBelongsToUser(userId: string): Promise<void> {
  const storedUserId = localStorage.getItem('reader-local-user-id');
  if (storedUserId && storedUserId !== userId) {
    console.log('[DB] Local data belongs to a different user, clearing...');
    await clearAllLocalData();
  }
  localStorage.setItem('reader-local-user-id', userId);
}

// Storage service functions
export const storageService = {
  // Books
  async saveBook(book: Book): Promise<void> {
    await db.books.put(book);
  },

  async getBook(id: string): Promise<Book | undefined> {
    return db.books.get(id);
  },

  async getBookByHash(hash: string): Promise<Book | undefined> {
    return db.books.where('hash').equals(hash).first();
  },

  async getAllBooks(): Promise<Book[]> {
    return db.books.orderBy('createdAt').toArray();
  },

  async deleteBook(id: string): Promise<void> {
    await db.transaction('rw', [db.books, db.bookContents, db.translations], async () => {
      await db.books.delete(id);
      await db.bookContents.delete(id);
      // Delete all translations for this book
      const translationKeys = await db.translations
        .where('key')
        .startsWith(`${id}-`)
        .primaryKeys();
      await db.translations.bulkDelete(translationKeys);
    });
  },

  // Book Content
  async saveBookContent(content: BookContent): Promise<void> {
    await db.bookContents.put(content as BookContentRecord);
  },

  async getBookContent(bookId: string): Promise<BookContent | undefined> {
    const record = await db.bookContents.get(bookId);
    return record as BookContent | undefined;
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

  /**
   * Get book content with pagination - for lazy loading large books
   * Returns a subset of paragraphs without loading entire book into memory
   */
  async getBookContentPage(
    bookId: string,
    startIndex: number,
    count: number
  ): Promise<{ paragraphs: BookContent['paragraphs']; totalCount: number } | undefined> {
    const content = await db.bookContents.get(bookId);
    if (!content) return undefined;

    const totalCount = content.paragraphs.length;
    const endIndex = Math.min(startIndex + count, totalCount);
    const paragraphs = content.paragraphs.slice(startIndex, endIndex);

    return { paragraphs, totalCount };
  },

  /**
   * Get book paragraph count without loading full content
   */
  async getBookParagraphCount(bookId: string): Promise<number> {
    const content = await db.bookContents.get(bookId);
    return content?.paragraphs.length ?? 0;
  },

  /**
   * Update last viewed page for a book (for restoring reading position)
   */
  async updateLastPage(bookId: string, pageIndex: number, progress?: number): Promise<void> {
    await db.books.update(bookId, {
      lastPage: pageIndex,
      ...(progress !== undefined && { progress }),
      updatedAt: Date.now()
    });
  },

  /**
   * Get last viewed page for a book
   */
  async getLastPage(bookId: string): Promise<number> {
    const book = await db.books.get(bookId);
    return book?.lastPage ?? 0;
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
