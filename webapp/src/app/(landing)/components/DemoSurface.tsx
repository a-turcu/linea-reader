'use client';

import { useState, useMemo, useCallback } from 'react';
import { DEMO_LANGUAGES } from './demoData';
import { getDemoGroupData, getDemoChain } from './demoDataReal';
import { buildTokens, type WordToken } from '@/app/reader/components/TokenText';
import { ChainCard, type Stage } from '@/app/reader/components/ChainCard';
import type { ChainResponse } from '@/types/chain';
import { useLandingLang } from './landingLangStore';

export default function DemoSurface() {
  const [langIndex, setLangIndex] = useState(0);
  const setLandingLang = useLandingLang(s => s.setLang);
  const lang = DEMO_LANGUAGES[langIndex];
  const [activeWordIdx, setActiveWordIdx] = useState<number | null>(null);
  const [stage, setStage] = useState<Stage>(1);
  const [hoveredGroupKey, setHoveredGroupKey] = useState<string | null>(null);

  const paragraph = lang.paragraphs[0];

  const tokens = useMemo(() => {
    const groupData = getDemoGroupData(lang.code);
    return buildTokens(paragraph.source.text, groupData, 'demo');
  }, [lang.code, paragraph.source.text]);

  const activeWordToken: WordToken | null =
    activeWordIdx !== null
      ? (tokens.find(
          (t): t is WordToken => t.kind === 'word' && t.wordIndex === activeWordIdx,
        ) ?? null)
      : null;

  const activeChain: ChainResponse | null =
    activeWordToken !== null
      ? getDemoChain(activeWordIdx!, activeWordToken.text, lang.code)
      : null;

  const chainSelection =
    activeWordToken !== null && activeChain !== null
      ? {
          cacheKey: `demo:${lang.code}:${activeWordIdx}`,
          surface: activeWordToken.text,
          lemma: activeChain.lemma,
          paragraphIndex: 0,
          sentenceIndex: 0,
          wordIndex: activeWordIdx!,
          stage,
          groupKey: activeWordToken.groupKey,
          tokenPos: activeWordToken.tokenPos,
        }
      : null;

  const handleWordClick = useCallback((wordToken: WordToken) => {
    setActiveWordIdx((prev) => (prev === wordToken.wordIndex ? null : wordToken.wordIndex));
    setStage(1);
  }, []);

  const handleAdvance = useCallback(() => {
    setStage((s) => Math.min(3, s + 1) as Stage);
  }, []);

  const handlePrevStage = useCallback((target?: Stage) => {
    setStage(target ?? 1);
  }, []);

  const handleClose = useCallback(() => {
    setActiveWordIdx(null);
    setStage(1);
  }, []);

  const handleLanguageSwitch = useCallback((index: number) => {
    setLangIndex(index);
    setActiveWordIdx(null);
    setStage(1);
    setHoveredGroupKey(null);
    setLandingLang(DEMO_LANGUAGES[index].code);
  }, [setLandingLang]);

  return (
    <div className="w-full max-w-[640px] mx-auto">
      {/* Language tabs */}
      <div className="flex border-b border-base-300">
        {DEMO_LANGUAGES.map((l, i) => (
          <button
            key={l.code}
            onClick={() => handleLanguageSwitch(i)}
            className={`px-4 py-3 font-sans text-[11px] font-medium uppercase tracking-[0.08em] border-b-2 transition-colors duration-150 ${
              i === langIndex
                ? 'text-primary border-primary'
                : 'text-accent border-transparent hover:text-secondary'
            }`}
          >
            {l.name}
          </button>
        ))}
      </div>

      {/* Reading surface */}
      <div className="px-6 pt-8 pb-4">
        <p className="font-literata text-lg leading-[1.85] text-base-content">
          {tokens.map((tok, i) => {
            if (tok.kind === 'other') {
              return <span key={i}>{tok.text}</span>;
            }
            const isGroupHovered = !!tok.groupKey && hoveredGroupKey === tok.groupKey;
            const isActive = tok.wordIndex === activeWordIdx;
            const bgClass = isActive
              ? 'bg-primary/20'
              : isGroupHovered
                ? 'bg-accent/15'
                : 'hover:bg-base-content/[0.06]';
            return (
              <span
                key={i}
                onClick={() => handleWordClick(tok)}
                onMouseEnter={() => {
                  if (tok.groupKey) setHoveredGroupKey(tok.groupKey);
                }}
                onMouseLeave={() => {
                  if (tok.groupKey) setHoveredGroupKey(null);
                }}
                className={`cursor-pointer rounded-sm transition-colors duration-150 px-px ${bgClass}`}
              >
                {tok.text}
              </span>
            );
          })}
        </p>
      </div>

      {/* Book citation */}
      <div className="px-6 pb-3 text-right">
        <span className="font-literata text-xs italic text-accent">
          {lang.bookTitle}
        </span>
        <span className="font-sans text-xs text-accent">
          {' '}— {lang.bookAuthor}
        </span>
      </div>

      {/* Chain card */}
      {activeChain && chainSelection && (
        <div className="px-6 pb-4 animate-[fadeIn_0.2s_ease-out]">
          <ChainCard
            content={activeChain}
            selection={chainSelection}
            onAdvance={handleAdvance}
            onPrevStage={handlePrevStage}
            onClose={handleClose}
          />
        </div>
      )}

      {/* Hint text */}
      <div className="text-center px-6 pb-4 pt-2">
        <span className="inline-block font-sans text-[13px] font-medium text-primary bg-primary/10 border border-primary/40 rounded-full px-4 py-1.5">
          {activeWordIdx !== null
            ? 'Click another word or close the card to explore'
            : 'Click a word to see its meaning and usage'}
        </span>
      </div>
    </div>
  );
}
