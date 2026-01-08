'use client';

import type { FlattenedSentence } from '@/types/translation';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';

interface SentenceRowProps {
  flatSentence: FlattenedSentence;
  showWordOverlay: boolean;
  viewMode: 'side-by-side' | 'overlay' | 'original-only';
}

export default function SentenceRow({
  flatSentence,
  showWordOverlay,
  viewMode,
}: SentenceRowProps) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText, isFirstInParagraph } = flatSentence;

  // Add extra spacing for paragraph breaks
  const paragraphBreakClass = isFirstInParagraph && globalIdx > 0 ? 'mt-6' : '';

  // Original side (left column)
  const renderOriginal = () => {
    if (!sentence) {
      // No translation yet - show plain original text
      return (
        <span className="text-base-content/70">
          {originalText || ''}
        </span>
      );
    }

    if (showWordOverlay) {
      // W-key mode: show word-by-word overlay
      return (
        <div className="bg-base-200/50 rounded-lg p-2 -mx-2">
          <WordOverlay
            sentence={sentence}
            paragraphIdx={paragraphIdx}
            sentenceIdx={localSentenceIdx}
          />
        </div>
      );
    }

    // Normal mode: show with alignment highlighting
    return (
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="original"
      />
    );
  };

  // Translation side (right column)
  const renderTranslation = () => {
    if (!sentence) {
      // No translation yet - show loading placeholder
      return (
        <span className="text-base-content/40 italic">
          ...
        </span>
      );
    }

    return (
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="translation"
      />
    );
  };

  // Return fragment with grid cells based on view mode
  if (viewMode === 'original-only') {
    return (
      <div className={`leading-relaxed ${paragraphBreakClass}`} data-sentence-idx={globalIdx}>
        {renderOriginal()}
      </div>
    );
  }

  return (
    <>
      <div className={`leading-relaxed ${paragraphBreakClass}`} data-sentence-idx={globalIdx}>
        {renderOriginal()}
      </div>
      <div className={`leading-relaxed text-base-content/80 ${paragraphBreakClass}`} data-sentence-idx={globalIdx}>
        {renderTranslation()}
      </div>
    </>
  );
}
