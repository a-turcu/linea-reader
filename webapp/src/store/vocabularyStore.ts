import { create } from 'zustand';
import type { VocabEntry } from '@/types/vocabulary';
import { storageService } from '@/lib/db';
import { truncateContext } from '@/lib/vocabularyUtils';
import { syncVocabularyToServer, syncVocabularyFromServer } from '@/lib/db/actions';

function vocabKey(lemma: string, language: string, translation: string): string {
  return `${lemma.toLowerCase()}_${language}_${translation.toLowerCase()}`;
}

let lastSyncedAt: number | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let pageHideHandler: (() => void) | null = null;
const dirtyKeys = new Set<string>();
const SYNC_DEBOUNCE_MS = 2000;

interface VocabularyState {
  vocabMap: Map<string, VocabEntry>;
  initialized: boolean;
  initialize: () => Promise<void>;
  recordLookup: (surfaceForm: string, language: string, lemma: string, context?: string, translation?: string) => void;
  persistToDB: () => Promise<void>;
  syncToServer: () => Promise<void>;
  syncFromServer: () => Promise<void>;
  getVocabByLemma: (lemma: string, language: string) => VocabEntry[];
}

export const useVocabularyStore = create<VocabularyState>()((set, get) => ({
  vocabMap: new Map(),
  initialized: false,
  initialize: async () => {
    if (get().initialized) return;

    // Fire-and-forget server pull
    get().syncFromServer();

    const entries = await storageService.getAllVocab();
    const vocabMap = new Map<string, VocabEntry>();

    for (const entry of entries) {
      const effectiveLemma = entry.lemma || entry.surfaceForm;
      const key = vocabKey(effectiveLemma, entry.language, entry.translation);
      vocabMap.set(key, { ...entry, lemma: effectiveLemma });
    }

    set({ vocabMap, initialized: true });

    // Flush pending sync on page unload
    if (typeof window !== 'undefined' && !pageHideHandler) {
      pageHideHandler = () => {
        if (syncTimer) {
          clearTimeout(syncTimer);
          syncTimer = null;
          get().syncToServer();
        }
      };
      window.addEventListener('pagehide', pageHideHandler);
    }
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
        id: crypto.randomUUID(),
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

    set({ vocabMap: new Map(vocabMap) });
    get().persistToDB();

    dirtyKeys.add(key);

    // Debounced sync to server
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      get().syncToServer();
    }, SYNC_DEBOUNCE_MS);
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

  syncToServer: async () => {
    if (dirtyKeys.size === 0) return;

    const state = get();
    const { vocabMap } = state;
    const entries: VocabEntry[] = [];
    for (const key of dirtyKeys) {
      const entry = vocabMap.get(key);
      if (entry) entries.push(entry);
    }
    if (entries.length === 0) return;

    try {
      const { serverTimestamp, synced } = await syncVocabularyToServer(entries);
      // Store returned ids back into local map
      for (const s of synced) {
        const sent = entries.find(e => e.translation === s.translation);
        if (!sent) continue;
        const key = vocabKey(sent.lemma, sent.language, s.translation);
        const existing = vocabMap.get(key);
        if (existing) {
          vocabMap.set(key, { ...existing, id: s.id });
        }
      }
      lastSyncedAt = serverTimestamp;
      dirtyKeys.clear();
      set({ vocabMap: new Map(vocabMap) });
      get().persistToDB();
    } catch (err) {
      console.error('[Vocabulary] Server sync push failed:', err);
    }
  },

  syncFromServer: async () => {
    try {
      const serverEntries = await syncVocabularyFromServer(lastSyncedAt ?? undefined);
      if (serverEntries.length === 0) {
        if (!lastSyncedAt) lastSyncedAt = Date.now();
        return;
      }

      const { vocabMap } = get();

      for (const serverEntry of serverEntries) {
        const key = vocabKey(serverEntry.lemma, serverEntry.language, serverEntry.translation);
        const local = vocabMap.get(key);

        if (local) {
          vocabMap.set(key, {
            ...local,
            lookupCount: Math.max(local.lookupCount || 0, serverEntry.lookupCount || 0),
            firstSeen: Math.min(local.firstSeen || Infinity, serverEntry.firstSeen || Infinity),
            lastSeen: Math.max(local.lastSeen || 0, serverEntry.lastSeen || 0),
            lastLookup: Math.max(local.lastLookup || 0, serverEntry.lastLookup || 0) || undefined,
            lastContext: local.lastContext || serverEntry.lastContext,
            translation: serverEntry.translation,
            id: serverEntry.id,
          });
        } else {
          vocabMap.set(key, { ...serverEntry } as VocabEntry);
        }
      }

      set({ vocabMap: new Map(vocabMap) });
      await storageService.putVocabEntries(Array.from(vocabMap.values()));
      lastSyncedAt = Date.now();
    } catch (err) {
      console.error('[Vocabulary] Server sync pull failed:', err);
    }
  },
}));
