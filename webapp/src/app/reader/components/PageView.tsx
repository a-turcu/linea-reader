'use client';

import type { ChainResponse } from '@/types/chain';
import type { BookContent } from '@/types/book';
import type { PageBoundary } from '@/lib/pagination';
import { getParagraphsForPage } from '@/lib/pagination';
import { SentenceInline, type ResolvedParagraph, type WordToken } from './TokenText';
import { ChainCard, type ChainSelection } from './ChainCard';

interface PageViewProps {
  resolvedParagraphs: (ResolvedParagraph | null)[];
  content: BookContent;
  pages: PageBoundary[];
  currentPage: number;
  selection: ChainSelection | null;
  resultsByKey: Record<string, Record<string, { state: string; response?: ChainResponse; message?: string }>>;
  hoveredGroup: string | null;
  setHoveredGroup: (k: string | null) => void;
  onWordClick: (token: WordToken, paragraphIndex: number, sentenceIndex: number) => void;
  onAdvance: () => void;
  onPrevStage: (target?: 1 | 2) => void;
  onClose: () => void;
}

const LITERATA = 'var(--font-literata), Georgia, serif';

export default function PageView({
  resolvedParagraphs,
  content,
  pages,
  currentPage,
  selection,
  resultsByKey,
  hoveredGroup,
  setHoveredGroup,
  onWordClick,
  onAdvance,
  onPrevStage,
  onClose,
}: PageViewProps) {
  return (
    <div className="px-8 py-20 max-w-[64ch] mx-auto text-[18px] leading-[1.75]" style={{ fontFamily: LITERATA }}>
      <style dangerouslySetInnerHTML={{__html: `
        span[data-word]:hover { background-color: var(--accent-highlight, #C4611F20); }
      `}} />
      {resolvedParagraphs.map((para, pIdx) => {
        if (!para) {
          const range = getParagraphsForPage(pages, currentPage);
          const globalPi = range ? range.start + pIdx : pIdx;
          const paragraph = content.paragraphs[globalPi];
          if (!paragraph) return null;
          return (
            <p key={pIdx} className="mb-7 opacity-50" style={{ color: 'var(--text-secondary, #6B6560)' }}>
              {paragraph.originalText}
            </p>
          );
        }

        const activeInPara = selection && selection.paragraphIndex === pIdx ? selection : null;
        const activeResults = activeInPara ? resultsByKey[activeInPara.cacheKey] : undefined;

        return (
          <span key={pIdx} className="block mb-7">
            {para.map((sent, sIdx) => {
              return (
                <span key={`s-${sIdx}`}>
                  <SentenceInline
                    tokens={sent.tokens}
                    hoveredGroup={hoveredGroup}
                    setHoveredGroup={setHoveredGroup}
                    onWordClick={(token) => onWordClick(token, pIdx, sent.originalIndex)}
                  />
                  {activeInPara?.sentenceIndex === sent.originalIndex && activeResults && (
                    <span data-popover className="block my-5 animate-[fadeIn_180ms_ease-out] space-y-3">
                      {Object.entries(activeResults).map(([modelId, result]) => (
                        <ChainCardSlot
                          key={modelId}
                          result={result}
                          selection={activeInPara}
                          onAdvance={onAdvance}
                          onPrevStage={onPrevStage}
                          onClose={onClose}
                        />
                      ))}
                    </span>
                  )}
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
}

function ChainCardSlot({
  result,
  selection,
  onAdvance,
  onPrevStage,
  onClose,
}: {
  result: { state: string; response?: ChainResponse; message?: string };
  selection: ChainSelection;
  onAdvance: () => void;
  onPrevStage: (target?: 1 | 2) => void;
  onClose: () => void;
}) {
  if (result.state === 'loading') {
    return (
      <span className="block rounded-lg px-6 py-5 text-[13px] italic" style={{ backgroundColor: 'var(--surface, #EDE8E0)', border: '1px solid var(--border, #D6D0C8)', color: 'var(--text-secondary, #6B6560)' }}>
        loading…
      </span>
    );
  }
  if (result.state === 'error') {
    return (
      <span className="block rounded-lg px-6 py-5 text-[13px]" style={{ backgroundColor: 'var(--surface, #EDE8E0)', border: '1px solid var(--border, #D6D0C8)', color: '#dc2626' }}>
        {result.message}
      </span>
    );
  }
  if (!result.response) return null;

  return (
    <ChainCard
      content={result.response}
      selection={selection}
      onAdvance={onAdvance}
      onPrevStage={onPrevStage}
      onClose={onClose}
    />
  );
}
