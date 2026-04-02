/**
 * Vocabulary Store — tracks word knowledge for the Knowledge Layer.
 *
 * Manages:
 * - Per-word encounter counts with session timestamps
 * - Retention probability computation (Ebbinghaus-inspired decay)
 * - Hover tracking (750ms deliberate hover = negative signal)
 * - Per-page retention cache (O(1) opacity lookups)
 * - Lemma index for aggregating surface forms
 * - Session deduplication (don't double-count same page in same tab)
 * - Sync to/from IndexedDB
 */

import { create } from 'zustand';
import type { VocabEntry, VocabSighting, KnowledgeState } from '@/types/vocabulary';
import {
  estimateKnowledgeState,
  calculateCoverage,
  computeRetention,
  computeFamiliarity,
  getRetentionState,
  getKnowledgeState,
  aggregateTimestamps,
  computeSentenceCoverage,
  getFrequencyTier,
  loadFrequencyData,
  TIER_THRESHOLDS,
  PASSIVE_PATH_REQUIREMENTS,
  computeDisplayLevel,
} from '@/lib/vocabularyUtils';
import { storageService } from '@/lib/db';
import { syncVocabularyToServer, syncVocabularyFromServer } from '@/lib/db/actions';

const MAX_TIMESTAMPS = 10;

/** Key format for vocab lookups: "surfaceform_language" (lowercase) */
function vocabKey(surfaceForm: string, language: string): string {
  return `${surfaceForm.toLowerCase()}_${language}`;
}

/** Lemma index key: "lemma_language" */
function lemmaKey(lemma: string, language: string): string {
  return `${lemma.toLowerCase()}_${language}`;
}

interface VocabularyState {
  /** All vocabulary entries indexed by "surfaceform_language" */
  vocabMap: Map<string, VocabEntry>;

  /** Set of keys for words that are "known" — for fast coverage lookups */
  knownSet: Set<string>;

  /** Incremented on vocabMap/knownSet mutation to trigger re-renders */
  vocabVersion: number;

  /** Session dedup: Set of "bookId:pageIndex" strings already counted this session */
  sessionPages: Set<string>;

  /** UUID for this browser tab session */
  sessionId: string;

  /** Whether the store has been initialized from IndexedDB */
  initialized: boolean;

  /** Words looked up this session (for word summary badge) */
  lookedUpThisSession: Map<string, VocabEntry>;

  /** Pre-computed retention values for current page tokens: key → R */
  retentionCache: Map<string, number>;

  /** Pre-computed scaffolding decisions: key → true if word is "known" for scaffolding */
  scaffoldingCache: Map<string, boolean>;

  /** Tokens to skip in coverage computation (unranked names with no engagement) */
  scaffoldingSkipSet: Set<string>;

  /** Reverse index: lemmaKey → [vocabKey, ...] for fast lemma aggregation */
  lemmaIndex: Map<string, string[]>;

  /** Fraction of unique tokens on current page with R < 0.2 */
  pageUnknownRatio: number;

  /** Words hovered this session (dedup: one hover signal per word per session) */
  hoverDedupSet: Set<string>;

  // Actions
  initialize: () => Promise<void>;
  recordPageEncounters: (tokens: string[], language: string, bookId: string, pageIndex: number, alignedTranslations?: Map<string, string>) => void;
  recordLookup: (surfaceForm: string, language: string, lemma?: string, context?: string, bookId?: string, translation?: string) => void;
  adjustLevel: (surfaceForm: string, language: string, direction: 'up' | 'down') => void;
  setLevel: (surfaceForm: string, language: string, targetLevel: 1 | 2 | 3 | 4 | 5) => void;
  recordExpressionEncounter: (expressionText: string, language: string, bookId: string) => void;
  recordHover: (surfaceForm: string, language: string, context?: string, translation?: string) => void;
  recordCorrection: (surfaceForm: string, language: string) => void;
  getKnowledgeState: (surfaceForm: string, language: string) => KnowledgeState;
  getPageCoverage: (tokens: string[], language: string) => number;
  getNewWordsCount: () => number;
  getNewWordsList: () => VocabEntry[];
  persistToDB: () => Promise<void>;
  syncToServer: () => Promise<void>;
  syncFromServer: () => Promise<void>;
  resetSession: () => void;
  recomputeRetentionCache: (tokens: string[], language: string) => void;
  getSentenceCoverage: (tokens: string[], language: string) => number;
  applyLemmas: (lemmaMap: Record<string, string>, language: string) => void;
}

/** Debounce timer for persisting to IndexedDB */
let persistTimer: ReturnType<typeof setTimeout> | null = null;
const PERSIST_DEBOUNCE_MS = 5000;

/** Entries modified since last persist */
const dirtyEntries = new Set<string>();

/** Entries modified since last server sync */
const serverDirtyEntries = new Set<string>();

/** Timestamp of last successful server sync (ms) — null means full download needed */
let lastSyncedAt: number | null = null;

function schedulePersist(get: () => VocabularyState) {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    get().persistToDB();
  }, PERSIST_DEBOUNCE_MS);
}

/** Build lemma index from vocabMap */
function buildLemmaIndex(vocabMap: Map<string, VocabEntry>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const [key, entry] of vocabMap) {
    if (entry.lemma) {
      const lk = lemmaKey(entry.lemma, entry.language);
      const existing = index.get(lk);
      if (existing) {
        existing.push(key);
      } else {
        index.set(lk, [key]);
      }
    }
  }
  return index;
}

/** Add a vocab key to the lemma index (mutates in-place) */
function addToLemmaIndex(index: Map<string, string[]>, entry: VocabEntry, key: string): void {
  if (!entry.lemma) return;
  const lk = lemmaKey(entry.lemma, entry.language);
  const existing = index.get(lk);
  if (existing) {
    if (!existing.includes(key)) {
      existing.push(key);
    }
  } else {
    index.set(lk, [key]);
  }
}

/** Trim a timestamp array to MAX_TIMESTAMPS, keeping most recent */
function trimTimestamps(timestamps: number[]): number[] {
  if (timestamps.length <= MAX_TIMESTAMPS) return timestamps;
  return timestamps.sort((a, b) => b - a).slice(0, MAX_TIMESTAMPS);
}

const MAX_SIGHTINGS = 10;

function appendSighting(existing: VocabSighting[] | undefined, sighting: VocabSighting): VocabSighting[] {
  const prev = existing || [];
  // Dedupe by context: if same sentence exists, update it in place
  if (sighting.context) {
    const idx = prev.findIndex(s => s.context === sighting.context);
    if (idx !== -1) {
      const merged: VocabSighting = {
        ...prev[idx],
        timestamp: sighting.timestamp,
        // lookup > hover
        source: sighting.source === 'lookup' || prev[idx].source === 'lookup' ? 'lookup' : 'hover',
        ...(sighting.translation && { translation: sighting.translation }),
      };
      const updated = [merged, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
      return updated.length > MAX_SIGHTINGS ? updated.slice(0, MAX_SIGHTINGS) : updated;
    }
  }
  const arr = [sighting, ...prev];
  return arr.length > MAX_SIGHTINGS ? arr.slice(0, MAX_SIGHTINGS) : arr;
}

function mergeSightings(a: VocabSighting[] | undefined, b: VocabSighting[] | undefined): VocabSighting[] | undefined {
  if (!a && !b) return undefined;
  const merged = [...(a || []), ...(b || [])];
  // Deduplicate by timestamp, keep most recent
  const seen = new Set<number>();
  const unique = merged.filter(s => {
    if (seen.has(s.timestamp)) return false;
    seen.add(s.timestamp);
    return true;
  });
  unique.sort((x, y) => y.timestamp - x.timestamp);
  return unique.slice(0, MAX_SIGHTINGS);
}

/** Default new VocabEntry fields for entries missing them (migration) */
function ensureNewFields(entry: VocabEntry): VocabEntry {
  return {
    ...entry,
    encounterTimestamps: entry.encounterTimestamps ?? [],
    lookupTimestamps: entry.lookupTimestamps ?? [],
    hoverCount: entry.hoverCount ?? 0,
    hoverTimestamps: entry.hoverTimestamps ?? [],
    correctionCount: entry.correctionCount ?? 0,
    frequencyTier: entry.frequencyTier ?? null,
    manualAdjustment: entry.manualAdjustment ?? 0,
  };
}

export const useVocabularyStore = create<VocabularyState>()((set, get) => ({
  vocabMap: new Map(),
  knownSet: new Set(),
  vocabVersion: 0,
  sessionPages: new Set(),
  sessionId: typeof crypto !== 'undefined' ? crypto.randomUUID() : Math.random().toString(36),
  initialized: false,
  lookedUpThisSession: new Map(),
  retentionCache: new Map(),
  scaffoldingCache: new Map(),
  scaffoldingSkipSet: new Set(),
  lemmaIndex: new Map(),
  pageUnknownRatio: 0,
  hoverDedupSet: new Set(),

  initialize: async () => {
    if (get().initialized) return;

    const entries = await storageService.getAllVocab();
    const vocabMap = new Map<string, VocabEntry>();
    const knownSet = new Set<string>();
    const languagesSeen = new Set<string>();

    for (const raw of entries) {
      const entry = ensureNewFields(raw);
      const key = vocabKey(entry.surfaceForm, entry.language);
      vocabMap.set(key, entry);
      languagesSeen.add(entry.language);
    }

    const lemmaIndex = buildLemmaIndex(vocabMap);

    // Load frequency data for all languages present in the vocab
    await Promise.all(Array.from(languagesSeen).map(lang => loadFrequencyData(lang)));

    // Backfill frequencyTier and build knownSet
    const now = Date.now();
    for (const [key, entry] of vocabMap) {
      if (entry.frequencyTier == null) {
        entry.frequencyTier = getFrequencyTier(entry.surfaceForm, entry.language);
      }
      if (getKnowledgeState(entry, now) === 'known') {
        knownSet.add(key);
      }
    }

    set({ vocabMap, knownSet, lemmaIndex, initialized: true });
  },

  recordPageEncounters: (tokens, language, bookId, pageIndex, alignedTranslations) => {
    const state = get();
    const pageKey = `${bookId}:${pageIndex}`;

    // Session dedup: skip if already counted this page in this session
    if (state.sessionPages.has(pageKey)) return;

    const now = Date.now();
    const { vocabMap, knownSet } = state;
    const sessionPages = new Set(state.sessionPages);
    sessionPages.add(pageKey);

    // Deduplicate tokens on the page (count each unique surface form once per page)
    const uniqueTokens = new Set(tokens.map(t => t.toLowerCase()));

    for (const token of uniqueTokens) {
      const key = vocabKey(token, language);
      const existing = vocabMap.get(key);

      if (existing) {
        // Only append a new encounter timestamp if the most recent one is from a different session
        const lastTimestamp = existing.encounterTimestamps[0];
        const isNewSession = !lastTimestamp || state.sessionId !== (existing as VocabEntry & { _lastSessionId?: string })._lastSessionId;

        const newTimestamps = isNewSession
          ? trimTimestamps([now, ...existing.encounterTimestamps])
          : existing.encounterTimestamps;

        const alignedWord = alignedTranslations?.get(token);
        const updated: VocabEntry & { _lastSessionId?: string } = {
          ...existing,
          encounterCount: existing.encounterCount + 1,
          encounterTimestamps: newTimestamps,
          lastSeen: now,
          bookIds: existing.bookIds.includes(bookId)
            ? existing.bookIds
            : [...existing.bookIds, bookId],
          _lastSessionId: state.sessionId,
          // Store aligned translation if available and no LLM definition yet
          ...(alignedWord && !existing.lastTranslation && { lastTranslation: alignedWord.toLowerCase() }),
        };
        // Backfill frequencyTier if missing
        if (updated.frequencyTier == null) {
          updated.frequencyTier = getFrequencyTier(token, language);
        }
        vocabMap.set(key, updated);

        // Update known set
        const R = computeRetention(updated, now);
        if (getRetentionState(R) === 'known') {
          knownSet.add(key);
        }
      } else {
        // First encounter of this word
        const entry: VocabEntry & { _lastSessionId?: string } = {
          surfaceForm: token,
          language,
          type: 'word',
          encounterCount: 1,
          encounterTimestamps: [now],
          lookupCount: 0,
          lookupTimestamps: [],
          hoverCount: 0,
          hoverTimestamps: [],
          correctionCount: 0,
          manualAdjustment: 0,
          frequencyTier: getFrequencyTier(token, language),
          bookIds: [bookId],
          firstSeen: now,
          lastSeen: now,
          _lastSessionId: state.sessionId,
          ...(alignedTranslations?.get(token) && { lastTranslation: alignedTranslations.get(token)!.toLowerCase() }),
        };
        vocabMap.set(key, entry);
      }

      dirtyEntries.add(key);
      serverDirtyEntries.add(key);
    }

    set({ sessionPages, vocabVersion: state.vocabVersion + 1 });

    // Recompute retention cache for this page's tokens
    get().recomputeRetentionCache(tokens, language);

    schedulePersist(get);
  },

  recordLookup: (surfaceForm, language, lemma, context, bookId, translation) => {
    const now = Date.now();
    const key = vocabKey(surfaceForm, language);
    const state = get();
    const { vocabMap, knownSet } = state;
    const existing = vocabMap.get(key);

    const sighting: VocabSighting = {
      timestamp: now,
      source: 'lookup',
      ...(translation && { translation: translation.toLowerCase() }),
      ...(context && { context }),
    };

    if (existing) {
      const updated: VocabEntry = {
        ...existing,
        lookupCount: existing.lookupCount + 1,
        lookupTimestamps: trimTimestamps([now, ...existing.lookupTimestamps]),
        lastLookup: now,
        lastSeen: now,
        sightings: appendSighting(existing.sightings, sighting),
        ...(lemma && { lemma }),
        ...(context && { lastContext: context }),
        ...(translation && { lastTranslation: translation.toLowerCase() }),
        ...(bookId && !existing.bookIds.includes(bookId) && {
          bookIds: [...existing.bookIds, bookId],
        }),
      };
      vocabMap.set(key, updated);

      // Lookups can demote from known → learning
      const R = computeRetention(updated, now);
      if (getRetentionState(R) !== 'known') {
        knownSet.delete(key);
      }
    } else {
      const entry: VocabEntry = {
        surfaceForm: surfaceForm.toLowerCase(),
        language,
        type: 'word',
        encounterCount: 0,
        encounterTimestamps: [],
        lookupCount: 1,
        lookupTimestamps: [now],
        hoverCount: 0,
        hoverTimestamps: [],
        correctionCount: 0,
        manualAdjustment: 0,
        frequencyTier: getFrequencyTier(surfaceForm, language),
        bookIds: bookId ? [bookId] : [],
        firstSeen: now,
        lastSeen: now,
        lastLookup: now,
        sightings: [sighting],
        ...(lemma && { lemma }),
        ...(context && { lastContext: context }),
        ...(translation && { lastTranslation: translation.toLowerCase() }),
      };
      vocabMap.set(key, entry);
    }

    dirtyEntries.add(key);
    serverDirtyEntries.add(key);

    // Update lemma index if lemma is provided
    const updatedEntry = vocabMap.get(key)!;
    if (lemma) {
      addToLemmaIndex(state.lemmaIndex, updatedEntry, key);
    }

    // Track looked-up words for the session summary
    const lookedUpThisSession = new Map(state.lookedUpThisSession);
    lookedUpThisSession.set(key, updatedEntry);

    // Invalidate retention cache and scaffolding cache for this key
    const retentionCache = new Map(state.retentionCache);
    const R = computeRetention(updatedEntry, now);
    retentionCache.set(key, R);

    const scaffoldingCache = new Map(state.scaffoldingCache);
    const fam = computeFamiliarity(updatedEntry);
    const threshold = TIER_THRESHOLDS[updatedEntry.frequencyTier ?? 4];
    scaffoldingCache.set(key, fam >= threshold && R >= 0.7);

    set({ lookedUpThisSession, retentionCache, scaffoldingCache, vocabVersion: state.vocabVersion + 1 });
    // Persist lookups immediately (not debounced) — they're infrequent and must survive refresh
    get().persistToDB();
  },

  recordExpressionEncounter: (expressionText, language, bookId) => {
    const now = Date.now();
    const key = vocabKey(expressionText, language);
    const state = get();
    const { vocabMap, knownSet } = state;
    const existing = vocabMap.get(key);

    if (existing) {
      const updated: VocabEntry = {
        ...existing,
        encounterCount: existing.encounterCount + 1,
        encounterTimestamps: trimTimestamps([now, ...existing.encounterTimestamps]),
        lastSeen: now,
        bookIds: existing.bookIds.includes(bookId)
          ? existing.bookIds
          : [...existing.bookIds, bookId],
      };
      vocabMap.set(key, updated);

      if (getRetentionState(computeRetention(updated, now)) === 'known') {
        knownSet.add(key);
      }
    } else {
      const entry: VocabEntry = {
        surfaceForm: expressionText.toLowerCase(),
        language,
        type: 'expression',
        encounterCount: 1,
        encounterTimestamps: [now],
        lookupCount: 0,
        lookupTimestamps: [],
        hoverCount: 0,
        hoverTimestamps: [],
        correctionCount: 0,
        manualAdjustment: 0,
        frequencyTier: null,
        bookIds: [bookId],
        firstSeen: now,
        lastSeen: now,
      };
      vocabMap.set(key, entry);
    }

    dirtyEntries.add(key);
    serverDirtyEntries.add(key);
    set({ vocabVersion: state.vocabVersion + 1 });
    schedulePersist(get);
  },

  recordHover: (surfaceForm, language, context, translation) => {
    const key = vocabKey(surfaceForm, language);
    const state = get();

    // Session dedup: one hover signal per word per session
    if (state.hoverDedupSet.has(key)) return;

    const now = Date.now();
    const { vocabMap } = state;
    const existing = vocabMap.get(key);

    if (existing) {
      const hoverSighting: VocabSighting = {
        timestamp: now,
        source: 'hover',
        ...(context && { context }),
        ...(translation && { translation }),
      };
      const updated: VocabEntry = {
        ...existing,
        hoverCount: existing.hoverCount + 1,
        hoverTimestamps: trimTimestamps([now, ...existing.hoverTimestamps]),
        sightings: appendSighting(existing.sightings, hoverSighting),
        // Store aligned translation if we don't already have a better one from a lookup
        ...(!existing.lastTranslation && translation && { lastTranslation: translation.toLowerCase() }),
      };
      vocabMap.set(key, updated);
      dirtyEntries.add(key);
      serverDirtyEntries.add(key);

      // Invalidate retention cache
      const retentionCache = new Map(state.retentionCache);
      const R = computeRetention(updated, now);
      retentionCache.set(key, R);

      // Update scaffolding cache
      const scaffoldingCache = new Map(state.scaffoldingCache);
      const fam = computeFamiliarity(updated);
      const threshold = TIER_THRESHOLDS[updated.frequencyTier ?? 4];
      scaffoldingCache.set(key, fam >= threshold && R >= 0.7);

      const hoverDedupSet = new Set(state.hoverDedupSet);
      hoverDedupSet.add(key);

      // Track hovered words in session summary
      const lookedUpThisSession = new Map(state.lookedUpThisSession);
      lookedUpThisSession.set(key, updated);

      set({ lookedUpThisSession, retentionCache, scaffoldingCache, hoverDedupSet, vocabVersion: state.vocabVersion + 1 });
      schedulePersist(get);
    }
  },

  recordCorrection: (surfaceForm, language) => {
    const key = vocabKey(surfaceForm, language);
    const state = get();
    const existing = state.vocabMap.get(key);
    if (!existing) return;

    const updated: VocabEntry = {
      ...existing,
      correctionCount: (existing.correctionCount ?? 0) + 1,
    };
    state.vocabMap.set(key, updated);
    dirtyEntries.add(key);
    serverDirtyEntries.add(key);

    const scaffoldingCache = new Map(state.scaffoldingCache);
    const now = Date.now();
    const fam = computeFamiliarity(updated);
    const R = computeRetention(updated, now);
    const threshold = TIER_THRESHOLDS[updated.frequencyTier ?? 4];
    scaffoldingCache.set(key, fam >= threshold && R >= 0.7);

    set({ scaffoldingCache, vocabVersion: state.vocabVersion + 1 });
    schedulePersist(get);
  },

  adjustLevel: (surfaceForm, language, direction) => {
    const key = vocabKey(surfaceForm, language);
    const state = get();
    const existing = state.vocabMap.get(key);
    if (!existing) return;

    const now = Date.now();
    const currentLevel = computeDisplayLevel(existing, now);

    // Don't go beyond boundaries
    if (direction === 'up' && currentLevel >= 5) return;
    if (direction === 'down' && currentLevel <= 1) return;

    // Adaptive step: find the minimum adjustment that moves exactly one level.
    // Try increments of 5 up to 100 until the level changes.
    const sign = direction === 'up' ? 1 : -1;
    const currentAdj = existing.manualAdjustment ?? 0;
    let delta = 5;
    while (delta <= 100) {
      const trial: VocabEntry = { ...existing, manualAdjustment: currentAdj + sign * delta };
      const trialLevel = computeDisplayLevel(trial, now);
      if (trialLevel !== currentLevel) break;
      delta += 5;
    }

    const updated: VocabEntry = {
      ...existing,
      manualAdjustment: currentAdj + sign * delta,
    };
    state.vocabMap.set(key, updated);
    dirtyEntries.add(key);
    serverDirtyEntries.add(key);

    set({ vocabVersion: state.vocabVersion + 1 });
    schedulePersist(get);
  },

  setLevel: (surfaceForm, language, targetLevel) => {
    const key = vocabKey(surfaceForm, language);
    const state = get();
    const existing = state.vocabMap.get(key);
    if (!existing) return;

    const now = Date.now();
    const currentLevel = computeDisplayLevel(existing, now);
    if (targetLevel === currentLevel) return;

    // Find the adjustment delta that reaches the target level.
    // Try steps of 5 in the right direction until we hit it.
    const direction = targetLevel > currentLevel ? 1 : -1;
    const currentAdj = existing.manualAdjustment ?? 0;
    let delta = 5;
    while (delta <= 200) {
      const trial: VocabEntry = { ...existing, manualAdjustment: currentAdj + direction * delta };
      const trialLevel = computeDisplayLevel(trial, now);
      if (trialLevel === targetLevel) break;
      // If we overshot past the target, back up
      if (direction > 0 && trialLevel > targetLevel) break;
      if (direction < 0 && trialLevel < targetLevel) break;
      delta += 5;
    }

    const updated: VocabEntry = {
      ...existing,
      manualAdjustment: currentAdj + direction * delta,
    };
    state.vocabMap.set(key, updated);
    dirtyEntries.add(key);
    serverDirtyEntries.add(key);

    set({ vocabVersion: state.vocabVersion + 1 });
    schedulePersist(get);
  },

  recomputeRetentionCache: (tokens, language) => {
    const state = get();
    const now = Date.now();
    const retentionCache = new Map<string, number>();
    const scaffoldingCache = new Map<string, boolean>();
    const scaffoldingSkipSet = new Set<string>();
    const uniqueTokens = new Set(tokens.map(t => t.toLowerCase()));
    let unknownCount = 0;

    for (const token of uniqueTokens) {
      const key = vocabKey(token, language);
      const entry = state.vocabMap.get(key);
      if (!entry) {
        unknownCount++;
        continue;
      }

      // Aggregate timestamps from lemma siblings if available
      let entryForRetention = entry;
      if (entry.lemma) {
        const lk = lemmaKey(entry.lemma, entry.language);
        const siblingKeys = state.lemmaIndex.get(lk) ?? [];
        const siblings = siblingKeys
          .filter(k => k !== key)
          .map(k => state.vocabMap.get(k))
          .filter((e): e is VocabEntry => !!e);

        if (siblings.length > 0) {
          const aggregated = aggregateTimestamps(entry, siblings);
          entryForRetention = {
            ...entry,
            encounterTimestamps: aggregated,
            encounterCount: Math.max(entry.encounterCount, aggregated.length),
          };
        }
      }

      const R = computeRetention(entryForRetention, now);
      retentionCache.set(key, R);

      // Compute scaffolding decision
      const fam = computeFamiliarity(entry);
      const tier = entry.frequencyTier;
      const threshold = TIER_THRESHOLDS[tier ?? 4];

      // Check passive path qualification
      let passiveQualified = false;
      if (entry.lookupCount === 0 && entry.hoverCount === 0 && tier !== null) {
        const req = PASSIVE_PATH_REQUIREMENTS[tier];
        if (entry.encounterCount >= req.encounters && entry.encounterTimestamps.length >= req.sessions) {
          passiveQualified = true;
        }
      }

      const meetsThreshold = fam >= threshold || passiveQualified;
      scaffoldingCache.set(key, meetsThreshold && R >= 0.7);

      // Skip set: unranked names with no engagement but enough encounters
      if (!tier && entry.lookupCount === 0 && entry.hoverCount === 0 && entry.encounterCount >= 3) {
        scaffoldingSkipSet.add(key);
      }

      if (R < 0.2) unknownCount++;
    }

    const pageUnknownRatio = uniqueTokens.size > 0 ? unknownCount / uniqueTokens.size : 0;
    set({ retentionCache, scaffoldingCache, scaffoldingSkipSet, pageUnknownRatio });
  },

  getSentenceCoverage: (tokens, language) => {
    const state = get();
    return computeSentenceCoverage(tokens, language, state.scaffoldingCache, state.scaffoldingSkipSet);
  },

  getKnowledgeState: (surfaceForm, language) => {
    const key = vocabKey(surfaceForm, language);
    const entry = get().vocabMap.get(key);
    if (!entry) return 'unknown';
    return estimateKnowledgeState(entry);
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

    const state = get();
    const entries: VocabEntry[] = [];
    for (const key of serverDirtyEntries) {
      const entry = state.vocabMap.get(key);
      if (entry) entries.push(entry);
    }
    if (entries.length === 0) return;

    try {
      const { serverTimestamp } = await syncVocabularyToServer(entries);
      serverDirtyEntries.clear();
      lastSyncedAt = serverTimestamp;
    } catch (err) {
      console.error('[Vocabulary] Server sync push failed:', err);
    }
  },

  syncFromServer: async () => {
    try {
      const serverEntries = await syncVocabularyFromServer(lastSyncedAt ?? undefined);
      if (serverEntries.length === 0) {
        // Even with no new entries, mark that we've synced
        if (!lastSyncedAt) lastSyncedAt = Date.now();
        return;
      }

      const { vocabMap, knownSet } = get();
      const now = Date.now();

      for (const serverEntry of serverEntries) {
        const raw = ensureNewFields(serverEntry);
        const key = vocabKey(raw.surfaceForm, raw.language);
        const local = vocabMap.get(key);

        if (local) {
          // Merge: take max counts, union bookIds/timestamps, min firstSeen, max lastSeen
          const mergedEncounterTs = trimTimestamps(
            [...new Set([...local.encounterTimestamps, ...raw.encounterTimestamps])].sort((a, b) => b - a)
          );
          const mergedLookupTs = trimTimestamps(
            [...new Set([...local.lookupTimestamps, ...raw.lookupTimestamps])].sort((a, b) => b - a)
          );
          const mergedHoverTs = trimTimestamps(
            [...new Set([...local.hoverTimestamps, ...raw.hoverTimestamps])].sort((a, b) => b - a)
          );

          const merged: VocabEntry = {
            ...local,
            encounterCount: Math.max(local.encounterCount, raw.encounterCount),
            encounterTimestamps: mergedEncounterTs,
            lookupCount: Math.max(local.lookupCount, raw.lookupCount),
            lookupTimestamps: mergedLookupTs,
            hoverCount: Math.max(local.hoverCount, raw.hoverCount),
            hoverTimestamps: mergedHoverTs,
            bookIds: Array.from(new Set([...local.bookIds, ...raw.bookIds])),
            firstSeen: Math.min(local.firstSeen, raw.firstSeen),
            lastSeen: Math.max(local.lastSeen, raw.lastSeen),
            lastLookup: Math.max(local.lastLookup ?? 0, raw.lastLookup ?? 0) || undefined,
            lemma: local.lemma || raw.lemma,
            lastContext: local.lastContext || raw.lastContext,
            correctionCount: Math.max(local.correctionCount ?? 0, raw.correctionCount ?? 0),
            frequencyTier: local.frequencyTier ?? raw.frequencyTier ?? null,
            manualAdjustment: local.manualAdjustment ?? raw.manualAdjustment ?? 0,
            lastTranslation: (local.lastTranslation || raw.lastTranslation)?.toLowerCase(),
            sightings: mergeSightings(local.sightings, raw.sightings),
          };
          vocabMap.set(key, merged);

          if (getRetentionState(computeRetention(merged, now)) === 'known') {
            knownSet.add(key);
          } else {
            knownSet.delete(key);
          }
        } else {
          // New from server
          vocabMap.set(key, raw);

          if (getRetentionState(computeRetention(raw, now)) === 'known') {
            knownSet.add(key);
          }
        }
      }

      const lemmaIndex = buildLemmaIndex(vocabMap);
      set({ lemmaIndex, vocabVersion: get().vocabVersion + 1 });

      // Only persist entries that came from the server (not the entire vocabMap)
      const entriesToPersist: VocabEntry[] = [];
      for (const serverEntry of serverEntries) {
        const key = vocabKey(serverEntry.surfaceForm, serverEntry.language);
        const merged = vocabMap.get(key);
        if (merged) entriesToPersist.push(merged);
      }
      await storageService.putVocabEntries(entriesToPersist);

      lastSyncedAt = Date.now();
    } catch (err) {
      console.error('[Vocabulary] Server sync pull failed:', err);
    }
  },

  resetSession: () => {
    set({
      sessionPages: new Set(),
      lookedUpThisSession: new Map(),
      hoverDedupSet: new Set(),
      sessionId: typeof crypto !== 'undefined' ? crypto.randomUUID() : Math.random().toString(36),
    });
  },

  applyLemmas: (lemmaMap, language) => {
    const state = get();
    const { vocabMap } = state;
    let updated = false;

    for (const [word, lemma] of Object.entries(lemmaMap)) {
      const key = vocabKey(word, language);
      const entry = vocabMap.get(key);
      if (!entry) continue; // Skip entries not in vocab

      if (lemma === word) {
        // Canonical form: add to lemma index without setting lemma field
        const lk = lemmaKey(lemma, language);
        const existing = state.lemmaIndex.get(lk);
        if (existing) {
          if (!existing.includes(key)) {
            existing.push(key);
            updated = true;
          }
        } else {
          state.lemmaIndex.set(lk, [key]);
          updated = true;
        }
        continue;
      }

      if (entry.lemma) continue; // Skip entries that already have a lemma

      const updatedEntry: VocabEntry = { ...entry, lemma };
      vocabMap.set(key, updatedEntry);
      addToLemmaIndex(state.lemmaIndex, updatedEntry, key);
      dirtyEntries.add(key);
      serverDirtyEntries.add(key);
      updated = true;
    }

    if (updated) {
      set({ vocabVersion: state.vocabVersion + 1 });
      schedulePersist(get);
    }
  },
}));
