'use client';

import React from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { useReaderStore } from '@/store/readerStore';
import AlignedSentence from './AlignedSentence';
import InterlinearSentence from './InterlinearSentence';
import TranslationPrompt from './TranslationPrompt';

interface InterlinearViewProps {
  sentences: FlattenedSentence[];
  isLoading?: boolean;
  showTranslatePrompt?: boolean;
  onTranslate?: () => void;
}

export default function InterlinearView({
  sentences,
  isLoading = false,
  showTranslatePrompt = false,
  onTranslate,
}: InterlinearViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const { translationHidden } = useReaderStore();

  const baseStyle = {
    fontSize: `${fontSize}px`,
    lineHeight,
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
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-base-content/50 mb-2">
            <span className="loading loading-spinner loading-xs"></span>
            <span>Translating...</span>
          </div>
          {/* Skeleton paragraphs */}
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 animate-pulse">
              <div className="h-[1em] bg-base-300/60 rounded w-full"></div>
              <div className="h-[0.85em] bg-primary/10 rounded w-[95%]"></div>
              <div className="h-[1em] bg-base-300/60 rounded w-[88%]"></div>
              <div className="h-[0.85em] bg-primary/10 rounded w-[80%]"></div>
              {i < 2 && <div className="h-[1em] bg-base-300/60 rounded w-[70%]"></div>}
            </div>
          ))}
        </div>
      ) : (
        paragraphs.map((para, paraIdx) => (
          <div key={paraIdx} className="mb-6">
            {para.map((flatSentence) => (
              <SentenceContent
                key={flatSentence.globalIdx}
                flatSentence={flatSentence}
                translationHidden={translationHidden}
              />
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

const SentenceContent = React.memo(function SentenceContent({
  flatSentence,
  translationHidden,
}: {
  flatSentence: FlattenedSentence;
  translationHidden: boolean;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText } = flatSentence;

  if (!sentence) {
    return (
      <div className="mb-1" data-sentence-idx={globalIdx}>
        <span className="text-base-content/70">{originalText || ''} </span>
      </div>
    );
  }

  // When translation hidden, show plain hoverable source text
  if (translationHidden) {
    return (
      <div className="mb-1" data-sentence-idx={globalIdx}>
        <AlignedSentence
          sentence={sentence}
          paragraphIdx={paragraphIdx}
          sentenceIdx={localSentenceIdx}
          side="original"
        />{' '}
      </div>
    );
  }

  // Interleaved: source lines alternating with T4T lines
  return (
    <div className="mb-1" data-sentence-idx={globalIdx}>
      <InterlinearSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
      />
    </div>
  );
});
