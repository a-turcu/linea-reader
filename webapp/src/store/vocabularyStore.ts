import { create } from 'zustand';
import type { VocabEntry } from '@/types/vocabulary';
import { storageService } from '@/lib/db';
import { truncateContext } from '@/lib/vocabularyUtils';
// import { syncVocabularyToServer, syncVocabularyFromServer } from '@/lib/db/actions';

function vocabKey(lemma: string, language: string, translation: string): string {
  return `${lemma.toLowerCase()}_${language}_${translation.toLowerCase()}`;
}

// let lastSyncedAt: number | null = null;
// let syncTimer: ReturnType<typeof setTimeout> | null = null;
// let pageHideHandler: (() => void) | null = null;
// const dirtyKeys = new Set<string>();
// const SYNC_DEBOUNCE_MS = 2000;

interface VocabularyState {
  vocabMap: Map<string, VocabEntry>;
  initialized: boolean;
  // lookedUpThisSession: Map<string, VocabEntry>;

  initialize: () => Promise<void>;
  recordLookup: (surfaceForm: string, language: string, lemma: string, context?: string, translation?: string) => void;
  persistToDB: () => Promise<void>;
  getVocabByLemma: (lemma: string, language: string) => VocabEntry[];
  // syncToServer: () => Promise<void>;
  // syncFromServer: () => Promise<void>;
  // applyLemmas: (lemmaMap: Record<string, string>, language: string) => void;
}

export const useVocabularyStore = create<VocabularyState>()((set, get) => ({
  vocabMap: new Map(),
  initialized: false,
  // lookedUpThisSession: new Map(),

  initialize: async () => {
    if (get().initialized) return;

    const entries = await storageService.getAllVocab();
    const vocabMap = new Map<string, VocabEntry>();

    for (const entry of entries) {
      const effectiveLemma = entry.lemma || entry.surfaceForm;
      const key = vocabKey(effectiveLemma, entry.language, entry.translation);
      vocabMap.set(key, { ...entry, lemma: effectiveLemma });
    }

    set({ vocabMap, initialized: true });

    // // Flush pending sync on page unload
    // if (typeof window !== 'undefined' && !pageHideHandler) {
    //   pageHideHandler = () => {
    //     if (syncTimer) {
    //       clearTimeout(syncTimer);
    //       syncTimer = null;
    //       useVocabularyStore.getState().syncToServer();
    //     }
    //   };
    //   window.addEventListener('pagehide', pageHideHandler);
    // }
  },

  recordLookup: (surfaceForm, language, lemma, context, translation) => {
    if (!translation) return;
    const effectiveLemma = lemma || surfaceForm;
    const key = vocabKey(effectiveLemma, language, translation);
    const { vocabMap } = get();
    const existing = vocabMap.get(key);
    const now = Date.now();
    const truncatedContext = context ? truncateContext(context, surfaceForm) : undefined;

    if (existing) {
      const updated: VocabEntry = {
        ...existing,
        surfaceForm: existing.surfaceForm || surfaceForm,
        lookupCount: (existing.lookupCount || 0) + 1,
        lastSeen: now,
        ...(truncatedContext && { lastContext: truncatedContext }),
      };
      vocabMap.set(key, updated);
    } else {
      const entry: VocabEntry = {
        id: undefined,
        surfaceForm: surfaceForm.toLowerCase(),
        language,
        lemma: effectiveLemma,
        type: 'word',
        translation: translation.toLowerCase(),
        lastContext: truncatedContext,
        lookupCount: 1,
        firstSeen: now,
        lastSeen: now,
      };
      vocabMap.set(key, entry);
    }

    // const updatedEntry = vocabMap.get(key)!;
    // dirtyKeys.add(key);
    // const lookedUpThisSession = new Map(state.lookedUpThisSession);
    // lookedUpThisSession.set(key, updatedEntry);

    set({ vocabMap: new Map(vocabMap) });
    // set({ lookedUpThisSession });
    get().persistToDB();

    // // Debounced sync to server
    // if (syncTimer) clearTimeout(syncTimer);
    // syncTimer = setTimeout(() => {
    //   syncTimer = null;
    //   get().syncToServer();
    // }, SYNC_DEBOUNCE_MS);
  },

  persistToDB: async () => {
    const entries = Array.from(get().vocabMap.values());
    if (entries.length > 0) {
      await storageService.putVocabEntries(entries);
    }
  },

  getVocabByLemma: (lemma: string, language: string) => {
    const { vocabMap } = get();
    return Array.from(vocabMap.values())
      .filter(e => e.lemma === lemma && e.language === language)
      .map(e => ({ ...e }));
  },

  // syncToServer: async () => {
  //   await get().persistToDB();
  // 
  //   if (dirtyKeys.size === 0) return;
  // 
  //   const state = get();
  //   const { vocabMap } = state;
  //   const entries: VocabEntry[] = [];
  //   for (const key of dirtyKeys) {
  //     const entry = vocabMap.get(key);
  //     if (entry) entries.push(entry);
  //   }
  //   if (entries.length === 0) return;
  // 
  //   const syncEntries = entries.map(e => ({
  //     surfaceForm: e.surfaceForm,
  //     language: e.language,
  //     lemma: e.lemma,
  //     type: e.type,
  //     encounterCount: e.lookupCount,
  //     lookupCount: e.lookupCount,
  //     translation: e.translation,
  //     bookIds: [] as string[],
  //     firstSeen: e.firstSeen,
  //     lastSeen: e.lastSeen,
  //     lastLookup: e.lastLookup,
  //     lastContext: e.lastContext,
  //   }));
  // 
  //   try {
  //     const { serverTimestamp } = await syncVocabularyToServer(syncEntries);
  //     lastSyncedAt = serverTimestamp;
  //     dirtyKeys.clear();
  //   } catch (err) {
  //     console.error('[Vocabulary] Server sync push failed:', err);
  //   }
  // },
  // 
  // syncFromServer: async () => {
  //   try {
  //     const serverEntries = await syncVocabularyFromServer(lastSyncedAt ?? undefined);
  //     if (serverEntries.length === 0) {
  //       if (!lastSyncedAt) lastSyncedAt = Date.now();
  //       return;
  //     }
  // 
  //     const { vocabMap } = get();
  // 
  //     for (const serverEntry of serverEntries) {
  //       const key = vocabKey(serverEntry.surfaceForm, serverEntry.language);
  // 
  //       if (local) {
  //         const merged: VocabEntry = {
  //           ...local,
  //           lookupCount: Math.max(local.lookupCount, serverEntry.lookupCount),
  //           firstSeen: Math.min(local.firstSeen, serverEntry.firstSeen),
  //           lastSeen: Math.max(local.lastSeen, serverEntry.lastSeen),
  //           lastLookup: Math.max(local.lastLookup ?? 0, serverEntry.lastLookup ?? 0) || undefined,
  //           lemma: local.lemma || serverEntry.lemma,
  //           lastContext: local.lastContext || serverEntry.lastContext,
  //           translation: (local.translation || serverEntry.translation)?.toLowerCase(),
  //         };
  //         vocabMap.set(key, merged);
  //       } else {
  //         const entry: VocabEntry = {
  //           surfaceForm: serverEntry.surfaceForm,
  //           language: serverEntry.language,
  //           type: serverEntry.type,
  //           lookupCount: serverEntry.lookupCount,
  //           firstSeen: serverEntry.firstSeen,
  //           lastSeen: serverEntry.lastSeen,
  //           lastLookup: serverEntry.lastLookup,
  //           lastContext: serverEntry.lastContext,
  //           translation: serverEntry.translation,
  //           lemma: serverEntry.lemma,
  //         };
  //         vocabMap.set(key, entry);
  //       }
  //     }
  // 
  //     // Notify React of merged data
  //     set({ vocabMap: new Map(vocabMap) });
  // 
  //     const entriesToPersist: VocabEntry[] = [];
  //     for (const serverEntry of serverEntries) {
  //       const key = vocabKey(serverEntry.surfaceForm, serverEntry.language);
  //       const merged = vocabMap.get(key);
  //       if (merged) entriesToPersist.push(merged);
  //     }
  //     await storageService.putVocabEntries(entriesToPersist);
  // 
  //     lastSyncedAt = Date.now();
  //   } catch (err) {
  //     console.error('[Vocabulary] Server sync pull failed:', err);
  //   }
  // },
  // 
  // applyLemmas: (lemmaMap, language) => {
  //   const state = get();
  //   const { vocabMap } = state;
  //   let updated = false;
  // 
  //   for (const [word, lemma] of Object.entries(lemmaMap)) {
  //     if (lemma === word) continue;
  // 
  //     const key = vocabKey(word, language);
  //     const entry = vocabMap.get(key);
  //     if (!entry || entry.lemma) continue;
  // 
  //     const updatedEntry: VocabEntry = { ...entry, lemma };
  //     vocabMap.set(key, updatedEntry);
  //     dirtyKeys.add(key);
  //     updated = true;
  //   }
  // 
  //   if (updated) {
  //     get().persistToDB();
  //   }
  // },
}));
