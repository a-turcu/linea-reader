/**
 * Vocabulary Store — tracks word knowledge for the Knowledge Layer.
 *
 * Manages:
 * - Per-word encounter counts (passive page views + active lookups)
 * - Knowledge state estimation (unknown → learning → known)
 * - Per-page coverage calculation
 * - Session deduplication (don't double-count same page in same tab)
 * - Sync to/from IndexedDB
 */

import { create } from 'zustand';
import type { VocabEntry, KnowledgeState } from '@/types/vocabulary';
import { estimateKnowledgeState, getOpacity, calculateCoverage } from '@/lib/vocabularyUtils';
import { storageService } from '@/lib/db';
import { syncVocabularyToServer, syncVocabularyFromServer } from '@/lib/db/actions';

/** Key format for vocab lookups: "surfaceform_language" (lowercase) */
function vocabKey(surfaceForm: string, language: string): string {
  return `${surfaceForm.toLowerCase()}_${language}`;
}

interface VocabularyState {
  /** All vocabulary entries indexed by "surfaceform_language" */
  vocabMap: Map<string, VocabEntry>;

  /** Set of keys for words that are "known" — for fast coverage lookups */
  knownSet: Set<string>;

  /** Session dedup: Set of "bookId:pageIndex" strings already counted this session */
  sessionPages: Set<string>;

  /** UUID for this browser tab session */
  sessionId: string;

  /** Whether the store has been initialized from IndexedDB */
  initialized: boolean;

  /** Words looked up this session (for word summary badge) */
  lookedUpThisSession: Map<string, VocabEntry>;

  // Actions
  initialize: () => Promise<void>;
  recordPageEncounters: (tokens: string[], language: string, bookId: string, pageIndex: number) => void;
  recordLookup: (surfaceForm: string, language: string, lemma?: string, context?: string, bookId?: string) => void;
  recordExpressionEncounter: (expressionText: string, language: string, bookId: string) => void;
  getKnowledgeState: (surfaceForm: string, language: string) => KnowledgeState;
  getWordOpacity: (surfaceForm: string, language: string) => number;
  getPageCoverage: (tokens: string[], language: string) => number;
  getNewWordsCount: () => number;
  getNewWordsList: () => VocabEntry[];
  persistToDB: () => Promise<void>;
  syncToServer: () => Promise<void>;
  syncFromServer: () => Promise<void>;
  resetSession: () => void;
}

/** Debounce timer for persisting to IndexedDB */
let persistTimer: ReturnType<typeof setTimeout> | null = null;
const PERSIST_DEBOUNCE_MS = 5000;

/** Entries modified since last persist */
const dirtyEntries = new Set<string>();

function schedulePersist(get: () => VocabularyState) {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    get().persistToDB();
  }, PERSIST_DEBOUNCE_MS);
}

export const useVocabularyStore = create<VocabularyState>()((set, get) => ({
  vocabMap: new Map(),
  knownSet: new Set(),
  sessionPages: new Set(),
  sessionId: typeof crypto !== 'undefined' ? crypto.randomUUID() : Math.random().toString(36),
  initialized: false,
  lookedUpThisSession: new Map(),

  initialize: async () => {
    if (get().initialized) return;

    const entries = await storageService.getAllVocab();
    const vocabMap = new Map<string, VocabEntry>();
    const knownSet = new Set<string>();

    for (const entry of entries) {
      const key = vocabKey(entry.surfaceForm, entry.language);
      vocabMap.set(key, entry);
      if (estimateKnowledgeState(entry) === 'known') {
        knownSet.add(key);
      }
    }

    set({ vocabMap, knownSet, initialized: true });
  },

  recordPageEncounters: (tokens, language, bookId, pageIndex) => {
    const state = get();
    const pageKey = `${bookId}:${pageIndex}`;

    // Session dedup: skip if already counted this page in this session
    if (state.sessionPages.has(pageKey)) return;

    const now = Date.now();
    const vocabMap = new Map(state.vocabMap);
    const knownSet = new Set(state.knownSet);
    const sessionPages = new Set(state.sessionPages);
    sessionPages.add(pageKey);

    // Deduplicate tokens on the page (count each unique surface form once per page)
    const uniqueTokens = new Set(tokens.map(t => t.toLowerCase()));

    for (const token of uniqueTokens) {
      const key = vocabKey(token, language);
      const existing = vocabMap.get(key);

      if (existing) {
        const updated: VocabEntry = {
          ...existing,
          encounterCount: existing.encounterCount + 1,
          lastSeen: now,
          bookIds: existing.bookIds.includes(bookId)
            ? existing.bookIds
            : [...existing.bookIds, bookId],
        };
        vocabMap.set(key, updated);

        // Update known set
        const newState = estimateKnowledgeState(updated);
        if (newState === 'known') {
          knownSet.add(key);
        }
      } else {
        // First encounter of this word
        const entry: VocabEntry = {
          surfaceForm: token,
          language,
          type: 'word',
          encounterCount: 1,
          lookupCount: 0,
          bookIds: [bookId],
          firstSeen: now,
          lastSeen: now,
        };
        vocabMap.set(key, entry);
      }

      dirtyEntries.add(key);
    }

    set({ vocabMap, knownSet, sessionPages });
    schedulePersist(get);
  },

  recordLookup: (surfaceForm, language, lemma, context, bookId) => {
    const now = Date.now();
    const key = vocabKey(surfaceForm, language);
    const state = get();
    const vocabMap = new Map(state.vocabMap);
    const knownSet = new Set(state.knownSet);
    const existing = vocabMap.get(key);

    if (existing) {
      const updated: VocabEntry = {
        ...existing,
        lookupCount: existing.lookupCount + 1,
        lastLookup: now,
        lastSeen: now,
        ...(lemma && { lemma }),
        ...(context && { lastContext: context }),
        ...(bookId && !existing.bookIds.includes(bookId) && {
          bookIds: [...existing.bookIds, bookId],
        }),
      };
      vocabMap.set(key, updated);

      // Lookups can demote from known → learning
      const newState = estimateKnowledgeState(updated);
      if (newState !== 'known') {
        knownSet.delete(key);
      }
    } else {
      const entry: VocabEntry = {
        surfaceForm: surfaceForm.toLowerCase(),
        language,
        type: 'word',
        encounterCount: 0,
        lookupCount: 1,
        bookIds: bookId ? [bookId] : [],
        firstSeen: now,
        lastSeen: now,
        lastLookup: now,
        ...(lemma && { lemma }),
        ...(context && { lastContext: context }),
      };
      vocabMap.set(key, entry);
    }

    dirtyEntries.add(key);
    // Track looked-up words for the session summary
    const lookedUpThisSession = new Map(state.lookedUpThisSession);
    const updatedEntry = vocabMap.get(key)!;
    lookedUpThisSession.set(key, updatedEntry);
    set({ vocabMap, knownSet, lookedUpThisSession });
    // Persist lookups immediately (not debounced) — they're infrequent and must survive refresh
    get().persistToDB();
  },

  recordExpressionEncounter: (expressionText, language, bookId) => {
    const now = Date.now();
    const key = vocabKey(expressionText, language);
    const state = get();
    const vocabMap = new Map(state.vocabMap);
    const knownSet = new Set(state.knownSet);
    const existing = vocabMap.get(key);

    if (existing) {
      const updated: VocabEntry = {
        ...existing,
        encounterCount: existing.encounterCount + 1,
        lastSeen: now,
        bookIds: existing.bookIds.includes(bookId)
          ? existing.bookIds
          : [...existing.bookIds, bookId],
      };
      vocabMap.set(key, updated);

      if (estimateKnowledgeState(updated) === 'known') {
        knownSet.add(key);
      }
    } else {
      const entry: VocabEntry = {
        surfaceForm: expressionText.toLowerCase(),
        language,
        type: 'expression',
        encounterCount: 1,
        lookupCount: 0,
        bookIds: [bookId],
        firstSeen: now,
        lastSeen: now,
      };
      vocabMap.set(key, entry);
    }

    dirtyEntries.add(key);
    set({ vocabMap, knownSet });
    schedulePersist(get);
  },

  getKnowledgeState: (surfaceForm, language) => {
    const key = vocabKey(surfaceForm, language);
    const entry = get().vocabMap.get(key);
    if (!entry) return 'unknown';
    return estimateKnowledgeState(entry);
  },

  getWordOpacity: (surfaceForm, language) => {
    return getOpacity(get().getKnowledgeState(surfaceForm, language));
  },

  getPageCoverage: (tokens, language) => {
    return calculateCoverage(tokens, get().knownSet, language);
  },

  getNewWordsCount: () => {
    return get().lookedUpThisSession.size;
  },

  getNewWordsList: () => {
    return Array.from(get().lookedUpThisSession.values())
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 10);
  },

  persistToDB: async () => {
    const state = get();
    const entries: VocabEntry[] = [];

    for (const key of dirtyEntries) {
      const entry = state.vocabMap.get(key);
      if (entry) entries.push(entry);
    }

    if (entries.length > 0) {
      await storageService.putVocabEntries(entries);
      dirtyEntries.clear();
    }
  },

  syncToServer: async () => {
    // Persist any pending changes to IndexedDB first
    await get().persistToDB();

    const entries = Array.from(get().vocabMap.values());
    if (entries.length === 0) return;

    try {
      await syncVocabularyToServer(entries);
    } catch (err) {
      console.error('[Vocabulary] Server sync push failed:', err);
    }
  },

  syncFromServer: async () => {
    try {
      const serverEntries = await syncVocabularyFromServer();
      if (serverEntries.length === 0) return;

      const vocabMap = new Map(get().vocabMap);
      const knownSet = new Set(get().knownSet);

      for (const serverEntry of serverEntries) {
        const key = vocabKey(serverEntry.surfaceForm, serverEntry.language);
        const local = vocabMap.get(key);

        if (local) {
          // Merge: take max counts, union bookIds, min firstSeen, max lastSeen
          const merged: VocabEntry = {
            ...local,
            encounterCount: Math.max(local.encounterCount, serverEntry.encounterCount),
            lookupCount: Math.max(local.lookupCount, serverEntry.lookupCount),
            bookIds: Array.from(new Set([...local.bookIds, ...serverEntry.bookIds])),
            firstSeen: Math.min(local.firstSeen, serverEntry.firstSeen),
            lastSeen: Math.max(local.lastSeen, serverEntry.lastSeen),
            lastLookup: Math.max(local.lastLookup ?? 0, serverEntry.lastLookup ?? 0) || undefined,
            lemma: local.lemma || serverEntry.lemma,
            lastContext: local.lastContext || serverEntry.lastContext,
          };
          vocabMap.set(key, merged);

          if (estimateKnowledgeState(merged) === 'known') {
            knownSet.add(key);
          } else {
            knownSet.delete(key);
          }
        } else {
          // New from server
          const entry: VocabEntry = {
            surfaceForm: serverEntry.surfaceForm,
            language: serverEntry.language,
            lemma: serverEntry.lemma,
            type: serverEntry.type,
            encounterCount: serverEntry.encounterCount,
            lookupCount: serverEntry.lookupCount,
            bookIds: serverEntry.bookIds,
            firstSeen: serverEntry.firstSeen,
            lastSeen: serverEntry.lastSeen,
            lastLookup: serverEntry.lastLookup,
            lastContext: serverEntry.lastContext,
          };
          vocabMap.set(key, entry);

          if (estimateKnowledgeState(entry) === 'known') {
            knownSet.add(key);
          }
        }
      }

      set({ vocabMap, knownSet });

      // Persist merged data to IndexedDB
      await storageService.putVocabEntries(Array.from(vocabMap.values()));
    } catch (err) {
      console.error('[Vocabulary] Server sync pull failed:', err);
    }
  },

  resetSession: () => {
    set({
      sessionPages: new Set(),
      lookedUpThisSession: new Map(),
      sessionId: typeof crypto !== 'undefined' ? crypto.randomUUID() : Math.random().toString(36),
    });
  },
}));
