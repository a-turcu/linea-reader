import { create } from 'zustand';
import type { VocabEntry } from '@/types/vocabulary';
import { storageService } from '@/lib/db';
// import { syncVocabularyToServer, syncVocabularyFromServer } from '@/lib/db/actions';

function vocabKey(surfaceForm: string, language: string): string {
  return `${surfaceForm.toLowerCase()}_${language}`;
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
  recordLookup: (surfaceForm: string, language: string, lemma?: string, context?: string, translation?: string) => void;
  persistToDB: () => Promise<void>;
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
      const key = vocabKey(entry.surfaceForm, entry.language);
      vocabMap.set(key, entry);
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

    // // Pull vocabulary from server (fire-and-forget)
    // get().syncFromServer();
  },

  recordLookup: (surfaceForm, language, lemma, context, translation) => {
    const key = vocabKey(surfaceForm, language);
    const { vocabMap } = get();
    const existing = vocabMap.get(key);

    if (existing) {
      const updated: VocabEntry = {
        ...existing,
        ...(lemma ? { lemma } : {}),
        ...(context ? { lastContext: context } : {}),
        translation: translation?.toLowerCase() ?? existing.translation,
      };
      vocabMap.set(key, updated);
    } else {
      const entry: VocabEntry = {
        surfaceForm: surfaceForm.toLowerCase(),
        language,
        type: 'word',
        lemma: lemma ?? surfaceForm.toLowerCase(),
        translation: translation?.toLowerCase() ?? '',
        ...(context ? { lastContext: context } : {}),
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
  //     lastTranslation: e.lastTranslation,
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
  //       const local = vocabMap.get(key);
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
  //           lastTranslation: (local.lastTranslation || serverEntry.lastTranslation)?.toLowerCase(),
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
  //           lastTranslation: serverEntry.lastTranslation,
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
