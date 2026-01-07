/**
 * Reader Store - manages the current reading session state
 */

import { create } from 'zustand';
import type { Paragraph } from '@/types/book';
import type { ParagraphTranslation } from '@/types/translation';

interface ReaderState {
  bookId: string | null;
  paragraphs: Paragraph[];
  currentParagraphIndex: number;
  wordOverlayVisible: boolean;
  viewMode: 'side-by-side' | 'overlay' | 'original-only';
  isLoading: boolean;

  // Translation cache (in-memory for fast access)
  translationCache: Map<string, ParagraphTranslation>;
  pendingTranslations: Set<string>;

  // Actions
  setBookId: (id: string | null) => void;
  setParagraphs: (paragraphs: Paragraph[]) => void;
  setCurrentParagraph: (index: number) => void;
  toggleWordOverlay: () => void;
  setWordOverlayVisible: (visible: boolean) => void;
  setViewMode: (mode: ReaderState['viewMode']) => void;
  setLoading: (loading: boolean) => void;

  // Translation cache actions
  getTranslation: (paragraphIndex: number) => ParagraphTranslation | undefined;
  setTranslation: (paragraphIndex: number, data: ParagraphTranslation) => void;
  addPendingTranslation: (paragraphIndex: number) => void;
  removePendingTranslation: (paragraphIndex: number) => void;
  isPending: (paragraphIndex: number) => boolean;
  clearCache: () => void;
}

export const useReaderStore = create<ReaderState>()((set, get) => ({
  bookId: null,
  paragraphs: [],
  currentParagraphIndex: 0,
  wordOverlayVisible: false,
  viewMode: 'side-by-side',
  isLoading: false,
  translationCache: new Map(),
  pendingTranslations: new Set(),

  setBookId: (id) => set({ bookId: id }),

  setParagraphs: (paragraphs) => set({ paragraphs }),

  setCurrentParagraph: (index) => set({ currentParagraphIndex: index }),

  toggleWordOverlay: () => set((state) => ({
    wordOverlayVisible: !state.wordOverlayVisible
  })),

  setWordOverlayVisible: (visible) => set({ wordOverlayVisible: visible }),

  setViewMode: (mode) => set({ viewMode: mode }),

  setLoading: (loading) => set({ isLoading: loading }),

  getTranslation: (paragraphIndex) => {
    const { bookId, translationCache } = get();
    if (!bookId) return undefined;
    return translationCache.get(`${bookId}-${paragraphIndex}`);
  },

  setTranslation: (paragraphIndex, data) => {
    const { bookId } = get();
    if (!bookId) return;
    set((state) => {
      const newCache = new Map(state.translationCache);
      newCache.set(`${bookId}-${paragraphIndex}`, data);
      return { translationCache: newCache };
    });
  },

  addPendingTranslation: (paragraphIndex) => {
    const { bookId } = get();
    if (!bookId) return;
    set((state) => {
      const newPending = new Set(state.pendingTranslations);
      newPending.add(`${bookId}-${paragraphIndex}`);
      return { pendingTranslations: newPending };
    });
  },

  removePendingTranslation: (paragraphIndex) => {
    const { bookId } = get();
    if (!bookId) return;
    set((state) => {
      const newPending = new Set(state.pendingTranslations);
      newPending.delete(`${bookId}-${paragraphIndex}`);
      return { pendingTranslations: newPending };
    });
  },

  isPending: (paragraphIndex) => {
    const { bookId, pendingTranslations } = get();
    if (!bookId) return false;
    return pendingTranslations.has(`${bookId}-${paragraphIndex}`);
  },

  clearCache: () => set({
    translationCache: new Map(),
    pendingTranslations: new Set()
  })
}));
