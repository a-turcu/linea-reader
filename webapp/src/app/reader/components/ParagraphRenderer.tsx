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
  side: 'original' | 'translation';
}

export default function ParagraphRenderer({
  paragraph,
  paragraphIdx,
  translation,
  showWordOverlay,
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

  // Translation side - no translation yet shows nothing (loading handled by ColumnView)
  if (!translation) {
    return null;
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
