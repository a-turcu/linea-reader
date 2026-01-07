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

  // Actions
  setBooks: (books: Book[]) => void;
  addBook: (book: Book) => void;
  removeBook: (id: string) => void;
  updateBook: (id: string, updates: Partial<Book>) => void;
  selectBook: (id: string | null) => void;
  getBook: (id: string) => Book | undefined;
  setLoading: (loading: boolean) => void;
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      books: [],
      selectedBookId: null,
      isLoading: false,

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

      setLoading: (loading) => set({ isLoading: loading })
    }),
    {
      name: 'library-storage',
      partialize: (state) => ({
        books: state.books,
        selectedBookId: state.selectedBookId
      })
    }
  )
);
