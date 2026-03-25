'use client';

import { useCallback, useMemo } from 'react';
import { X } from 'lucide-react';
import { useVocabularyStore } from '@/store/vocabularyStore';
import type { VocabEntry } from '@/types/vocabulary';

interface WordSummaryPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

function WordCard({ entry }: { entry: VocabEntry }) {
  return (
    <div className="py-2 border-b border-base-300 last:border-b-0">
      <div className="flex items-baseline gap-2">
        <span className="font-medium text-base-content">{entry.surfaceForm}</span>
        {entry.lemma && entry.lemma !== entry.surfaceForm && (
          <span className="text-xs text-base-content/50">({entry.lemma})</span>
        )}
        {entry.type === 'expression' && (
          <span className="badge badge-xs badge-outline">expr</span>
        )}
      </div>
      {entry.lastContext && (
        <p className="text-xs text-base-content/60 mt-1 line-clamp-2 italic">
          {entry.lastContext}
        </p>
      )}
    </div>
  );
}

export default function WordSummaryPanel({ isOpen, onClose }: WordSummaryPanelProps) {
  const newWordsThisSession = useVocabularyStore(s => s.newWordsThisSession);
  const newWordsCount = newWordsThisSession.size;
  const newWords = useMemo(() =>
    Array.from(newWordsThisSession.values())
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 10),
    [newWordsThisSession]
  );

  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      onClick={handleBackdropClick}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/20" />

      {/* Panel */}
      <div className="relative w-80 max-w-[85vw] h-full bg-base-100 shadow-xl
        animate-in slide-in-from-right duration-200 overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-base-100 border-b border-base-300 px-4 py-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            New words ({newWordsCount})
          </h2>
          <button
            onClick={onClose}
            className="btn btn-ghost btn-xs btn-square"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Word list */}
        <div className="px-4 py-2">
          {newWords.length === 0 ? (
            <p className="text-sm text-base-content/50 py-4 text-center">
              No new words yet. Keep reading!
            </p>
          ) : (
            newWords.map((entry) => (
              <WordCard key={`${entry.surfaceForm}_${entry.language}`} entry={entry} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
