import { useRef, useEffect, useCallback } from 'react';
import { useVocabularyStore } from '@/store/vocabularyStore';

const HOVER_THRESHOLD_MS = 750;

/**
 * Hook for tracking deliberate hover signals on source-side words.
 *
 * - 750ms timer on mouseenter → fires recordHover
 * - One active timer at a time (new mouseenter clears previous)
 * - Click supersedes hover (suppressHover clears timer)
 * - Dedup: one signal per word per session (tracked locally in ref)
 * - Cleanup on unmount
 * - Desktop only (no touch equivalent)
 */
export function useHoverSignal(language: string | undefined) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dedupRef = useRef<Set<string>>(new Set());

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const onMouseEnter = useCallback((surfaceForm: string, context?: string, translation?: string) => {
    if (!language) return;

    // Clear any existing timer
    clearTimer();

    const key = `${surfaceForm.toLowerCase()}_${language}`;

    // Dedup: skip if already signaled this session
    if (dedupRef.current.has(key)) return;

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      dedupRef.current.add(key);

      const store = useVocabularyStore.getState();
      store.recordHover(surfaceForm, language, context, translation);

      // Fire correction if this word was above scaffolding threshold
      if (store.scaffoldingCache.get(key) === true) {
        store.recordCorrection(surfaceForm, language);
      }
    }, HOVER_THRESHOLD_MS);
  }, [language, clearTimer]);

  const onMouseLeave = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const suppressHover = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { onMouseEnter, onMouseLeave, suppressHover };
}
