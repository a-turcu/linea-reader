'use client';

import React from 'react';
import type { FlattenedSentence } from '@/types/translation';
import type { ElementType } from '@/types/book';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { shouldTranslateElement } from '@/lib/translationFilter';
import { useReaderStore } from '@/store/readerStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';
import TranslationCover from './TranslationCover';

// Grouped paragraph info with element type
interface ParagraphGroup {
  sentences: FlattenedSentence[];
  elementType?: ElementType;
  headingLevel?: number;
}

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

  // Side-by-side mode: two columns
  return (
    <div
      className="h-full overflow-auto"
      style={baseStyle}
    >
      <div className="grid gap-x-8" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {/* Left column - Original text (always visible) */}
        <div style={{ lineHeight: originalLineHeight }}>
          {paragraphs.map((para, paraIdx) => (
            <p key={paraIdx} className={getElementClasses(para.elementType, para.headingLevel)}>
              {para.sentences.map((flatSentence) => (
                <OriginalContent
                  key={flatSentence.globalIdx}
                  flatSentence={flatSentence}
                  showWordOverlay={showWordOverlay}
                />
              ))}
            </p>
          ))}
        </div>

        {/* Right column - Translation (with loading state and cover) */}
        <div className="relative text-base-content/80" style={{ lineHeight: originalLineHeight }}>
          {/* Translation cover for self-testing - rendered first for proper stacking */}
          <TranslationCover
            isVisible={translationHidden && !isLoading}
            onReveal={toggleTranslationHidden}
          />

          {isLoading ? (
            <div className="flex justify-center gap-2 text-base-content/50">
              <span className="loading loading-spinner loading-sm"></span>
              <span>Translating...</span>
            </div>
          ) : (
            paragraphs.map((para, paraIdx) => (
              <p key={paraIdx} className={getElementClasses(para.elementType, para.headingLevel)}>
                {para.sentences.map((flatSentence) => (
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

// Group sentences by paragraph index with element type info
function groupByParagraph(sentences: FlattenedSentence[]): ParagraphGroup[] {
  const paragraphs: ParagraphGroup[] = [];
  let currentGroup: ParagraphGroup | null = null;
  let currentParaIdx = -1;

  for (const sentence of sentences) {
    if (sentence.paragraphIdx !== currentParaIdx) {
      if (currentGroup && currentGroup.sentences.length > 0) {
        paragraphs.push(currentGroup);
      }
      currentGroup = {
        sentences: [sentence],
        elementType: sentence.elementType,
        headingLevel: sentence.headingLevel,
      };
      currentParaIdx = sentence.paragraphIdx;
    } else {
      currentGroup?.sentences.push(sentence);
    }
  }

  if (currentGroup && currentGroup.sentences.length > 0) {
    paragraphs.push(currentGroup);
  }

  return paragraphs;
}

// Get CSS classes for element type
function getElementClasses(elementType?: ElementType, headingLevel?: number): string {
  if (elementType === 'heading' || elementType === 'title') {
    const level = headingLevel || 1;
    switch (level) {
      case 1:
        return 'text-2xl font-bold mb-6 mt-4';
      case 2:
        return 'text-xl font-semibold mb-4 mt-3';
      case 3:
        return 'text-lg font-medium mb-3 mt-2';
      case 4:
        return 'text-base font-medium mb-2 mt-2';
      default:
        return 'text-base font-medium mb-2';
    }
  }
  if (elementType === 'blockquote') {
    return 'mb-4 pl-4 border-l-4 border-base-300 italic';
  }
  if (elementType === 'list-item') {
    return 'mb-2 pl-4';
  }
  if (elementType === 'metadata') {
    return 'mb-4 text-base-content/60 italic text-sm';
  }
  // Default paragraph styling
  return 'mb-4';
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
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText, elementType } = flatSentence;

  // Non-translatable elements: show empty space instead of "..."
  // This keeps the layout aligned without showing a loading placeholder
  if (!shouldTranslateElement(elementType, originalText || sentence?.original || '')) {
    return <span data-sentence-idx={globalIdx}>&nbsp;</span>;
  }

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
