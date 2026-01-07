'use client';

import type { Paragraph } from '@/types/book';
import type { ParagraphTranslation } from '@/types/translation';
import WordOverlay from './WordOverlay';

interface ParagraphRendererProps {
  paragraph: Paragraph;
  translation?: ParagraphTranslation;
  showWordOverlay: boolean;
  isTranslating: boolean;
  side: 'original' | 'translation';
}

export default function ParagraphRenderer({
  paragraph,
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

  // Show thought-for-thought translation (Azure)
  return (
    <p className="whitespace-pre-wrap leading-relaxed">
      {translation.sentences.map(s => s.azure).join(' ')}
    </p>
  );
}
