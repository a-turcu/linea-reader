'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { FiX, FiDownload } from 'react-icons/fi';
import type { PageBoundary } from '@/lib/pagination';

// Translation states for a page (must match Reader.tsx)
type PageTranslationState =
  | 'untranslated'
  | 'translating'
  | 'translated'
  | 'aligning'
  | 'complete'
  | 'partial';

interface TranslationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: number;
  pages: PageBoundary[];
  pageTranslationStates: Map<number, PageTranslationState>;
  onTranslateRange: (startPage: number, endPage: number) => Promise<void>;
}

// Preset options for quick selection
const PRESET_OPTIONS = [5, 10, 25, 50];

export default function TranslationModal({
  isOpen,
  onClose,
  currentPage,
  pages,
  pageTranslationStates,
  onTranslateRange,
}: TranslationModalProps) {
  const [selectedPreset, setSelectedPreset] = useState<number | 'custom'>(10);
  const [customEndPage, setCustomEndPage] = useState<number>(currentPage + 10);
  const [isTranslating, setIsTranslating] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef(false);

  // Calculate the end page based on selection
  const endPage = selectedPreset === 'custom'
    ? Math.min(customEndPage, pages.length - 1)
    : Math.min(currentPage + selectedPreset - 1, pages.length - 1);

  // Calculate statistics for the selected range
  const stats = (() => {
    const startIdx = currentPage;
    const endIdx = endPage + 1;

    let totalWords = 0;
    let untranslatedPages = 0;
    let translatedPages = 0;

    for (let i = startIdx; i < endIdx && i < pages.length; i++) {
      const page = pages[i];
      totalWords += page.wordCount;

      const state = pageTranslationStates.get(i);
      // Consider translated, aligning, and complete as "translated"
      if (state === 'translated' || state === 'aligning' || state === 'complete') {
        translatedPages++;
      } else {
        untranslatedPages++;
      }
    }

    const totalPages = endIdx - startIdx;
    // Estimate reading time at ~200 words per minute
    const readingMinutes = Math.ceil(totalWords / 200);

    return {
      totalPages,
      untranslatedPages,
      translatedPages,
      totalWords,
      readingMinutes,
    };
  })();

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedPreset(10);
      setCustomEndPage(Math.min(currentPage + 10, pages.length - 1));
      setIsTranslating(false);
      setProgress({ current: 0, total: 0 });
      setError(null);
      abortRef.current = false;
    }
  }, [isOpen, currentPage, pages.length]);

  const handleTranslate = useCallback(async () => {
    if (stats.untranslatedPages === 0) {
      onClose();
      return;
    }

    setIsTranslating(true);
    setError(null);
    setProgress({ current: 0, total: stats.untranslatedPages });
    abortRef.current = false;

    try {
      await onTranslateRange(currentPage, endPage);
      if (!abortRef.current) {
        onClose();
      }
    } catch (err) {
      if (!abortRef.current) {
        setError(err instanceof Error ? err.message : 'Translation failed');
      }
    } finally {
      setIsTranslating(false);
    }
  }, [currentPage, endPage, stats.untranslatedPages, onTranslateRange, onClose]);

  const handleCancel = useCallback(() => {
    if (isTranslating) {
      abortRef.current = true;
    }
    onClose();
  }, [isTranslating, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-base-100 rounded-lg shadow-xl w-full max-w-md mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-base-300">
          <h2 className="text-lg font-semibold">Translate Ahead</h2>
          <button
            className="btn btn-sm btn-ghost btn-circle"
            onClick={handleCancel}
            disabled={isTranslating}
          >
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Range selection */}
          <div>
            <label className="text-sm font-medium text-base-content/70 mb-2 block">
              Pages to translate
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_OPTIONS.map((n) => (
                <button
                  key={n}
                  className={`btn btn-sm ${
                    selectedPreset === n ? 'btn-primary' : 'btn-outline'
                  }`}
                  onClick={() => setSelectedPreset(n)}
                  disabled={isTranslating}
                >
                  Next {n}
                </button>
              ))}
              <button
                className={`btn btn-sm ${
                  selectedPreset === 'custom' ? 'btn-primary' : 'btn-outline'
                }`}
                onClick={() => setSelectedPreset('custom')}
                disabled={isTranslating}
              >
                Custom
              </button>
            </div>
          </div>

          {/* Custom range input */}
          {selectedPreset === 'custom' && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-base-content/70">
                Page {currentPage + 1} to
              </span>
              <input
                type="number"
                className="input input-sm input-bordered w-20"
                value={customEndPage + 1}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10) - 1;
                  if (!isNaN(val)) {
                    setCustomEndPage(Math.max(currentPage, Math.min(val, pages.length - 1)));
                  }
                }}
                min={currentPage + 1}
                max={pages.length}
                disabled={isTranslating}
              />
              <span className="text-sm text-base-content/70">
                of {pages.length}
              </span>
            </div>
          )}

          {/* Statistics preview */}
          <div className="bg-base-200 rounded-lg p-3 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-base-content/70">Range</span>
              <span>
                Pages {currentPage + 1} - {endPage + 1}
                <span className="text-base-content/50 ml-1">
                  ({stats.totalPages} pages)
                </span>
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-base-content/70">Words</span>
              <span>~{stats.totalWords.toLocaleString()} words</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-base-content/70">Reading time</span>
              <span>~{stats.readingMinutes} min</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-base-content/70">To translate</span>
              <span>
                {stats.untranslatedPages} pages
                {stats.translatedPages > 0 && (
                  <span className="text-success ml-1">
                    ({stats.translatedPages} already done)
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* Progress bar */}
          {isTranslating && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Translating...</span>
                <span>{progress.current} / {progress.total}</span>
              </div>
              <progress
                className="progress progress-primary w-full"
                value={progress.current}
                max={progress.total}
              />
            </div>
          )}

          {/* Error message */}
          {error && (
            <div className="alert alert-error">
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-base-300">
          <button
            className="btn btn-ghost"
            onClick={handleCancel}
          >
            {isTranslating ? 'Cancel' : 'Close'}
          </button>
          <button
            className={`btn btn-primary gap-2 ${isTranslating ? 'loading' : ''}`}
            onClick={handleTranslate}
            disabled={isTranslating || stats.untranslatedPages === 0}
          >
            {!isTranslating && <FiDownload className="w-4 h-4" />}
            {isTranslating
              ? 'Translating...'
              : stats.untranslatedPages === 0
              ? 'All translated'
              : `Translate ${stats.untranslatedPages} pages`}
          </button>
        </div>
      </div>
    </div>
  );
}
