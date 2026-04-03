import { useState, useCallback, useRef, useEffect } from 'react';

export type DemoStep = 'idle' | 'alignment' | 'knowledge' | 'scaffolding';

const HOVER_THRESHOLD = 3;
const KNOWLEDGE_DURATION_MS = 3000;

export function useDemoSteps() {
  const [step, setStep] = useState<DemoStep>('idle');
  const [hoveredWordIndices, setHoveredWordIndices] = useState<Set<number>>(new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (step === 'knowledge') {
      timerRef.current = setTimeout(() => {
        setStep('scaffolding');
      }, KNOWLEDGE_DURATION_MS);
      return () => clearTimer();
    }
  }, [step, clearTimer]);

  const recordHover = useCallback((wordIndex: number) => {
    if (step === 'knowledge' || step === 'scaffolding') return;

    setHoveredWordIndices((prev) => {
      if (prev.has(wordIndex)) return prev;
      const next = new Set(prev);
      next.add(wordIndex);

      if (step === 'idle') {
        setStep('alignment');
      }

      if (next.size >= HOVER_THRESHOLD) {
        setStep('knowledge');
      }

      return next;
    });
  }, [step]);

  const reset = useCallback(() => {
    clearTimer();
    setStep('idle');
    setHoveredWordIndices(new Set());
  }, [clearTimer]);

  return { step, hoveredWordIndices, recordHover, reset };
}
