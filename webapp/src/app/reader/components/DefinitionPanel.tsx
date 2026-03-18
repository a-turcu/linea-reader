'use client';

import { useEffect, useCallback, useRef } from 'react';
import { useDefinitionStore } from '@/store/definitionStore';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { WordDefinition, ExpressionDefinition } from '@/types/definition';

function ShimmerBlock() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Part of speech badge */}
      <div className="h-5 w-16 bg-base-300 rounded-full" />
      {/* Note block */}
      <div className="space-y-2">
        <div className="h-5 bg-base-300 rounded w-[90%]" />
        <div className="h-5 bg-base-300 rounded w-[70%]" />
      </div>
      {/* Examples header */}
      <div className="h-4 w-20 bg-base-300 rounded" />
      {/* Example 1 */}
      <div className="space-y-1.5">
        <div className="h-5 bg-base-300 rounded w-[85%]" />
        <div className="h-4 bg-base-300 rounded w-[65%]" />
      </div>
      {/* Example 2 */}
      <div className="space-y-1.5">
        <div className="h-5 bg-base-300 rounded w-[78%]" />
        <div className="h-4 bg-base-300 rounded w-[60%]" />
      </div>
      {/* Synonyms */}
      <div className="h-4 w-24 bg-base-300 rounded" />
      <div className="h-5 bg-base-300 rounded w-[50%]" />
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

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-semibold uppercase tracking-wider text-base-content/40 mb-3">
      {children}
    </h3>
  );
}

function ExamplesSection({ examples, highlight }: { examples: { source: string; translation: string }[]; highlight?: string }) {
  if (examples.length === 0) return null;
  return (
    <div>
      <SectionLabel>Examples</SectionLabel>
      <ul className="space-y-4">
        {examples.map((ex, i) => (
          <li key={i}>
            <p className="italic text-base text-base-content leading-relaxed">
              <HighlightText text={ex.source} word={highlight} />
            </p>
            <p className="text-sm text-base-content/60 mt-1 leading-relaxed">{ex.translation}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WordContent({ definition, sourceText }: { definition: WordDefinition; sourceText?: string }) {
  return (
    <div className="space-y-6">
      {definition.partOfSpeech && (
        <span className="inline-block text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary uppercase tracking-wider">
          {definition.partOfSpeech}
        </span>
      )}

      {definition.note && (
        <div className="bg-base-200/70 rounded-xl px-4 py-3.5 text-base text-base-content/80 leading-relaxed">
          {definition.note}
        </div>
      )}

      <ExamplesSection examples={definition.examples} highlight={sourceText} />

      {definition.synonyms.length > 0 && (
        <div>
          <SectionLabel>Synonyms</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {definition.synonyms.map((s, i) => (
              <span key={i} className="text-sm px-2.5 py-1 rounded-full bg-base-200 text-base-content/80">
                {s}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ExpressionContent({ definition, sourceText }: { definition: ExpressionDefinition; sourceText?: string }) {
  return (
    <div className="space-y-6">
      {definition.meaning && (
        <div>
          <SectionLabel>Meaning</SectionLabel>
          <p className="text-base text-base-content/90 leading-relaxed">{definition.meaning}</p>
        </div>
      )}

      <ExamplesSection examples={definition.examples} highlight={sourceText} />

      {definition.similarExpressions.length > 0 && (
        <div>
          <SectionLabel>Similar in English</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {definition.similarExpressions.map((s, i) => (
              <span key={i} className="text-sm px-2.5 py-1 rounded-full bg-base-200 text-base-content/80">
                {s}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DefinitionPanel() {
  const { isOpen, isLoading, error, definition, currentSourceText, lastRequest, closePanel, retryLastRequest } =
    useDefinitionStore();
  const reducedMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);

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

  // Close panel when clicking outside it (word clicks will re-open with new content)
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        closePanel();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, closePanel]);

  // Derive the display title (lemma/canonical form when available)
  const displayTitle = definition && !error && !isLoading
    ? (definition.type === 'word' ? definition.lemma : definition.canonicalForm) ?? currentSourceText ?? ''
    : currentSourceText ?? '';

  return (
      <div
        ref={panelRef}
        className={`fixed top-0 right-0 h-full w-[380px] max-w-full z-50 bg-base-100 border-l border-base-300
          flex flex-col shadow-xl
          transition-transform ${transitionDuration} ease-in-out
          ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-base-300 shrink-0">
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-bold text-base-content truncate">
              {displayTitle}
            </h2>
            {(lastRequest?.alignedText || (definition?.type === 'word' && definition.translation)) && (
              <p className="text-sm text-base-content/50 truncate mt-0.5">
                {currentSourceText} &rarr; {lastRequest?.alignedText ?? (definition?.type === 'word' ? definition.translation : '')}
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
              className="w-5 h-5"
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
        <div className="flex-1 overflow-y-auto px-5 py-6 relative">
          {/* Shimmer — shown while loading */}
          <div
            className={`transition-opacity ${transitionDuration} ease-in-out
              ${isLoading ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-x-5 top-6'}`}
          >
            <ShimmerBlock />
          </div>

          {/* Error state */}
          {error && !isLoading && (
            <div className="flex flex-col items-center gap-4 py-12 text-center">
              <p className="text-base text-base-content/70">{error}</p>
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
  );
}
