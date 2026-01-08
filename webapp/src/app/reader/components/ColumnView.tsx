'use client';

import type { Paragraph } from '@/types/book';
import type { ParagraphTranslation } from '@/types/translation';
import ParagraphRenderer from './ParagraphRenderer';

interface ColumnViewProps {
  paragraphs: Paragraph[];
  translations: Map<number, ParagraphTranslation>;
  isTranslating: boolean;
  showWordOverlay: boolean;
  side: 'original' | 'translation';
}

export default function ColumnView({
  paragraphs,
  translations,
  isTranslating,
  showWordOverlay,
  side,
}: ColumnViewProps) {
  // Show single loading indicator for translation side when translating
  if (side === 'translation' && isTranslating && translations.size === 0) {
    return (
      <div className="flex items-center justify-center py-12 gap-3 text-base-content/60">
        <span className="loading loading-spinner loading-md"></span>
        <span>Translating document...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {paragraphs.map((paragraph, idx) => (
        <div key={idx} data-paragraph-index={idx}>
          <ParagraphRenderer
            paragraph={paragraph}
            paragraphIdx={idx}
            translation={translations.get(idx)}
            showWordOverlay={showWordOverlay}
            side={side}
          />
        </div>
      ))}
    </div>
  );
}
