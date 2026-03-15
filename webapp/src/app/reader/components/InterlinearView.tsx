'use client';

import React from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { useReaderStore } from '@/store/readerStore';
import InterlinearSentence from './InterlinearSentence';
import ShimmerLines from './ShimmerLines';

/** Varying widths for skeleton translation placeholders */
const SKELETON_WIDTHS = ['w-full', 'w-[92%]', 'w-[78%]', 'w-[95%]', 'w-[85%]', 'w-[70%]'];

interface InterlinearViewProps {
  sentences: FlattenedSentence[];
  isLoading?: boolean;
  sourceLang?: string;
}

export default function InterlinearView({
  sentences,
  isLoading = false,
  sourceLang,
}: InterlinearViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const { translationHidden } = useReaderStore();

  const baseStyle = {
    fontSize: `${fontSize}px`,
    lineHeight,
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
    <div className="h-full" style={baseStyle}>
      {isLoading ? (
        <ShimmerLines paragraphCount={8} linesPerParagraph={3} />
      ) : (
        paragraphs.map((para, paraIdx) => (
          <div key={paraIdx} className="mb-6">
            {para.map((flatSentence) => (
              <SentenceContent
                key={flatSentence.globalIdx}
                flatSentence={flatSentence}
                translationHidden={translationHidden}
                sourceLang={sourceLang}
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
  sourceLang,
}: {
  flatSentence: FlattenedSentence;
  translationHidden: boolean;
  sourceLang?: string;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText } = flatSentence;

  if (!sentence) {
    // Split paragraph into approximate sentences for interleaved display
    const chunks = splitIntoSentences(originalText || '');
    return (
      <div data-sentence-idx={globalIdx}>
        {chunks.map((chunk, i) => {
          const widthClass = SKELETON_WIDTHS[(i * 2) % SKELETON_WIDTHS.length];
          return (
            <div key={i} className="mb-1">
              <div>{chunk}</div>
              <div className={`h-[0.7em] bg-base-300/50 rounded mt-1 ${widthClass}`} />
            </div>
          );
        })}
      </div>
    );
  }

  // When translation hidden, show interlinear with blurred T4T
  if (translationHidden) {
    return (
      <div className="mb-1" data-sentence-idx={globalIdx}>
        <InterlinearSentence
          sentence={sentence}
          paragraphIdx={paragraphIdx}
          sentenceIdx={localSentenceIdx}
          blurred
          sourceLang={sourceLang}
        />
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
        sourceLang={sourceLang}
      />
    </div>
  );
});

/** Split text into approximate sentences for untranslated interlinear display. */
function splitIntoSentences(text: string): string[] {
  if (!text) return [''];
  // Split on sentence-ending punctuation followed by a space or end of string
  const parts = text.split(/(?<=[.!?])\s+/);
  return parts.filter(s => s.length > 0);
}
