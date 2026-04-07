'use client';

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { DEMO_LANGUAGES, type DemoParagraph } from './demoData';
import { useDemoSteps } from './useDemoSteps';
import { trackEvent } from '@/lib/analytics';

interface TrackedWord {
  token: string;
  translation: string;
  order: number;
  hoverCount: number;
}

export default function DemoSurface() {
  const [langIndex, setLangIndex] = useState(0);
  const lang = DEMO_LANGUAGES[langIndex];
  const { step, hoveredWordIndices, recordHover, reset } = useDemoSteps();

  // Track which source word is currently hovered (for alignment highlighting)
  const [activeSourceWord, setActiveSourceWord] = useState<{
    paraIdx: number;
    wordIdx: number;
  } | null>(null);

  // Track words the user has interacted with (for vocabulary panel)
  const [trackedWords, setTrackedWords] = useState<Map<string, TrackedWord>>(new Map());
  const orderRef = useRef(0);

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
    setTrackedWords(new Map());
    orderRef.current = 0;
    trackEvent('language_switched', { language: DEMO_LANGUAGES[index].code });
  }, [reset]);

  const handleSourceHover = useCallback((paraIdx: number, wordIdx: number) => {
    setActiveSourceWord({ paraIdx, wordIdx });

    if (!demoStarted) {
      setDemoStarted(true);
      trackEvent('demo_started', { language: lang.code });
    }

    // Track the word for the vocabulary panel
    const para = lang.paragraphs[paraIdx];
    if (para) {
      const token = para.source.tokens[wordIdx];
      const tgtIndices = para.alignments[wordIdx];
      const translation = tgtIndices
        ? tgtIndices.map(i => para.translation.tokens[i]).join(' ')
        : '';
      const key = `${paraIdx}-${wordIdx}`;

      setTrackedWords(prev => {
        const next = new Map(prev);
        const existing = prev.get(key);
        if (existing) {
          next.set(key, { ...existing, hoverCount: existing.hoverCount + 1 });
        } else {
          next.set(key, { token, translation, order: orderRef.current++, hoverCount: 1 });
        }
        return next;
      });
    }

    recordHover(wordIdx);
  }, [demoStarted, lang.code, lang.paragraphs, recordHover]);

  const handleSourceLeave = useCallback(() => {
    setActiveSourceWord(null);
  }, []);

  const handleReset = useCallback(() => {
    reset();
    setActiveSourceWord(null);
    setDemoStarted(false);
    setTrackedWords(new Map());
    orderRef.current = 0;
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

  // Compute which source words to highlight (multi-word alignment)
  const highlightedSources = useMemo(() => {
    if (!activeSourceWord) return new Set<string>();
    const para = lang.paragraphs[activeSourceWord.paraIdx];
    if (!para) return new Set<string>();
    const tgtIndices = para.alignments[activeSourceWord.wordIdx];
    if (!tgtIndices) return new Set(`${activeSourceWord.paraIdx}-${activeSourceWord.wordIdx}`);

    const sources = new Set<string>();
    for (const [srcIdxStr, tgts] of Object.entries(para.alignments)) {
      if (tgts.some(t => tgtIndices.includes(t))) {
        sources.add(`${activeSourceWord.paraIdx}-${srcIdxStr}`);
      }
    }
    return sources;
  }, [activeSourceWord, lang.paragraphs]);

  // Blur when scaffolding AND ≥85% of words in the paragraph have been seen
  const SCAFFOLDING_COVERAGE_THRESHOLD = 0.5;
  const paragraphBlurred = useMemo(() => {
    if (step !== 'scaffolding') return new Set<number>();
    const blurredParas = new Set<number>();
    for (let paraIdx = 0; paraIdx < lang.paragraphs.length; paraIdx++) {
      const para = lang.paragraphs[paraIdx];
      const totalWords = para.source.tokens.length;
      let seenCount = 0;
      for (let i = 0; i < totalWords; i++) {
        const tw = trackedWords.get(`${paraIdx}-${i}`);
        if (tw && tw.hoverCount >= 1) seenCount++;
      }
      if (seenCount / totalWords >= SCAFFOLDING_COVERAGE_THRESHOLD) {
        blurredParas.add(paraIdx);
      }
    }
    return blurredParas;
  }, [step, lang.paragraphs, trackedWords]);

  // Reveal blur when hovering the corresponding paragraph's source
  const revealingPara = activeSourceWord?.paraIdx ?? null;

  // Hint text — only show "known words fade" when blurring is actually visible
  const isAnyBlurred = paragraphBlurred.size > 0;
  const isHoverHint = !isAnyBlurred && (step === 'idle' || step === 'alignment');
  const hintText = isAnyBlurred
    ? isTouch ? 'Known words fade. Tap to reveal.' : 'Known words fade. Hover to reveal.'
    : isHoverHint
    ? isTouch ? 'Tap a word to see its translation' : 'Hover over a word to see its translation'
    : 'Linea tracks every word you encounter';

  // Sorted tracked words for the vocabulary panel
  const sortedTrackedWords = useMemo(() =>
    Array.from(trackedWords.values()).sort((a, b) => a.order - b.order),
    [trackedWords]
  );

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
            highlightedSources={highlightedSources}
            highlightedTargets={highlightedTargets}
            blurred={paragraphBlurred.has(paraIdx)}
            revealing={revealingPara === paraIdx}
            onSourceHover={handleSourceHover}
            onSourceLeave={handleSourceLeave}
          />
        ))}
      </div>

      {/* Book citation */}
      <div className="px-8 pb-2 text-right">
        <span className="font-literata text-xs italic text-accent">
          {lang.bookTitle}
        </span>
        <span className="font-sans text-xs text-accent">
          {' '}— {lang.bookAuthor}
        </span>
      </div>

      {/* Hint bar + Try again */}
      <div className="text-center px-8 pb-4 pt-3">
        <span
          className={`inline-block font-sans text-[13px] font-medium text-primary bg-primary/10 border border-primary/40 rounded-full px-4 py-1.5 ${
            !demoStarted ? 'animate-demo-pulse' : ''
          }`}
        >
          {hintText}
        </span>
        {step === 'scaffolding' && (
          <button
            onClick={handleReset}
            className="ml-3 font-sans text-[13px] text-primary/70 hover:text-primary transition-colors"
          >
            Try again
          </button>
        )}
      </div>

      {/* Vocabulary panel */}
      {sortedTrackedWords.length > 0 && (
        <VocabularyPanel words={sortedTrackedWords} step={step} />
      )}
    </div>
  );
}

// --- Vocabulary Panel ---

function VocabularyPanel({ words, step }: { words: TrackedWord[]; step: string }) {
  return (
    <div className="mx-8 mb-4 animate-[fadeIn_0.3s_ease-out]">
      <div className="flex items-center gap-2 mb-3">
        <span className="font-sans text-[11px] font-medium uppercase tracking-[0.08em] text-accent">
          Vocabulary
        </span>
        {step === 'scaffolding' && (
          <span className="font-sans text-[11px] text-accent">
            — translations fade as you learn
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {words.map((word, i) => {
          const isFamiliar = word.hoverCount >= 2;
          return (
            <div
              key={`${word.token}-${i}`}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-base-200 animate-[fadeIn_0.3s_ease-out]"
              style={{ animationDelay: `${i * 80}ms`, animationFillMode: 'backwards' }}
            >
              <span className="font-literata text-sm text-base-content">
                {word.token}
              </span>
              <span className="font-sans text-[10px] text-accent">→</span>
              <span className="font-literata text-sm text-secondary">
                {word.translation}
              </span>
              <span className={`font-sans text-[10px] font-medium px-1.5 py-0.5 rounded transition-colors duration-300 ${
                isFamiliar
                  ? 'bg-primary/15 text-primary'
                  : 'bg-base-300 text-accent'
              }`}>
                {isFamiliar ? 'Familiar' : 'New'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- Paragraph Row ---

function ParagraphRow({
  para,
  paraIdx,
  highlightedSources,
  highlightedTargets,
  blurred,
  revealing,
  onSourceHover,
  onSourceLeave,
}: {
  para: DemoParagraph;
  paraIdx: number;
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

          return (
            <span key={idx}>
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
