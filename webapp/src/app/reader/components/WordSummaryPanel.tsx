'use client';

import { useCallback, useMemo } from 'react';
import { X, MousePointerClick, ScanEye } from 'lucide-react';
import { useVocabularyStore } from '@/store/vocabularyStore';
import type { VocabEntry } from '@/types/vocabulary';

interface WordSummaryPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

function WordCard({ entry }: { entry: VocabEntry }) {
  // Determine if this was a hover-only entry (no lookups this session)
  const wasLookedUp = entry.lookupCount > 0 && entry.lastLookup != null;
  const translation = entry.lastTranslation;

  return (
    <div className="py-2 border-b border-base-300 last:border-b-0">
      <div className="flex items-center gap-2">
        <span className="font-medium text-base-content">{entry.surfaceForm}</span>
        {translation && (
          <span className="text-sm text-base-content/60">{translation}</span>
        )}
        <span className="ml-auto flex-shrink-0" title={wasLookedUp ? 'Looked up' : 'Hovered'}>
          {wasLookedUp
            ? <MousePointerClick className="w-3 h-3 text-base-content/30" />
            : <ScanEye className="w-3 h-3 text-base-content/30" />
          }
        </span>
      </div>
      {entry.type === 'expression' && (
        <span className="badge badge-xs badge-outline mt-1">expr</span>
      )}
    </div>
  );
}

export default function WordSummaryPanel({ isOpen, onClose }: WordSummaryPanelProps) {
  const lookedUpThisSession = useVocabularyStore(s => s.lookedUpThisSession);
  const newWordsCount = lookedUpThisSession.size;
  const newWords = useMemo(() =>
    Array.from(lookedUpThisSession.values())
      .sort((a, b) => b.lastSeen - a.lastSeen),
    [lookedUpThisSession]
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
            Looked up ({newWordsCount})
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
              Click or hover on words while reading to track them here.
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
