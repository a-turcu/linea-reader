'use client';

import React from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { useReaderStore } from '@/store/readerStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';

interface InterlinearViewProps {
  sentences: FlattenedSentence[];
  showWordOverlay: boolean;
  isLoading?: boolean;
}

export default function InterlinearView({
  sentences,
  showWordOverlay,
  isLoading = false,
}: InterlinearViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const { translationHidden } = useReaderStore();

  const originalLineHeight = Math.max(lineHeight, wordOverlayConfig.minLineHeight);

  const baseStyle = {
    fontSize: `${fontSize}px`,
    fontFamily: FONT_FAMILIES[fontFamily],
  };

  if (sentences.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-base-content/60">
        No content
      </div>
    );
  }

  const paragraphs = groupByParagraph(sentences);

  return (
    <div className="h-full overflow-auto" style={baseStyle}>
      {isLoading ? (
        <div className="flex justify-center gap-2 text-base-content/50">
          <span className="loading loading-spinner loading-sm"></span>
          <span>Translating...</span>
        </div>
      ) : (
        paragraphs.map((para, paraIdx) => (
          <div key={paraIdx} className="mb-8">
            {para.map((flatSentence) => (
              <div key={flatSentence.globalIdx} className="mb-6">
                {/* Source sentence */}
                <div style={{ lineHeight: originalLineHeight }}>
                  <OriginalContent
                    flatSentence={flatSentence}
                    showWordOverlay={showWordOverlay}
                  />
                </div>

                {/* T4T translation below source */}
                {!translationHidden && (
                  <div
                    className="text-base-content/50 mt-1"
                    style={{ fontSize: '0.75em', lineHeight: originalLineHeight }}
                  >
                    <TranslationContent flatSentence={flatSentence} />
                  </div>
                )}
              </div>
            ))}
          </div>
        ))
      )}
    </div>
  );
}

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
