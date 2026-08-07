import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, storageService } from '@/lib/db';
import type { Book } from '@/types/book';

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