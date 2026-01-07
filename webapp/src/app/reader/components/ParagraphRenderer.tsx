'use client';

import type { Paragraph } from '@/types/book';
import type { ParagraphTranslation } from '@/types/translation';
import WordOverlay from './WordOverlay';
import AlignedSentence from './AlignedSentence';

interface ParagraphRendererProps {
  paragraph: Paragraph;
  paragraphIdx: number;
  translation?: ParagraphTranslation;
  showWordOverlay: boolean;
  isTranslating: boolean;
  side: 'original' | 'translation';
}

export default function ParagraphRenderer({
  paragraph,
  paragraphIdx,
  translation,
  showWordOverlay,
  isTranslating,
  side
}: ParagraphRendererProps) {
  // Original side
  if (side === 'original') {
    if (showWordOverlay && translation) {
      return (
        <div className="p-4 bg-base-200/50 rounded-lg">
          <WordOverlay sentences={translation.sentences} />
        </div>
      );
    }

    // If we have translation, render with alignment highlighting
    if (translation) {
      return (
        <p className="leading-relaxed">
          {translation.sentences.map((sentence, idx) => (
            <span key={idx}>
              <AlignedSentence
                sentence={sentence}
                paragraphIdx={paragraphIdx}
                sentenceIdx={idx}
                side="original"
              />
              {idx < translation.sentences.length - 1 && ' '}
            </span>
          ))}
        </p>
      );
    }

    // No translation yet, render plain text
    return (
      <p className="whitespace-pre-wrap leading-relaxed">
        {paragraph.originalText}
      </p>
    );
  }

  // Translation side
  if (isTranslating) {
    return (
      <div className="flex items-center gap-2 text-base-content/60">
        <span className="loading loading-dots loading-sm"></span>
        <span>Translating...</span>
      </div>
    );
  }

  if (!translation) {
    return (
      <p className="text-base-content/40 italic">
        Click to translate
      </p>
    );
  }

  // Show thought-for-thought translation (Azure) with alignment highlighting
  return (
    <p className="leading-relaxed">
      {translation.sentences.map((sentence, idx) => (
        <span key={idx}>
          <AlignedSentence
            sentence={sentence}
            paragraphIdx={paragraphIdx}
            sentenceIdx={idx}
            side="translation"
          />
          {idx < translation.sentences.length - 1 && ' '}
        </span>
      ))}
    </p>
  );
}
