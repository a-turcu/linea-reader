'use client';

import React, { useState, useRef, useCallback, useEffect, useSyncExternalStore } from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { useHoverStore } from '@/store/hoverStore';
import { useVocabularyStore } from '@/store/vocabularyStore';
import { computeSentenceCoverage } from '@/lib/vocabularyUtils';
import AlignedSentence from './AlignedSentence';
import ShimmerLines from './ShimmerLines';

interface PageViewProps {
  sentences: FlattenedSentence[];
  isLoading?: boolean;
  sourceLang?: string;
  onHasBlurredSentences?: (hasBlurred: boolean) => void;
}

// Detect touch device (skip scaffolding blur on mobile)
function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

// Touch capability never changes for a session; useSyncExternalStore keeps
// the read SSR-safe without a mount effect.
const TOUCH_SUBSCRIBE = () => () => {};
const TOUCH_SNAPSHOT = () => isTouchDevice();
const TOUCH_SERVER_SNAPSHOT = () => false;

export default function PageView({
  sentences,
  isLoading = false,
  sourceLang,
  onHasBlurredSentences,
}: PageViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const scaffoldingCache = useVocabularyStore(s => s.scaffoldingCache);
  const scaffoldingSkipSet = useVocabularyStore(s => s.scaffoldingSkipSet);
  const isTouch = useSyncExternalStore(TOUCH_SUBSCRIBE, TOUCH_SNAPSHOT, TOUCH_SERVER_SNAPSHOT);

  // Sentence-level scaffolding state
  const [hoveredSentenceKey, setHoveredSentenceKey] = useState<string | null>(null);
  const [stickyRevealedKeys, setStickyRevealedKeys] = useState<Set<string>>(new Set());
  const stickyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const SCAFFOLDING_COVERAGE_THRESHOLD = 0.85;
  const STICKY_REVEAL_MS = 1500;

  const handleSentenceHoverEnter = useCallback((sentenceKey: string) => {
    setHoveredSentenceKey(sentenceKey);

    // Start sticky timer
    if (stickyTimerRef.current) clearTimeout(stickyTimerRef.current);
    stickyTimerRef.current = setTimeout(() => {
      stickyTimerRef.current = null;
      setStickyRevealedKeys(prev => {
        const next = new Set(prev);
        next.add(sentenceKey);
        return next;
      });
    }, STICKY_REVEAL_MS);
  }, []);

  const handleSentenceHoverLeave = useCallback(() => {
    setHoveredSentenceKey(null);
    if (stickyTimerRef.current) {
      clearTimeout(stickyTimerRef.current);
      stickyTimerRef.current = null;
    }
  }, []);

  // Reset sticky reveals when sentences change (page navigation)
  const prevSentencesRef = useRef(sentences);
  React.useEffect(() => {
    if (prevSentencesRef.current !== sentences) {
      prevSentencesRef.current = sentences;
      setStickyRevealedKeys(new Set());
      setHoveredSentenceKey(null);
    }
  }, [sentences]);

  // Cleanup sticky timer on unmount
  React.useEffect(() => {
    return () => {
      if (stickyTimerRef.current) {
        clearTimeout(stickyTimerRef.current);
      }
    };
  }, []);

  // Pre-compute whether any sentence on this page would be blurred
  const hasAnyBlurredSentence = React.useMemo(() => {
    if (isTouch) return false;
    return sentences.some((fs) => {
      if (!fs.sentence || !sourceLang) return false;
      const coverage = computeSentenceCoverage(
        fs.sentence.srcTokens,
        sourceLang,
        scaffoldingCache,
        scaffoldingSkipSet,
      );
      return coverage >= SCAFFOLDING_COVERAGE_THRESHOLD;
    });
  }, [sentences, sourceLang, scaffoldingCache, scaffoldingSkipSet, isTouch]);

  // Report blurred state to parent for scaffolding toast
  useEffect(() => {
    onHasBlurredSentences?.(hasAnyBlurredSentence);
  }, [hasAnyBlurredSentence, onHasBlurredSentences]);

  const baseStyle = {
    fontSize: `${fontSize}px`,
    fontFamily: FONT_FAMILIES[fontFamily],
  };

  // Empty state
  if (sentences.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-base-content/60">
        No content
      </div>
    );
  }

  // Group sentences by paragraph for rendering
  const paragraphs = groupByParagraph(sentences);

  // Check if the entire page is untranslated (all sentences have null translations)
  const allUntranslated = sentences.every((s) => !s.sentence);

  // When all untranslated, use a two-column flex layout so the right side
  // can show a single continuous shimmer block instead of per-paragraph cells
  if (allUntranslated) {
    return (
      <div className="h-full" style={baseStyle}>
        <div className="flex gap-8 relative" style={{ lineHeight }}>
          <div className="flex-1">
            {paragraphs.map((para, paraIdx) => (
              <p key={paraIdx} className="mb-4">
                {para.map((flatSentence) => (
                  <OriginalContent
                    key={flatSentence.globalIdx}
                    flatSentence={flatSentence}
                    sourceLang={sourceLang}
                  />
                ))}
              </p>
            ))}
          </div>
          {/* Vertical delimiter between columns */}
          <div className="absolute top-0 bottom-0 left-1/2 w-px bg-base-content/20" />
          <div className="flex-1 relative">
            <div className="absolute inset-0 overflow-hidden">
              <ShimmerLines paragraphCount={16} linesPerParagraph={4} animated={false} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Side-by-side mode: grid with aligned paragraph rows
  return (
    <div
      className="h-full"
      style={baseStyle}
    >
      <div className="grid gap-x-8 relative" style={{ gridTemplateColumns: '1fr 1fr', lineHeight }}>
        {/* Vertical delimiter between columns */}
        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-base-content/20" />
        {paragraphs.map((para, paraIdx) => (
          <React.Fragment key={paraIdx}>
            {/* Left cell - Original paragraph (always shown) */}
            <p className="mb-4">
              {para.map((flatSentence) => (
                <OriginalContent
                  key={flatSentence.globalIdx}
                  flatSentence={flatSentence}
                  sourceLang={sourceLang}
                  onSentenceHoverEnter={handleSentenceHoverEnter}
                  onSentenceHoverLeave={handleSentenceHoverLeave}
                />
              ))}
            </p>
            {/* Right cell - Translation paragraph or skeleton loader */}
            <div className="mb-4 text-base-content/80">
              {isLoading ? (
                <ShimmerLines paragraphCount={1} linesPerParagraph={paraIdx % 2 === 0 ? 5 : 4} />
              ) : (
                <p>
                  {para.map((flatSentence) => {
                    const sentenceKey = `${flatSentence.paragraphIdx}-${flatSentence.localSentenceIdx}`;
                    const isSticky = stickyRevealedKeys.has(sentenceKey);
                    const isHovered = hoveredSentenceKey === sentenceKey;

                    // Compute scaffolding blur: blur if coverage >= 85% AND not sticky AND not hovered
                    // Skip scaffolding entirely on touch devices (no hover-to-reveal available)
                    let scaffoldingBlurred = false;
                    if (!isTouch && flatSentence.sentence && sourceLang) {
                      const coverage = computeSentenceCoverage(
                        flatSentence.sentence.srcTokens,
                        sourceLang,
                        scaffoldingCache,
                        scaffoldingSkipSet,
                      );
                      scaffoldingBlurred = coverage >= SCAFFOLDING_COVERAGE_THRESHOLD && !isSticky && !isHovered;
                    }

                    return (
                      <TranslationContent
                        key={flatSentence.globalIdx}
                        flatSentence={flatSentence}
                        sourceLang={sourceLang}
                        scaffoldingBlurred={scaffoldingBlurred}
                      />
                    );
                  })}
                </p>
              )}
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

// Group sentences by paragraph index
function groupByParagraph(sentences: FlattenedSentence[]): FlattenedSentence[][] {
  const paragraphs: FlattenedSentence[][] = [];
  let currentPara: FlattenedSentence[] = [];
  let currentParaIdx = -1;

  for (const sentence of sentences) {
    if (sentence.paragraphIdx !== currentParaIdx) {
      if (currentPara.length > 0) {
        paragraphs.push(currentPara);
      }
      currentPara = [sentence];
      currentParaIdx = sentence.paragraphIdx;
    } else {
      currentPara.push(sentence);
    }
  }

  if (currentPara.length > 0) {
    paragraphs.push(currentPara);
  }

  return paragraphs;
}

// Render original side content
const OriginalContent = React.memo(function OriginalContent({
  flatSentence,
  sourceLang,
  onSentenceHoverEnter,
  onSentenceHoverLeave,
}: {
  flatSentence: FlattenedSentence;
  sourceLang?: string;
  onSentenceHoverEnter?: (key: string) => void;
  onSentenceHoverLeave?: () => void;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText } = flatSentence;
  const key = `${paragraphIdx}-${localSentenceIdx}`;
  const isActiveSentence = useHoverStore(s =>
    s.hoveredSource?.key === key || s.hoveredTarget?.key === key
  );

  if (!sentence) {
    return (
      <span data-sentence-idx={globalIdx}>
        {originalText || ''}{' '}
      </span>
    );
  }

  const tintClass = isActiveSentence
    ? 'bg-base-content/[0.06] rounded-sm'
    : '';

  return (
    <span
      data-sentence-idx={globalIdx}
      className={`transition-colors duration-150 ${tintClass}`}
      onMouseEnter={() => onSentenceHoverEnter?.(key)}
      onMouseLeave={() => onSentenceHoverLeave?.()}
    >
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="original"
        sourceLang={sourceLang}
      />{' '}
    </span>
  );
});

// Render translation side content
const TranslationContent = React.memo(function TranslationContent({
  flatSentence,
  sourceLang,
  scaffoldingBlurred,
}: {
  flatSentence: FlattenedSentence;
  sourceLang?: string;
  scaffoldingBlurred?: boolean;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence } = flatSentence;
  const key = `${paragraphIdx}-${localSentenceIdx}`;
  const isActiveSentence = useHoverStore(s =>
    s.hoveredSource?.key === key || s.hoveredTarget?.key === key
  );

  if (!sentence) {
    return (
      <span className="text-base-content/40 italic" data-sentence-idx={globalIdx}>
        ...{' '}
      </span>
    );
  }

  const tintClass = isActiveSentence
    ? 'bg-base-content/[0.06] rounded-sm'
    : '';

  const effectiveBlur = scaffoldingBlurred ?? false;

  return (
    <span data-sentence-idx={globalIdx} className={`transition-colors duration-150 ${tintClass}`}>
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="translation"
        blurred={effectiveBlur}
        sourceLang={sourceLang}
      />{' '}
    </span>
  );
});
