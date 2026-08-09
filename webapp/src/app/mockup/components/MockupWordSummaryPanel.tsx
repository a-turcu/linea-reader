'use client';

import { useCallback } from 'react';
import { X } from 'lucide-react';

export interface MockVocabEntry {
  surfaceForm: string;
  lastTranslation?: string;
  type: 'word' | 'expression';
  lastSeen: number;
}

interface MockupWordSummaryPanelProps {
  entries: MockVocabEntry[];
  isOpen: boolean;
  onClose: () => void;
}

export default function MockupWordSummaryPanel({
  entries,
  isOpen,
  onClose,
}: MockupWordSummaryPanelProps) {
  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      onClick={handleBackdropClick}
    >
      <div className="absolute inset-0 bg-black/20" />

      <div className="relative w-80 max-w-[85vw] h-full bg-base-100 shadow-xl flex flex-col">
        <div className="px-4 py-3 flex items-center justify-between border-b border-base-300">
          <h2 className="text-sm font-semibold">
            Looked up ({entries.length})
          </h2>
          <button
            onClick={onClose}
            className="btn btn-ghost btn-xs btn-square"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-2">
          {entries.length === 0 ? (
            <p className="text-sm text-base-content/50 py-4 text-center">
              Click or hover on words while reading to track them here.
            </p>
          ) : (
            entries.map((entry, i) => (
              <div key={i} className="py-2 border-b border-base-300 last:border-b-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-base-content">{entry.surfaceForm}</span>
                  {entry.lastTranslation && (
                    <span className="text-sm text-base-content/60">{entry.lastTranslation}</span>
                  )}
                </div>
                {entry.type === 'expression' && (
                  <span className="badge badge-xs badge-outline mt-1">expr</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
