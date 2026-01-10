'use client';

import { useMemo, useRef } from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
import { useColumnSync } from '../hooks/useColumnSync';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';

interface SentenceGridViewProps {
  sentences: FlattenedSentence[];
  isTranslating: boolean;
  showWordOverlay: boolean;
  viewMode: 'side-by-side' | 'overlay' | 'original-only';
}

// Group sentences by paragraph
function groupByParagraph(sentences: FlattenedSentence[]): FlattenedSentence[][] {
  const paragraphs: FlattenedSentence[][] = [];
  let currentParagraph: FlattenedSentence[] = [];
  let currentParagraphIdx = -1;

  for (const sentence of sentences) {
    if (sentence.paragraphIdx !== currentParagraphIdx) {
      if (currentParagraph.length > 0) {
        paragraphs.push(currentParagraph);
      }
      currentParagraph = [sentence];
      currentParagraphIdx = sentence.paragraphIdx;
    } else {
      currentParagraph.push(sentence);
    }
  }

  if (currentParagraph.length > 0) {
    paragraphs.push(currentParagraph);
  }

  return paragraphs;
}

export default function SentenceGridView({
  sentences,
  isTranslating,
  showWordOverlay,
  viewMode,
}: SentenceGridViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const leftColumnRef = useRef<HTMLDivElement>(null);
  const rightColumnRef = useRef<HTMLDivElement>(null);

  const paragraphs = useMemo(() => groupByParagraph(sentences), [sentences]);

  // Calculate sync points for column alignment
  const syncPoints = useColumnSync({
    leftColumnRef,
    rightColumnRef,
    sentenceCount: sentences.length,
  });

  // Show loading indicator when translating and no sentences yet
  if (isTranslating && sentences.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 gap-3 text-base-content/60">
        <span className="loading loading-spinner loading-md"></span>
        <span>Translating document...</span>
      </div>
    );
  }

  if (sentences.length === 0) {
    return null;
  }

  // Original column always uses larger line height to accommodate word overlay without layout shift
  const originalLineHeight = Math.max(lineHeight, wordOverlayConfig.minLineHeight);

  const baseStyle = {
    fontSize: `${fontSize}px`,
    fontFamily: FONT_FAMILIES[fontFamily],
  };

  // Original-only mode: single column
  if (viewMode === 'original-only') {
    return (
      <div style={{ ...baseStyle, lineHeight: originalLineHeight }}>
        {paragraphs.map((para, idx) => (
          <div key={idx} className="mb-4">
            {para.map((flatSentence) => (
              <OriginalContent
                key={flatSentence.globalIdx}
                flatSentence={flatSentence}
                showWordOverlay={showWordOverlay}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  // Helper to get spacer height for a sentence
  const getLeftSpacer = (sentenceIdx: number) =>
    syncPoints.find(sp => sp.afterSentenceIdx === sentenceIdx)?.leftSpacerPx ?? 0;
  const getRightSpacer = (sentenceIdx: number) =>
    syncPoints.find(sp => sp.afterSentenceIdx === sentenceIdx)?.rightSpacerPx ?? 0;

  // Side-by-side: two independent flowing columns with sync spacers
  return (
    <div className="flex gap-8" style={baseStyle}>
      {/* Left column - Original text (always uses larger line height for word overlay) */}
      <div ref={leftColumnRef} className="flex-1" style={{ lineHeight: originalLineHeight }}>
        {paragraphs.map((para, idx) => (
          <div key={idx} className="mb-4">
            {para.map((flatSentence) => {
              const spacerHeight = getLeftSpacer(flatSentence.globalIdx);
              return (
                <span key={flatSentence.globalIdx}>
                  <OriginalContent
                    flatSentence={flatSentence}
                    showWordOverlay={showWordOverlay}
                  />
                  {spacerHeight > 0 && <SyncSpacer height={spacerHeight} />}
                </span>
              );
            })}
          </div>
        ))}
      </div>

      {/* Right column - Translation (uses same line height as original) */}
      <div ref={rightColumnRef} className="flex-1 text-base-content/80" style={{ lineHeight: originalLineHeight }}>
        {paragraphs.map((para, idx) => (
          <div key={idx} className="mb-4">
            {para.map((flatSentence) => {
              const spacerHeight = getRightSpacer(flatSentence.globalIdx);
              return (
                <span key={flatSentence.globalIdx}>
                  <TranslationContent
                    flatSentence={flatSentence}
                  />
                  {spacerHeight > 0 && <SyncSpacer height={spacerHeight} />}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// Sync spacer component - inline element styled as block for alignment
function SyncSpacer({ height }: { height: number }) {
  return <span style={{ display: 'block', height: `${height}px` }} />;
}

// Render original side content
function OriginalContent({
  flatSentence,
  showWordOverlay,
}: {
  flatSentence: FlattenedSentence;
  showWordOverlay: boolean;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText } = flatSentence;

  if (!sentence) {
    return (
      <span className="text-base-content/70" data-sentence-idx={globalIdx}>
        {originalText || ''}{' '}
      </span>
    );
  }

  if (showWordOverlay) {
    return (
      <span data-sentence-idx={globalIdx}>
        <WordOverlay
          sentence={sentence}
          paragraphIdx={paragraphIdx}
          sentenceIdx={localSentenceIdx}
        />{' '}
      </span>
    );
  }

  return (
    <span data-sentence-idx={globalIdx}>
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="original"
      />{' '}
    </span>
  );
}

// Render translation side content
function TranslationContent({
  flatSentence,
}: {
  flatSentence: FlattenedSentence;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence } = flatSentence;

  if (!sentence) {
    return (
      <span className="text-base-content/40 italic" data-sentence-idx={globalIdx}>
        ...{' '}
      </span>
    );
  }

  return (
    <span data-sentence-idx={globalIdx}>
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="translation"
      />{' '}
    </span>
  );
}
