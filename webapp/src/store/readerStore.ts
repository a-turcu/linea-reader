/**
 * Reader Store - manages the current reading session state
 */

import { create } from 'zustand';
import type { Paragraph } from '@/types/book';
import type { ParagraphTranslation } from '@/types/translation';

// LRU Cache configuration
const MAX_CACHE_SIZE = 500; // Maximum cached paragraph translations

/**
 * Simple LRU cache implementation using Map's insertion order
 */
class LRUCache<K, V> {
  private cache: Map<K, V>;
  private maxSize: number;

  constructor(maxSize: number) {
    this.cache = new Map();
    this.maxSize = maxSize;
  }

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    // If key exists, delete it first to update its position
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }

    // Evict oldest entries if at capacity
    while (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(key, value);
  }

  has(key: K): boolean {
    return this.cache.has(key);
  }

  delete(key: K): boolean {
    return this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }

  // For compatibility with Map iteration
  entries(): IterableIterator<[K, V]> {
    return this.cache.entries();
  }
}

// Global LRU cache instance
const translationLRUCache = new LRUCache<string, ParagraphTranslation>(MAX_CACHE_SIZE);

interface ReaderState {
  bookId: string | null;
  paragraphs: Paragraph[];
  currentParagraphIndex: number;
  wordOverlayVisible: boolean;
  translationHidden: boolean;
  viewMode: 'side-by-side' | 'interlinear' | 'overlay' | 'original-only';
  isLoading: boolean;

  // Pagination state
  currentPage: number;
  pageCount: number;

  // Translation cache (in-memory for fast access) - uses LRU eviction
  translationCache: Map<string, ParagraphTranslation>;
  pendingTranslations: Set<string>;

  // Actions
  setBookId: (id: string | null) => void;
  setParagraphs: (paragraphs: Paragraph[]) => void;
  setCurrentParagraph: (index: number) => void;
  toggleWordOverlay: () => void;
  setWordOverlayVisible: (visible: boolean) => void;
  toggleTranslationHidden: () => void;
  setTranslationHidden: (hidden: boolean) => void;
  setViewMode: (mode: ReaderState['viewMode']) => void;
  setLoading: (loading: boolean) => void;

  // Pagination actions
  setCurrentPage: (page: number) => void;
  setPageCount: (count: number) => void;
  nextPage: () => void;
  prevPage: () => void;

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
  translationHidden: true, // Default to hidden for self-testing
  viewMode: 'side-by-side',
  isLoading: false,
  currentPage: 0,
  pageCount: 0,
  translationCache: new Map(),
  pendingTranslations: new Set(),

  setBookId: (id) => set({ bookId: id }),

  setParagraphs: (paragraphs) => set({ paragraphs }),

  setCurrentParagraph: (index) => set({ currentParagraphIndex: index }),

  toggleWordOverlay: () => set((state) => ({
    wordOverlayVisible: !state.wordOverlayVisible
  })),

  setWordOverlayVisible: (visible) => set({ wordOverlayVisible: visible }),

  toggleTranslationHidden: () => set((state) => ({
    translationHidden: !state.translationHidden
  })),

  setTranslationHidden: (hidden) => set({ translationHidden: hidden }),

  setViewMode: (mode) => set({ viewMode: mode }),

  setLoading: (loading) => set({ isLoading: loading }),

  // Pagination actions
  setCurrentPage: (page) => set({ currentPage: page }),

  setPageCount: (count) => set({ pageCount: count }),

  nextPage: () => set((state) => ({
    currentPage: Math.min(state.currentPage + 1, state.pageCount - 1)
  })),

  prevPage: () => set((state) => ({
    currentPage: Math.max(state.currentPage - 1, 0)
  })),

  getTranslation: (paragraphIndex) => {
    const { bookId } = get();
    if (!bookId) return undefined;
    // Use global LRU cache for memory efficiency
    return translationLRUCache.get(`${bookId}-${paragraphIndex}`);
  },

  setTranslation: (paragraphIndex, data) => {
    const { bookId } = get();
    if (!bookId) return;
    // Use global LRU cache - automatically evicts oldest entries
    translationLRUCache.set(`${bookId}-${paragraphIndex}`, data);
    // Also update Zustand state to trigger re-renders
    set((state) => {
      const newCache = new Map(state.translationCache);
      newCache.set(`${bookId}-${paragraphIndex}`, data);
      // Limit state cache size too (simpler approach)
      if (newCache.size > MAX_CACHE_SIZE) {
        const firstKey = newCache.keys().next().value;
        if (firstKey) newCache.delete(firstKey);
      }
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

  clearCache: () => {
    translationLRUCache.clear();
    set({
      translationCache: new Map(),
      pendingTranslations: new Set()
    });
  }
}));
