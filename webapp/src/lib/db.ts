/**
 * IndexedDB setup using Dexie.
 *
 * IDB is a CACHE, not a source of truth. The book list lives in Postgres
 * (see lib/db/actions.ts). IDB holds only:
 *   - bookContents — keyed by hash (so re-imports reuse the cache)
 *   - wordVocab   — local mirror for offline vocab reads
 */

import Dexie, { type Table } from 'dexie';
import type { BookContent, Paragraph } from '@/types/book';
import type { VocabEntry } from '@/types/vocabulary';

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
  bookContents!: Table<BookContentRecord>;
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

    // Version 6: drop the translations table (migration away from old
    // translation pipeline).
    // Also drop wordVocab so v7 can recreate it with a new primary key.
    // Dexie/IndexedDB cannot alter a primary key in place ("Not yet support
    // for changing primary key"), so the rekey must be a drop + recreate
    // across two versions. Existing v6 rows are discarded; data will be
    // re-synced from the server on next open.
    this.version(6).stores({
      bookContents: 'hash',
      wordVocab: null,
    });

    // Version 7: recreate wordVocab with id as primary key and
    // [lemma+language+translation] compound index for sense-level lookups.
    this.version(7).stores({
      bookContents: 'hash',
      wordVocab: 'id, [lemma+language+translation], language, lemma',
    });
  }
}

export const db = new ReaderDatabase();

/**
 * Clear all local cache data (IndexedDB + localStorage).
 * Called on sign-out so the next user doesn't see stale content.
 */
export async function clearAllLocalData(): Promise<void> {
  await db.delete();
  // Re-open so the DB is usable if needed before page reload
  await db.open();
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

  // Vocabulary
  async getVocabEntry(lemma: string, language: string, translation: string): Promise<VocabEntry | undefined> {
    return db.wordVocab.where('[lemma+language+translation]').equals([lemma, language, translation]).first();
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
