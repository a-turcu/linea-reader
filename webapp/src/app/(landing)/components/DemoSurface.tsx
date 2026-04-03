'use client';

import { useState, useCallback, useMemo, useEffect } from 'react';
import { DEMO_LANGUAGES, type DemoLanguage, type DemoParagraph } from './demoData';
import { useDemoSteps } from './useDemoSteps';
import { trackEvent } from '@/lib/analytics';

export default function DemoSurface() {
  const [langIndex, setLangIndex] = useState(0);
  const lang = DEMO_LANGUAGES[langIndex];
  const { step, hoveredWordIndices, recordHover, reset } = useDemoSteps();

  // Track which source word is currently hovered (for alignment highlighting)
  const [activeSourceWord, setActiveSourceWord] = useState<{
    paraIdx: number;
    wordIdx: number;
  } | null>(null);

  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    setIsTouch('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  // Analytics: track demo_started once
  const [demoStarted, setDemoStarted] = useState(false);

  const handleLanguageSwitch = useCallback((index: number) => {
    setLangIndex(index);
    reset();
    setActiveSourceWord(null);
    setDemoStarted(false);
    trackEvent('language_switched', { language: DEMO_LANGUAGES[index].code });
  }, [reset]);

  const handleSourceHover = useCallback((paraIdx: number, wordIdx: number) => {
    setActiveSourceWord({ paraIdx, wordIdx });

    if (!demoStarted) {
      setDemoStarted(true);
      trackEvent('demo_started', { language: lang.code });
    }

    // Only record hovers from paragraph 0 for step progression
    if (paraIdx === 0) {
      const prevStep = step;
      recordHover(wordIdx);
      // Check if we just hit scaffolding (recordHover is async via setState,
      // so we track via effect in the hook — but we can track knowledge->scaffolding
      // completion when step changes)
    }
  }, [demoStarted, lang.code, step, recordHover]);

  const handleSourceLeave = useCallback(() => {
    setActiveSourceWord(null);
  }, []);

  const handleReset = useCallback(() => {
    reset();
    setActiveSourceWord(null);
    setDemoStarted(false);
  }, [reset]);

  // Track demo_completed when reaching scaffolding
  const [completionTracked, setCompletionTracked] = useState(false);
  if (step === 'scaffolding' && !completionTracked) {
    trackEvent('demo_completed', { language: lang.code });
    setCompletionTracked(true);
  }

  // Reset completion tracking on language switch / reset
  if (step === 'idle' && completionTracked) {
    setCompletionTracked(false);
  }

  // Compute which target words to highlight based on active source word
  const highlightedTargets = useMemo(() => {
    if (!activeSourceWord) return new Set<string>();
    const para = lang.paragraphs[activeSourceWord.paraIdx];
    if (!para) return new Set<string>();
    const tgtIndices = para.alignments[activeSourceWord.wordIdx];
    if (!tgtIndices) return new Set<string>();
    return new Set(tgtIndices.map(i => `${activeSourceWord.paraIdx}-${i}`));
  }, [activeSourceWord, lang.paragraphs]);

  // Compute which source words to highlight (multi-word alignment: if source word A
  // maps to target T, and source word B also maps to target T, both A and B highlight)
  const highlightedSources = useMemo(() => {
    if (!activeSourceWord) return new Set<string>();
    const para = lang.paragraphs[activeSourceWord.paraIdx];
    if (!para) return new Set<string>();
    const tgtIndices = para.alignments[activeSourceWord.wordIdx];
    if (!tgtIndices) return new Set(`${activeSourceWord.paraIdx}-${activeSourceWord.wordIdx}`);

    const sources = new Set<string>();
    // Find all source words that share any target with the hovered word
    for (const [srcIdxStr, tgts] of Object.entries(para.alignments)) {
      if (tgts.some(t => tgtIndices.includes(t))) {
        sources.add(`${activeSourceWord.paraIdx}-${srcIdxStr}`);
      }
    }
    return sources;
  }, [activeSourceWord, lang.paragraphs]);

  // Should second paragraph translation be blurred?
  const para2Blurred = step === 'scaffolding';
  // Is second paragraph being hovered? (reveal blur)
  const para2Revealing = activeSourceWord?.paraIdx === 1;

  // Hint text based on step
  const hintText = step === 'idle' || step === 'alignment'
    ? isTouch ? 'Tap a word to see its translation' : 'Hover over a word to see its translation'
    : step === 'knowledge'
    ? 'Linea tracks every word you encounter'
    : isTouch ? 'Known words fade. Tap to reveal.' : 'Known words fade. Hover to reveal.';

  return (
    <div className="w-full max-w-[960px] mx-auto">
      {/* Language tabs */}
      <div className="flex border-b border-base-300 px-8">
        {DEMO_LANGUAGES.map((l, i) => (
          <button
            key={l.code}
            onClick={() => handleLanguageSwitch(i)}
            className={`px-4 py-3 font-sans text-[11px] font-medium uppercase tracking-[0.08em] border-b-2 transition-colors duration-150 ${
              i === langIndex
                ? 'text-primary border-primary'
                : 'text-accent border-transparent hover:text-secondary'
            }`}
          >
            {l.name}
          </button>
        ))}
      </div>

      {/* Reading surface */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 relative px-8 pt-8 pb-6">
        {/* Vertical divider — desktop only */}
        <div className="hidden md:block absolute top-5 bottom-5 left-1/2 w-px bg-base-300" />

        {lang.paragraphs.map((para, paraIdx) => (
          <ParagraphRow
            key={`${lang.code}-${paraIdx}`}
            para={para}
            paraIdx={paraIdx}
            step={step}
            hoveredWordIndices={hoveredWordIndices}
            highlightedSources={highlightedSources}
            highlightedTargets={highlightedTargets}
            blurred={paraIdx === 1 && para2Blurred}
            revealing={paraIdx === 1 && para2Revealing}
            onSourceHover={handleSourceHover}
            onSourceLeave={handleSourceLeave}
          />
        ))}
      </div>

      {/* Hint bar + Try again */}
      <div className="text-center px-8 pb-4 border-t border-base-300 pt-3">
        <span className="font-sans text-xs text-accent">
          {hintText}
        </span>
        {step === 'scaffolding' && (
          <button
            onClick={handleReset}
            className="ml-4 font-sans text-xs text-accent hover:text-secondary transition-colors"
          >
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

// --- Paragraph Row ---

function ParagraphRow({
  para,
  paraIdx,
  step,
  hoveredWordIndices,
  highlightedSources,
  highlightedTargets,
  blurred,
  revealing,
  onSourceHover,
  onSourceLeave,
}: {
  para: DemoParagraph;
  paraIdx: number;
  step: string;
  hoveredWordIndices: Set<number>;
  highlightedSources: Set<string>;
  highlightedTargets: Set<string>;
  blurred: boolean;
  revealing: boolean;
  onSourceHover: (paraIdx: number, wordIdx: number) => void;
  onSourceLeave: () => void;
}) {
  return (
    <>
      {/* Source text */}
      <p className="mb-2 md:pr-3 font-literata text-lg leading-[1.75] text-base-content">
        {para.source.tokens.map((token, idx) => {
          const key = `${paraIdx}-${idx}`;
          const isHighlighted = highlightedSources.has(key);
          const showBadge = step === 'knowledge' && paraIdx === 0 && hoveredWordIndices.has(idx);

          return (
            <span key={idx} className="relative">
              <span
                className={`cursor-pointer rounded-sm transition-colors duration-100 px-px ${
                  isHighlighted
                    ? 'bg-primary/20'
                    : 'hover:bg-base-content/[0.06]'
                }`}
                onMouseEnter={() => onSourceHover(paraIdx, idx)}
                onMouseLeave={onSourceLeave}
              >
                {token}
              </span>
              {showBadge && (
                <span className="absolute -top-5 left-0 font-sans text-[10px] text-accent whitespace-nowrap animate-[fadeIn_0.3s_ease-out]">
                  New → Seen
                </span>
              )}
              {idx < para.source.tokens.length - 1 && ' '}
            </span>
          );
        })}
      </p>

      {/* Translation text */}
      <p className={`mb-2 md:pl-3 font-literata text-lg leading-[1.75] text-secondary transition-[filter] duration-200 ${
        blurred && !revealing ? 'blur-[4px] select-none' : ''
      }`}>
        {para.translation.tokens.map((token, idx) => {
          const key = `${paraIdx}-${idx}`;
          const isHighlighted = highlightedTargets.has(key);

          return (
            <span key={idx}>
              <span
                className={`rounded-sm transition-colors duration-100 px-px ${
                  isHighlighted
                    ? 'bg-primary/20'
                    : ''
                }`}
              >
                {token}
              </span>
              {idx < para.translation.tokens.length - 1 && ' '}
            </span>
          );
        })}
      </p>
    </>
  );
}
