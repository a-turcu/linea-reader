'use client';

import React from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';

interface PageViewProps {
  sentences: FlattenedSentence[];
  showWordOverlay: boolean;
  viewMode: 'side-by-side' | 'overlay' | 'original-only';
  isLoading?: boolean;
}

export default function PageView({
  sentences,
  showWordOverlay,
  viewMode,
  isLoading = false,
}: PageViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();

  // Original column uses larger line height to accommodate word overlay
  const originalLineHeight = Math.max(lineHeight, wordOverlayConfig.minLineHeight);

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

  // Original-only mode: single column
  if (viewMode === 'original-only') {
    return (
      <div
        className="h-full overflow-auto px-4"
        style={{ ...baseStyle, lineHeight: originalLineHeight }}
      >
        {paragraphs.map((para, paraIdx) => (
          <p key={paraIdx} className="mb-4">
            {para.map((flatSentence) => (
              <OriginalContent
                key={flatSentence.globalIdx}
                flatSentence={flatSentence}
                showWordOverlay={showWordOverlay}
              />
            ))}
          </p>
        ))}
      </div>
    );
  }

  // Side-by-side mode: two columns
  // Always show original text, show loading indicator on translation side when loading
  return (
    <div
      className="h-full overflow-auto"
      style={baseStyle}
    >
      <div className="grid gap-x-8" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {/* Left column - Original text (always visible) */}
        <div style={{ lineHeight: originalLineHeight }}>
          {paragraphs.map((para, paraIdx) => (
            <p key={paraIdx} className="mb-4">
              {para.map((flatSentence) => (
                <OriginalContent
                  key={flatSentence.globalIdx}
                  flatSentence={flatSentence}
                  showWordOverlay={showWordOverlay}
                />
              ))}
            </p>
          ))}
        </div>

        {/* Right column - Translation (with loading state) */}
        <div className="text-base-content/80" style={{ lineHeight: originalLineHeight }}>
          {isLoading ? (
            <div className="flex justify-center gap-2 text-base-content/50">
              <span className="loading loading-spinner loading-sm"></span>
              <span>Translating...</span>
            </div>
          ) : (
            paragraphs.map((para, paraIdx) => (
              <p key={paraIdx} className="mb-4">
                {para.map((flatSentence) => (
                  <TranslationContent
                    key={flatSentence.globalIdx}
                    flatSentence={flatSentence}
                  />
                ))}
              </p>
            ))
          )}
        </div>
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
});

// Render translation side content
const TranslationContent = React.memo(function TranslationContent({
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
});
