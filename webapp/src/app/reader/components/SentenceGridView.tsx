'use client';

import type { FlattenedSentence } from '@/types/translation';
import SentenceRow from './SentenceRow';

interface SentenceGridViewProps {
  sentences: FlattenedSentence[];
  isTranslating: boolean;
  showWordOverlay: boolean;
}

export default function SentenceGridView({
  sentences,
  isTranslating,
  showWordOverlay,
}: SentenceGridViewProps) {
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

  return (
    <div className="grid grid-cols-2 gap-x-8">
      {sentences.map((flatSentence) => (
        <SentenceRow
          key={flatSentence.globalIdx}
          flatSentence={flatSentence}
          showWordOverlay={showWordOverlay}
        />
      ))}
    </div>
  );
}
