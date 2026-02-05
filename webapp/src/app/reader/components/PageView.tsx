'use client';

import React, { useRef } from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { useReaderStore } from '@/store/readerStore';
import AlignedSentence from './AlignedSentence';
import TranslationCover from './TranslationCover';
import TranslationPrompt from './TranslationPrompt';

interface PageViewProps {
  sentences: FlattenedSentence[];
  isLoading?: boolean;
  showTranslatePrompt?: boolean;
  onTranslate?: () => void;
}

export default function PageView({
  sentences,
  isLoading = false,
  showTranslatePrompt = false,
  onTranslate,
}: PageViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const { translationHidden, toggleTranslationHidden } = useReaderStore();
  const translationColRef = useRef<HTMLDivElement>(null);

  const baseStyle = {
    fontSize: `${fontSize}px`,
    fontFamily: FONT_FAMILIES[fontFamily],
  };

  // Show translate prompt if page needs translation
  if (showTranslatePrompt && !isLoading && onTranslate) {
    return (
      <div className="h-full" style={baseStyle}>
        <TranslationPrompt onTranslate={onTranslate} />
      </div>
    );
  }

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
          columnRef={translationColRef}
        />
      </div>

      <div className="grid gap-x-8" style={{ gridTemplateColumns: '1fr 1fr', lineHeight }}>
        {paragraphs.map((para, paraIdx) => (
          <React.Fragment key={paraIdx}>
            {/* Left cell - Original paragraph (always shown) */}
            <p className="mb-4">
              {para.map((flatSentence) => (
                <OriginalContent
                  key={flatSentence.globalIdx}
                  flatSentence={flatSentence}
                />
              ))}
            </p>
            {/* Right cell - Translation paragraph or skeleton loader */}
            <div ref={paraIdx === 0 ? translationColRef : undefined} className="mb-4 text-base-content/80">
              {isLoading ? (
                <div className="space-y-2">
                  {paraIdx === 0 && (
                    <span className="inline-flex items-center gap-2 text-base-content/50 text-sm mb-2">
                      <span className="loading loading-spinner loading-xs"></span>
                      <span>Translating...</span>
                    </span>
                  )}
                  {/* Skeleton lines that mimic paragraph text */}
                  <div className="space-y-1.5 animate-pulse">
                    <div className="h-[1em] bg-base-300/60 rounded w-full"></div>
                    <div className="h-[1em] bg-base-300/60 rounded w-[90%]"></div>
                    {paraIdx % 2 === 0 && (
                      <div className="h-[1em] bg-base-300/60 rounded w-[75%]"></div>
                    )}
                  </div>
                </div>
              ) : (
                <p>
                  {para.map((flatSentence) => (
                    <TranslationContent
                      key={flatSentence.globalIdx}
                      flatSentence={flatSentence}
                    />
                  ))}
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
}: {
  flatSentence: FlattenedSentence;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText } = flatSentence;

  if (!sentence) {
    return (
      <span className="text-base-content/70" data-sentence-idx={globalIdx}>
        {originalText || ''}{' '}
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
