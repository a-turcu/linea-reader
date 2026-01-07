'use client';

import type { Paragraph } from '@/types/book';
import type { ParagraphTranslation } from '@/types/translation';
import ParagraphRenderer from './ParagraphRenderer';

interface ColumnViewProps {
  paragraphs: Paragraph[];
  translations: Map<number, ParagraphTranslation>;
  pendingIndices: Set<number>;
  showWordOverlay: boolean;
  side: 'original' | 'translation';
  onParagraphClick?: (index: number) => void;
}

export default function ColumnView({
  paragraphs,
  translations,
  pendingIndices,
  showWordOverlay,
  side,
  onParagraphClick
}: ColumnViewProps) {
  return (
    <div className="space-y-6">
      {paragraphs.map((paragraph, idx) => (
        <div
          key={idx}
          data-paragraph-index={idx}
          className={`${onParagraphClick ? 'cursor-pointer hover:bg-base-200/50 rounded-lg p-2 -m-2 transition-colors' : ''}`}
          onClick={() => onParagraphClick?.(idx)}
        >
          <ParagraphRenderer
            paragraph={paragraph}
            paragraphIdx={idx}
            translation={translations.get(idx)}
            showWordOverlay={showWordOverlay}
            isTranslating={pendingIndices.has(idx)}
            side={side}
          />
        </div>
      ))}
    </div>
  );
}
