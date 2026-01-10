'use client';

import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';

interface SentenceGridViewProps {
  sentences: FlattenedSentence[];
  isTranslating: boolean;
  showWordOverlay: boolean;
  viewMode: 'side-by-side' | 'overlay' | 'original-only';
}

export default function SentenceGridView({
  sentences,
  isTranslating,
  showWordOverlay,
  viewMode,
}: SentenceGridViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();

  // Show loading indicator when translating and no sentences yet
  if (isTranslating && sentences.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 gap-3 text-base-content/60">
        <span className="loading loading-spinner loading-md"></span>
        <span>Translating document...</span>
      </div>
    );
  }

  if (sentences.length === 0) {
    return null;
  }

  // Original column always uses larger line height to accommodate word overlay without layout shift
  const originalLineHeight = Math.max(lineHeight, wordOverlayConfig.minLineHeight);

  const baseStyle = {
    fontSize: `${fontSize}px`,
    fontFamily: FONT_FAMILIES[fontFamily],
  };

  // Original-only mode: single column
  if (viewMode === 'original-only') {
    return (
      <div style={{ ...baseStyle, lineHeight: originalLineHeight }}>
        {sentences.map((flatSentence) => (
          <OriginalContent
            key={flatSentence.globalIdx}
            flatSentence={flatSentence}
            showWordOverlay={showWordOverlay}
          />
        ))}
      </div>
    );
  }

  // Side-by-side: two independent flowing columns
  return (
    <div className="flex gap-8" style={baseStyle}>
      {/* Left column - Original text (always uses larger line height for word overlay) */}
      <div className="flex-1" style={{ lineHeight: originalLineHeight }}>
        {sentences.map((flatSentence) => (
          <OriginalContent
            key={flatSentence.globalIdx}
            flatSentence={flatSentence}
            showWordOverlay={showWordOverlay}
          />
        ))}
      </div>

      {/* Right column - Translation (uses normal line height) */}
      <div className="flex-1 text-base-content/80" style={{ lineHeight }}>
        {sentences.map((flatSentence) => (
          <TranslationContent
            key={flatSentence.globalIdx}
            flatSentence={flatSentence}
          />
        ))}
      </div>
    </div>
  );
}

// Render original side content
function OriginalContent({
  flatSentence,
  showWordOverlay,
}: {
  flatSentence: FlattenedSentence;
  showWordOverlay: boolean;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText, isFirstInParagraph } = flatSentence;
  const paragraphBreakClass = isFirstInParagraph && globalIdx > 0 ? 'mt-6' : '';

  if (!sentence) {
    return (
      <span className={`text-base-content/70 ${paragraphBreakClass}`} data-sentence-idx={globalIdx}>
        {originalText || ''}{' '}
      </span>
    );
  }

  if (showWordOverlay) {
    return (
      <span className={paragraphBreakClass} data-sentence-idx={globalIdx}>
        <WordOverlay
          sentence={sentence}
          paragraphIdx={paragraphIdx}
          sentenceIdx={localSentenceIdx}
        />{' '}
      </span>
    );
  }

  return (
    <span className={paragraphBreakClass} data-sentence-idx={globalIdx}>
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="original"
      />{' '}
    </span>
  );
}

// Render translation side content
function TranslationContent({
  flatSentence,
}: {
  flatSentence: FlattenedSentence;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, isFirstInParagraph } = flatSentence;
  const paragraphBreakClass = isFirstInParagraph && globalIdx > 0 ? 'mt-6' : '';

  if (!sentence) {
    return (
      <span className={`text-base-content/40 italic ${paragraphBreakClass}`} data-sentence-idx={globalIdx}>
        ...{' '}
      </span>
    );
  }

  return (
    <span className={paragraphBreakClass} data-sentence-idx={globalIdx}>
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="translation"
      />{' '}
    </span>
  );
}
