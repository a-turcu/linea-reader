import { create } from 'zustand';
import type { Definition, DefineRequest } from '@/types/definition';
import { fetchDefinition } from '@/services/definitionService';
import { useVocabularyStore } from './vocabularyStore';

export interface WordLocation {
  paragraphIdx: number;
  sentenceIdx: number;
  tokenIndices: number[];
}

interface DefinitionState {
  isOpen: boolean;
  isLoading: boolean;
  error: string | null;
  definition: Definition | null;
  currentSourceText: string | null;
  lastRequest: DefineRequest | null;
  /** The word currently shown in the panel */
  activeWordLocation: WordLocation | null;
  /** All words looked up on this page (persists until page change) */
  lookedUpWords: WordLocation[];

  requestDefinition: (request: DefineRequest, location?: WordLocation) => void;
  retryLastRequest: () => void;
  closePanel: () => void;
  clearLookedUpWords: () => void;
}

let abortController: AbortController | null = null;

export const useDefinitionStore = create<DefinitionState>()((set, get) => ({
  isOpen: false,
  isLoading: false,
  error: null,
  definition: null,
  currentSourceText: null,
  lastRequest: null,
  activeWordLocation: null,
  lookedUpWords: [],

  requestDefinition: (request: DefineRequest, location?: WordLocation) => {
    if (abortController) abortController.abort();
    abortController = new AbortController();

    const { sourceText } = request;

    // Toggle: clicking same word closes the panel
    if (get().isOpen && get().currentSourceText === sourceText) {
      set({ isOpen: false, isLoading: false, error: null, definition: null, currentSourceText: null, lastRequest: null, activeWordLocation: null });
      return;
    }

    // Add to looked-up words list (deduplicate by location)
    const newLookedUp = location ? addUnique(get().lookedUpWords, location) : get().lookedUpWords;

    // Keep previous definition visible during loading (enables crossfade)
    set({ isOpen: true, isLoading: true, error: null, currentSourceText: sourceText, lastRequest: request, activeWordLocation: location ?? null, lookedUpWords: newLookedUp });

    fetchDefinition(request, abortController.signal)
      .then(definition => {
        if (get().currentSourceText === sourceText) {
          set({ definition, isLoading: false });

          // Record vocabulary lookup with translation/meaning
          const lemma = definition.type === 'word' ? definition.lemma : definition.canonicalForm;
          const translation = definition.type === 'word' ? definition.translation : definition.meaning;
          const vocabStore = useVocabularyStore.getState();
          vocabStore.recordLookup(
            request.sourceText,
            request.sourceLang,
            lemma ?? undefined,
            request.sentenceContext,
            undefined,
            translation ?? undefined,
          );

          // Fire correction if this word was above scaffolding threshold
          const vocabKey = `${request.sourceText.toLowerCase()}_${request.sourceLang}`;
          if (vocabStore.scaffoldingCache.get(vocabKey) === true) {
            vocabStore.recordCorrection(request.sourceText, request.sourceLang);
          }
        }
      })
      .catch(err => {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (get().currentSourceText === sourceText) {
          const msg = err instanceof Error ? err.message : '';
          let errorMsg: string;
          if (msg.includes('(429)')) {
            errorMsg = 'Too many requests — please wait a moment.';
          } else if (msg.includes('(502)') || msg.includes('(503)')) {
            errorMsg = 'The definition service is temporarily unavailable.';
          } else if (msg.includes('(401)')) {
            errorMsg = 'Please sign in to look up definitions.';
          } else {
            errorMsg = 'Couldn\'t load the definition. Try again in a moment.';
          }
          set({ error: errorMsg, isLoading: false, definition: null });
        }
      });
  },

  retryLastRequest: () => {
    const { lastRequest } = get();
    if (lastRequest) {
      set({ currentSourceText: null });
      get().requestDefinition(lastRequest);
    }
  },

  closePanel: () => {
    if (abortController) abortController.abort();
    set({ isOpen: false, isLoading: false, error: null, definition: null, currentSourceText: null, lastRequest: null, activeWordLocation: null });
  },

  clearLookedUpWords: () => {
    set({ lookedUpWords: [] });
  },
}));

/** Add a WordLocation to the list if not already present (by paragraph+sentence+tokens match) */
function addUnique(list: WordLocation[], loc: WordLocation): WordLocation[] {
  const exists = list.some(
    l => l.paragraphIdx === loc.paragraphIdx
      && l.sentenceIdx === loc.sentenceIdx
      && l.tokenIndices.length === loc.tokenIndices.length
      && l.tokenIndices.every((t, i) => t === loc.tokenIndices[i])
  );
  return exists ? list : [...list, loc];
}
