'use client';

import React from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { useReaderStore } from '@/store/readerStore';
import InterlinearSentence from './InterlinearSentence';

interface InterlinearViewProps {
  sentences: FlattenedSentence[];
  isLoading?: boolean;
}

export default function InterlinearView({
  sentences,
  isLoading = false,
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
    <div className="h-full overflow-auto" style={baseStyle}>
      {isLoading ? (
        <div className="animate-pulse space-y-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-[1em] bg-base-300/50 rounded w-[95%]" />
              <div className="h-[0.7em] bg-base-300/30 rounded w-[85%]" />
              <div className="h-[1em] bg-base-300/50 rounded w-[90%]" />
              <div className="h-[0.7em] bg-base-300/30 rounded w-[80%]" />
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
    // Split paragraph into approximate sentences for interleaved display
    const chunks = splitIntoSentences(originalText || '');
    return (
      <div data-sentence-idx={globalIdx}>
        {chunks.map((chunk, i) => (
          <div key={i} className="mb-1">
            <div>{chunk}</div>
            <div
              className="h-[0.7em] bg-base-300/40 rounded mt-0.5"
              style={{ width: `${75 + ((i * 17) % 20)}%`, fontSize: '0.7em' }}
            />
          </div>
        ))}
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
