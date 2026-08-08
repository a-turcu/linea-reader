'use client';

import type { ChainResponse } from '@/types/chain';

export type Stage = 1 | 2 | 3;

export type ChainSelection = {
  cacheKey: string;
  surface: string;
  head?: string;
  lemma: string;
  paragraphIndex: number;
  sentenceIndex: number;
  groupKey?: string;
  wordIndex?: number;
  stage: Stage;
  tense?: string;
  modal?: string;
  reflexive?: boolean;
  groupType?: string;
  tokenPos?: string;
};

export function ChainCard({
  content,
  selection,
  onAdvance,
  onPrevStage,
  onClose,
}: {
  content: ChainResponse;
  selection: ChainSelection;
  onAdvance: () => void;
  onPrevStage: (target?: 1 | 2) => void;
  onClose: () => void;
}) {
  const { stage, surface, head, lemma, groupType } = selection;
  const isXcomp = groupType === 'future' && head && head !== lemma;
  const headword = isXcomp ? head : (content.lemma?.trim() || lemma || surface);
  const clozeEn = (content.clozeEn ?? '').trim();
  const l1 = content.l1;
  const filledCloze = clozeEn ? clozeEn.replace('___', l1) : '';
  const example = content.example?.trim() || '';

  return (
    <span
      className="block rounded-lg overflow-hidden"
      style={{
        fontFamily: 'var(--font-geist-sans), system-ui, sans-serif',
        backgroundColor: 'var(--surface, #EDE8E0)',
        border: '1px solid var(--border, #D6D0C8)',
      }}
    >
      <span className="flex items-baseline justify-between gap-4 px-6 pt-3 pb-3">
        <span className="flex items-baseline gap-3 min-w-0 flex-wrap">
          <span
            className="text-[22px]"
            style={{ fontFamily: 'var(--font-literata), Georgia, serif', fontWeight: 500, color: 'var(--text-primary, #1C1917)' }}
          >
            {headword}
          </span>
          <span
            className="text-[12px]"
            style={{ fontFamily: 'var(--font-geist-mono), ui-monospace, monospace', color: 'var(--accent, #C4611F)' }}
          >
            {content.pos}
            {(() => {
              const mods: string[] = [];
              if (content.pos.startsWith('v') && selection.tense) mods.push(selection.tense);
              if (selection.modal) mods.push(selection.modal);
              if (selection.reflexive) mods.push('reflexive');
              if (selection.groupType === 'separable') mods.push('scheidbaar');
              return mods.length > 0 ? (
                <span className="ml-1.5 text-[10px] normal-case" style={{ color: 'var(--text-secondary, #6B6560)' }}>
                  {' · '}{mods.join(' · ')}
                </span>
              ) : null;
            })()}
          </span>
        </span>
        <button
          onClick={onClose}
          aria-label="Close"
          className="shrink-0 size-7 -mr-1.5 -mt-1 rounded leading-none flex items-center justify-center text-[18px] transition-colors"
          style={{ color: 'var(--text-secondary, #6B6560)' }}
        >
          ×
        </button>
      </span>

      <span className="block px-6 pb-5 text-[14px] leading-[1.6]" style={{ color: 'var(--text-secondary, #6B6560)' }}>
        {content.definition && (
          <span className="block" style={{ color: 'rgba(28, 25, 23, 0.92)' }}>{content.definition}</span>
        )}

        {(example || clozeEn) && (
          <span className="block mt-3 italic leading-[1.55]" style={{ fontFamily: 'var(--font-literata), Georgia, serif', color: 'rgba(28, 25, 23, 0.92)', position: 'relative' }}>
            <span style={{ opacity: stage === 1 ? 1 : 0, transition: 'opacity 180ms ease-out', position: 'absolute', pointerEvents: 'none' }}>
              &ldquo;{example}&rdquo;
            </span>
            <span style={{ opacity: stage === 2 ? 1 : 0, transition: 'opacity 180ms ease-out', position: 'absolute', pointerEvents: 'none' }}>
              {clozeEn ? <>&ldquo;{clozeEn}&rdquo;</> : <>&ldquo;{example}&rdquo;</>}
            </span>
            <span style={{ opacity: stage === 3 ? 1 : 0, transition: 'opacity 180ms ease-out' }}>
              {filledCloze ? (
                <>
                  &ldquo;{filledCloze.split(l1)[0]}
                  <strong className="not-italic font-medium" style={{ color: 'var(--accent, #C4611F)', marginLeft: '0.05em' }}>{l1}</strong>
                  {filledCloze.split(l1).slice(1).join(l1)}&rdquo;
                </>
              ) : (
                <>
                  <span className="text-[10px] uppercase tracking-[0.12em] mr-2 not-italic" style={{ color: 'var(--accent, #C4611F)' }}>
                    English
                  </span>
                  <span className="not-italic" style={{ color: 'var(--text-primary, #1C1917)' }}>{l1}</span>
                </>
              )}
            </span>
          </span>
        )}
      </span>

      {(stage > 1 || stage < 3) && (
        <span className="flex items-baseline justify-end gap-6 px-6 py-3" style={{ borderTop: '1px solid rgba(214, 208, 200, 0.7)' }}>
          {stage > 1 && (
            <button
              onClick={() => onPrevStage(stage === 3 ? 1 : undefined)}
              className="text-[12px] cursor-pointer rounded px-2 py-1"
              style={{ color: 'var(--text-secondary, #6B6560)', backgroundColor: 'rgba(107, 101, 96, 0.08)' }}
            >
              ← Nederlands
            </button>
          )}
          {stage < 3 && (
            <button
              onClick={onAdvance}
              className="text-[12px] cursor-pointer rounded px-2 py-1"
              style={{ color: 'var(--accent, #C4611F)', backgroundColor: 'rgba(196, 97, 31, 0.08)' }}
            >
              {stage === 1 ? 'English →' : 'Translation →'}
            </button>
          )}
        </span>
      )}
    </span>
  );
}
