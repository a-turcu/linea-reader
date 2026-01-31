'use client';

import React from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { useReaderStore } from '@/store/readerStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';
import TranslationCover from './TranslationCover';

interface PageViewProps {
  sentences: FlattenedSentence[];
  showWordOverlay: boolean;
  isLoading?: boolean;
}

export default function PageView({
  sentences,
  showWordOverlay,
  isLoading = false,
}: PageViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const { translationHidden, toggleTranslationHidden } = useReaderStore();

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

  // Side-by-side mode: grid with aligned paragraph rows
  return (
    <div
      className="h-full overflow-auto"
      style={baseStyle}
    >
      {/* Translation cover for self-testing - rendered above the grid */}
      <div className="relative">
        <TranslationCover
          isVisible={translationHidden && !isLoading}
          onReveal={toggleTranslationHidden}
        />
      </div>

      <div className="grid gap-x-8" style={{ gridTemplateColumns: '1fr 1fr', lineHeight: originalLineHeight }}>
        {isLoading ? (
          <>
            {/* Empty left cell */}
            <div></div>
            {/* Loading indicator in right cell */}
            <div className="flex justify-center gap-2 text-base-content/50">
              <span className="loading loading-spinner loading-sm"></span>
              <span>Translating...</span>
            </div>
          </>
        ) : (
          paragraphs.map((para, paraIdx) => (
            <React.Fragment key={paraIdx}>
              {/* Left cell - Original paragraph */}
              <p className="mb-4">
                {para.map((flatSentence) => (
                  <OriginalContent
                    key={flatSentence.globalIdx}
                    flatSentence={flatSentence}
                    showWordOverlay={showWordOverlay}
                  />
                ))}
              </p>
              {/* Right cell - Translation paragraph */}
              <p className="mb-4 text-base-content/80">
                {para.map((flatSentence) => (
                  <TranslationContent
                    key={flatSentence.globalIdx}
                    flatSentence={flatSentence}
                  />
                ))}
              </p>
            </React.Fragment>
          ))
        )}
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
