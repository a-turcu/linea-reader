/**
 * Hover Store - manages alignment hover state across columns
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

export const useHoverStore = create<HoverState>()((set) => ({
  hoveredSource: null,
  hoveredTarget: null,

  setSourceHover: (paragraphIdx, sentenceIdx, wordIdx) => {
    if (wordIdx === null) {
      set({ hoveredSource: null });
    } else {
      set({ hoveredSource: { key: `${paragraphIdx}-${sentenceIdx}`, wordIdx } });
    }
  },

  setTargetHover: (paragraphIdx, sentenceIdx, wordIdx) => {
    if (wordIdx === null) {
      set({ hoveredTarget: null });
    } else {
      set({ hoveredTarget: { key: `${paragraphIdx}-${sentenceIdx}`, wordIdx } });
    }
  },

  clearHover: () => set({ hoveredSource: null, hoveredTarget: null })
}));
