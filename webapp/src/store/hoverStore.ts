/**
 * Hover Store - manages alignment hover state across columns
 * Includes debouncing to reduce re-renders during rapid mouse movement
 */

import { create } from 'zustand';

// Debounce delay in milliseconds - small enough to feel responsive
const HOVER_DEBOUNCE_MS = 30;

interface HoverState {
  // Key format: "paragraphIdx-sentenceIdx"
  hoveredSource: { key: string; wordIdx: number } | null;
  hoveredTarget: { key: string; wordIdx: number } | null;

  setSourceHover: (paragraphIdx: number, sentenceIdx: number, wordIdx: number | null) => void;
  setTargetHover: (paragraphIdx: number, sentenceIdx: number, wordIdx: number | null) => void;
  clearHover: () => void;
}

// Debounce timers (module-level to persist across renders)
let sourceDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let targetDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export const useHoverStore = create<HoverState>()((set) => ({
  hoveredSource: null,
  hoveredTarget: null,

  setSourceHover: (paragraphIdx, sentenceIdx, wordIdx) => {
    // Clear any pending debounced update
    if (sourceDebounceTimer) {
      clearTimeout(sourceDebounceTimer);
      sourceDebounceTimer = null;
    }

    // Immediate clear on mouse leave (no debounce for clearing)
    if (wordIdx === null) {
      set({ hoveredSource: null });
      return;
    }

    // Debounce hover updates
    sourceDebounceTimer = setTimeout(() => {
      set({ hoveredSource: { key: `${paragraphIdx}-${sentenceIdx}`, wordIdx } });
      sourceDebounceTimer = null;
    }, HOVER_DEBOUNCE_MS);
  },

  setTargetHover: (paragraphIdx, sentenceIdx, wordIdx) => {
    // Clear any pending debounced update
    if (targetDebounceTimer) {
      clearTimeout(targetDebounceTimer);
      targetDebounceTimer = null;
    }

    // Immediate clear on mouse leave (no debounce for clearing)
    if (wordIdx === null) {
      set({ hoveredTarget: null });
      return;
    }

    // Debounce hover updates
    targetDebounceTimer = setTimeout(() => {
      set({ hoveredTarget: { key: `${paragraphIdx}-${sentenceIdx}`, wordIdx } });
      targetDebounceTimer = null;
    }, HOVER_DEBOUNCE_MS);
  },

  clearHover: () => {
    // Clear any pending debounced updates
    if (sourceDebounceTimer) {
      clearTimeout(sourceDebounceTimer);
      sourceDebounceTimer = null;
    }
    if (targetDebounceTimer) {
      clearTimeout(targetDebounceTimer);
      targetDebounceTimer = null;
    }
    set({ hoveredSource: null, hoveredTarget: null });
  }
}));

/**
 * Selector hook to check if a specific sentence is being hovered
 * Use this for more fine-grained subscriptions
 */
export function useIsHovered(key: string): { sourceHovered: boolean; targetHovered: boolean } {
  const hoveredSource = useHoverStore(state => state.hoveredSource);
  const hoveredTarget = useHoverStore(state => state.hoveredTarget);

  return {
    sourceHovered: hoveredSource?.key === key,
    targetHovered: hoveredTarget?.key === key
  };
}
