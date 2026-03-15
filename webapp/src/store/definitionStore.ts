import { create } from 'zustand';
import type { Definition, DefineRequest } from '@/types/definition';
import { fetchDefinition } from '@/services/definitionService';

interface DefinitionState {
  isOpen: boolean;
  isLoading: boolean;
  error: string | null;
  definition: Definition | null;
  currentSourceText: string | null;
  lastRequest: DefineRequest | null;

  requestDefinition: (request: DefineRequest) => void;
  retryLastRequest: () => void;
  closePanel: () => void;
}

let abortController: AbortController | null = null;

export const useDefinitionStore = create<DefinitionState>()((set, get) => ({
  isOpen: false,
  isLoading: false,
  error: null,
  definition: null,
  currentSourceText: null,
  lastRequest: null,

  requestDefinition: (request: DefineRequest) => {
    if (abortController) abortController.abort();
    abortController = new AbortController();

    const { sourceText } = request;

    // Toggle: clicking same word closes the panel
    if (get().isOpen && get().currentSourceText === sourceText) {
      set({ isOpen: false, isLoading: false, error: null, definition: null, currentSourceText: null, lastRequest: null });
      return;
    }

    // Keep previous definition visible during loading (enables crossfade)
    set({ isOpen: true, isLoading: true, error: null, currentSourceText: sourceText, lastRequest: request });

    fetchDefinition(request, abortController.signal)
      .then(definition => {
        if (get().currentSourceText === sourceText) {
          set({ definition, isLoading: false });
        }
      })
      .catch(err => {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (get().currentSourceText === sourceText) {
          const is429 = err instanceof Error && err.message.includes('(429)');
          const errorMsg = is429
            ? 'Please wait a moment before trying again.'
            : (err instanceof Error ? err.message : 'Failed to load definition');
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
    set({ isOpen: false, isLoading: false, error: null, definition: null, currentSourceText: null, lastRequest: null });
  },
}));
