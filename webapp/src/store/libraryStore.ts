/**
 * Library Store - manages the collection of books
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Book } from '@/types/book';

interface LibraryState {
  books: Book[];
  selectedBookId: string | null;
  isLoading: boolean;

  // Background translation status (not persisted)
  backgroundStatus: Map<string, string>;

  // Actions
  setBooks: (books: Book[]) => void;
  addBook: (book: Book) => void;
  removeBook: (id: string) => void;
  updateBook: (id: string, updates: Partial<Book>) => void;
  selectBook: (id: string | null) => void;
  getBook: (id: string) => Book | undefined;
  setLoading: (loading: boolean) => void;
  setBackgroundStatus: (bookId: string, status: string) => void;
  clearBackgroundStatus: (bookId: string) => void;
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      books: [],
      selectedBookId: null,
      isLoading: false,
      backgroundStatus: new Map(),

      setBooks: (books) => set({ books }),

      addBook: (book) => set((state) => ({
        books: [...state.books, book]
      })),

      removeBook: (id) => set((state) => ({
        books: state.books.filter(b => b.id !== id),
        selectedBookId: state.selectedBookId === id ? null : state.selectedBookId
      })),

      updateBook: (id, updates) => set((state) => ({
        books: state.books.map(b =>
          b.id === id ? { ...b, ...updates, updatedAt: Date.now() } : b
        )
      })),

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
    }),
    {
      name: 'library-storage',
      version: 1,
      migrate: (persisted) => persisted as LibraryState,
      partialize: (state) => ({
        books: state.books,
        selectedBookId: state.selectedBookId
      })
    }
  )
);
