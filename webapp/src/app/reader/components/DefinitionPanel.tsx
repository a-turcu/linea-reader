'use client';

import { useEffect, useCallback } from 'react';
import { useDefinitionStore } from '@/store/definitionStore';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { WordDefinition, ExpressionDefinition } from '@/types/definition';

const SHIMMER_WIDTHS = [85, 72, 90, 65, 78, 88, 70, 82];

function ShimmerBlock() {
  return (
    <div className="space-y-3 animate-pulse">
      {SHIMMER_WIDTHS.map((w, i) => (
        <div key={i} className="h-4 bg-base-300 rounded" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

/** Highlight occurrences of `word` in `text` (case-insensitive) */
function HighlightText({ text, word }: { text: string; word?: string }) {
  if (!word) return <>{text}</>;

  const regex = new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  const parts = text.split(regex);

  if (parts.length === 1) return <>{text}</>;

  return (
    <>
      {parts.map((part, i) =>
        regex.test(part) ? (
          <span key={i} className="font-semibold not-italic text-primary">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

function ExamplesSection({ examples, highlight }: { examples: { source: string; translation: string }[]; highlight?: string }) {
  if (examples.length === 0) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-2">
        Examples
      </h3>
      <ul className="space-y-3">
        {examples.map((ex, i) => (
          <li key={i}>
            <p className="italic text-base-content">
              <HighlightText text={ex.source} word={highlight} />
            </p>
            <p className="text-sm text-base-content/60 mt-0.5">{ex.translation}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WordContent({ definition, sourceText }: { definition: WordDefinition; sourceText?: string }) {
  return (
    <div className="space-y-5">
      {definition.partOfSpeech && (
        <span className="inline-block text-xs font-medium px-2 py-0.5 rounded bg-base-300 text-base-content/70 uppercase tracking-wide">
          {definition.partOfSpeech}
        </span>
      )}

      {definition.note && (
        <div className="bg-base-200 rounded-lg px-4 py-3 text-sm text-base-content/70">
          {definition.note}
        </div>
      )}

      <ExamplesSection examples={definition.examples} highlight={sourceText} />

      {definition.synonyms.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-2">
            Synonyms
          </h3>
          <p className="text-sm text-base-content/80">
            {definition.synonyms.join(' · ')}
          </p>
        </div>
      )}
    </div>
  );
}

function ExpressionContent({ definition, sourceText }: { definition: ExpressionDefinition; sourceText?: string }) {
  return (
    <div className="space-y-5">
      {definition.meaning && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-2">
            Meaning
          </h3>
          <p className="text-sm text-base-content/80">{definition.meaning}</p>
        </div>
      )}

      <ExamplesSection examples={definition.examples} highlight={sourceText} />

      {definition.similarExpressions.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-2">
            Similar in English
          </h3>
          <p className="text-sm text-base-content/80">
            {definition.similarExpressions.join(' · ')}
          </p>
        </div>
      )}
    </div>
  );
}

export default function DefinitionPanel() {
  const { isOpen, isLoading, error, definition, currentSourceText, lastRequest, closePanel, retryLastRequest } =
    useDefinitionStore();
  const reducedMotion = useReducedMotion();

  const transitionDuration = reducedMotion ? 'duration-0' : 'duration-200';

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePanel();
    },
    [closePanel]
  );

  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleKeyDown]);

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/30 transition-opacity ${transitionDuration} ease-in-out
          ${isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={closePanel}
      />

      {/* Panel */}
      <div
        className={`fixed top-0 right-0 h-full w-[360px] max-w-full z-50 bg-base-100 border-l border-base-300
          flex flex-col shadow-xl
          transition-transform ${transitionDuration} ease-in-out
          ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-base-300 shrink-0">
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-base-content truncate">
              {currentSourceText ?? ''}
            </h2>
            {lastRequest?.alignedText && (
              <p className="text-xs text-base-content/50 truncate">
                → {lastRequest.alignedText}
              </p>
            )}
          </div>
          <button
            className="btn btn-ghost btn-sm btn-square"
            onClick={closePanel}
            title="Close (Esc)"
            aria-label="Close definition panel"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Content area */}
        <div className="flex-1 overflow-y-auto px-4 py-5 relative">
          {/* Shimmer — shown while loading */}
          <div
            className={`transition-opacity ${transitionDuration} ease-in-out
              ${isLoading ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-x-4 top-5'}`}
          >
            <ShimmerBlock />
          </div>

          {/* Error state */}
          {error && !isLoading && (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm text-base-content/70">{error}</p>
              <button className="btn btn-sm btn-primary" onClick={retryLastRequest}>
                Try again
              </button>
            </div>
          )}

          {/* Definition content — crossfades in */}
          {definition && !error && (
            <div
              className={`transition-opacity ${transitionDuration} ease-in-out
                ${isLoading ? 'opacity-0' : 'opacity-100'}`}
            >
              {definition.type === 'word' ? (
                <WordContent definition={definition} sourceText={currentSourceText ?? undefined} />
              ) : (
                <ExpressionContent definition={definition} sourceText={currentSourceText ?? undefined} />
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
