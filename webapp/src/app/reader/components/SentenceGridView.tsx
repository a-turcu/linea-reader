'use client';

import React, { useMemo } from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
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

  const paragraphs = useMemo(() => groupByParagraph(sentences), [sentences]);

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

  // Side-by-side: CSS Grid with each paragraph as a row
  // This guarantees paragraph alignment - both cells in a row have the same height
  return (
    <div
      className="grid gap-x-8"
      style={{
        ...baseStyle,
        gridTemplateColumns: '1fr 1fr',
      }}
    >
      {paragraphs.map((para, idx) => (
        <React.Fragment key={idx}>
          {/* Left cell - Original text */}
          <div
            className="mb-4"
            style={{ lineHeight: originalLineHeight }}
          >
            {para.map((flatSentence) => (
              <span key={flatSentence.globalIdx}>
                <OriginalContent
                  flatSentence={flatSentence}
                  showWordOverlay={showWordOverlay}
                />
              </span>
            ))}
          </div>

          {/* Right cell - Translation */}
          <div
            className="mb-4 text-base-content/80"
            style={{ lineHeight: originalLineHeight }}
          >
            {para.map((flatSentence) => (
              <span key={flatSentence.globalIdx}>
                <TranslationContent flatSentence={flatSentence} />
              </span>
            ))}
          </div>
        </React.Fragment>
      ))}
    </div>
  );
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
