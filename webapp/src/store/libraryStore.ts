/**
 * Library Store - in-memory collection of books, persisted to IndexedDB.
 *
 * IndexedDB (the `books` table, see lib/db.ts) is the source of truth.
 * `initialize()` hydrates the store from IDB once; `addBook`/`removeBook`/
 * `updateBook` write through to IDB so the local library survives reloads.
 */

import { create } from 'zustand';
import type { Book } from '@/types/book';
import { storageService } from '@/lib/db';

interface LibraryState {
  books: Book[];
  selectedBookId: string | null;
  isLoading: boolean;

  // Background translation status (not persisted)
  backgroundStatus: Map<string, string>;

  // Actions
  initialize: () => Promise<void>;
  setBooks: (books: Book[]) => void;
  addBook: (book: Book) => Promise<void>;
  removeBook: (id: string) => Promise<void>;
  updateBook: (id: string, updates: Partial<Book>) => Promise<void>;
  selectBook: (id: string | null) => void;
  getBook: (id: string) => Book | undefined;
  setLoading: (loading: boolean) => void;
  setBackgroundStatus: (bookId: string, status: string) => void;
  clearBackgroundStatus: (bookId: string) => void;
}

// Default books for a fresh local install. The default-book catalog lived in
// Postgres (`default_books`) and was removed with the auth surface in Task
// 3.1; a local-only app starts with an empty library. Keep the list here so
// future local defaults can be added and seeded on first launch.
const DEFAULT_BOOKS: Book[] = [];

export const useLibraryStore = create<LibraryState>()((set, get) => ({
  books: [],
  selectedBookId: null,
  isLoading: false,
  backgroundStatus: new Map(),

  // Hydrate once from IndexedDB (no user dependency — single local user).
  // Seed default books ONLY when the library is empty.
  initialize: async () => {
    let books = await storageService.getAllBooks();
    if (books.length === 0 && DEFAULT_BOOKS.length > 0) {
      await storageService.putBooks(DEFAULT_BOOKS);
      books = DEFAULT_BOOKS;
    }
    set({ books, isLoading: false });
  },

  setBooks: (books) => set({ books }),

  addBook: async (book) => {
    await storageService.putBook(book);
    set((state) => ({
      books: [...state.books, book]
    }));
  },

  removeBook: async (id) => {
    await storageService.deleteBook(id);
    set((state) => ({
      books: state.books.filter(b => b.id !== id),
      selectedBookId: state.selectedBookId === id ? null : state.selectedBookId
    }));
  },

  updateBook: async (id, updates) => {
    await storageService.updateBook(id, updates);
    set((state) => ({
      books: state.books.map(b =>
        b.id === id ? { ...b, ...updates, updatedAt: Date.now() } : b
      )
    }));
  },

  selectBook: (id) => set({ selectedBookId: id }),

  getBook: (id) => get().books.find(b => b.id === id),

  setLoading: (loading) => set({ isLoading: loading }),

  setBackgroundStatus: (bookId, status) => set((state) => {
    const next = new Map(state.backgroundStatus);
    next.set(bookId, status);
    return { backgroundStatus: next };
  }),

  clearBackgroundStatus: (bookId) => set((state) => {
    const next = new Map(state.backgroundStatus);
    next.delete(bookId);
    return { backgroundStatus: next };
  })
}));
