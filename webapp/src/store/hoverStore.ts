/**
 * Hover Store - manages alignment hover state across columns
 * Uses requestAnimationFrame for frame-aligned, responsive highlighting
 */

import { create } from 'zustand';

interface HoverState {
  // Key format: "paragraphIdx-sentenceIdx"
  hoveredSource: { key: string; wordIdx: number } | null;
  hoveredTarget: { key: string; wordIdx: number } | null;

  setSourceHover: (paragraphIdx: number, sentenceIdx: number, wordIdx: number | null) => void;
  setTargetHover: (paragraphIdx: number, sentenceIdx: number, wordIdx: number | null) => void;
  clearHover: () => void;
}

// rAF handles (module-level to persist across renders)
let sourceRafHandle: number | null = null;
let targetRafHandle: number | null = null;

export const useHoverStore = create<HoverState>()((set) => ({
  hoveredSource: null,
  hoveredTarget: null,

  setSourceHover: (paragraphIdx, sentenceIdx, wordIdx) => {
    // Cancel any pending rAF
    if (sourceRafHandle !== null) {
      cancelAnimationFrame(sourceRafHandle);
      sourceRafHandle = null;
    }

    // Immediate clear on mouse leave (no debounce for clearing)
    if (wordIdx === null) {
      set({ hoveredSource: null });
      return;
    }

    // Schedule highlight update on next animation frame
    sourceRafHandle = requestAnimationFrame(() => {
      set({ hoveredSource: { key: `${paragraphIdx}-${sentenceIdx}`, wordIdx } });
      sourceRafHandle = null;
    });
  },

  setTargetHover: (paragraphIdx, sentenceIdx, wordIdx) => {
    // Cancel any pending rAF
    if (targetRafHandle !== null) {
      cancelAnimationFrame(targetRafHandle);
      targetRafHandle = null;
    }

    // Immediate clear on mouse leave (no debounce for clearing)
    if (wordIdx === null) {
      set({ hoveredTarget: null });
      return;
    }

    // Schedule highlight update on next animation frame
    targetRafHandle = requestAnimationFrame(() => {
      set({ hoveredTarget: { key: `${paragraphIdx}-${sentenceIdx}`, wordIdx } });
      targetRafHandle = null;
    });
  },

  clearHover: () => {
    if (sourceRafHandle !== null) {
      cancelAnimationFrame(sourceRafHandle);
      sourceRafHandle = null;
    }
    if (targetRafHandle !== null) {
      cancelAnimationFrame(targetRafHandle);
      targetRafHandle = null;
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
