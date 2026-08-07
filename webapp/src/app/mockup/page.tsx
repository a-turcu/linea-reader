'use client';

import { Fragment, useEffect, useMemo, useState, useCallback } from "react";
import type { ChainResponse } from "@/types/chain";
import type { GroupResponse, GroupAnnotation } from "@/types/group";
import MockupReaderHeader from "./components/MockupReaderHeader";
import MockupSidebarMenu from "./components/MockupSidebarMenu";
import MockupPageNavigation from "./components/MockupPageNavigation";
import MockupWordSummaryPanel, { type MockVocabEntry } from "./components/MockupWordSummaryPanel";
import { useAutoHide } from "./hooks/useAutoHide";
import { useFullscreen } from "./hooks/useFullscreen";

const LITERATA = "var(--font-literata), Georgia, serif";
const MONO = "var(--font-geist-mono), ui-monospace, monospace";

const MODELS = [
  { id: "openai/gpt-oss-120b", label: "gpt-oss-120b" },
] as const;

type ModelId = (typeof MODELS)[number]["id"];

type ModelResult =
  | { state: "loading" }
  | { state: "ok"; response: ChainResponse }
  | { state: "error"; message: string };

type ResultsByModel = Partial<Record<ModelId, ModelResult>>;

type ParagraphItem =
  | { kind: "header"; label: string }
  | { kind: "sentence"; text: string; annotation?: string };

type ParagraphData = Array<ParagraphItem>;

const PARAGRAPHS: ParagraphData[] = [
  [
    { kind: "sentence", text: "Anita liep de grote hal van het warenhuis binnen, waar de geur van vers gemaakte koffie en verse bloemen haar begroette." },
    { kind: "sentence", text: "Ze had geen specifieke plannen; vandaag wilde ze alleen maar wat inspiratie opdoen." },
    { kind: "sentence", text: "Terwijl ze door de paden liep, zag ze iets vreemds hangen aan een van de rekken: een klein, handgeschreven briefje met de tekst: 'Zoek het bijzondere tussen het gewone.'" },
    { kind: "sentence", text: "Nieuwsgierig geworden begon Anita zorgvuldig te kijken naar de producten om haar heen." },
    { kind: "sentence", text: "Niets leek meteen bijzonder, totdat ze bijna per toeval een pakket met simpele potten kruiden ontdekte, maar met een klein kaartje eraan vastgemaakt: 'Voor degenen die smaken durven te ontdekken.'" },
    { kind: "sentence", text: "Ze besloot een potje mee te nemen en vroeg zich af wie dit geheimzinnige gebaar had achtergelaten en waarom." },
    { kind: "sentence", text: "Terwijl ze verder liep, vond ze meer briefjes die haar uitnodigden om te kijken met andere ogen naar alledaagse dingen en die haar aanspoorden om de vaste paden te verlaten." },
    { kind: "sentence", text: "In plaats van alleen maar te winkelen, veranderde de ervaring in een soort speurtocht." },
    { kind: "sentence", text: "Andere klanten merkten het op en begonnen ook te zoeken en te delen wat zij ontdekten." },
    { kind: "sentence", text: "Het warenhuis veranderde zo in een plek van kleine verrassingen, waar verbondenheid ontstond zonder dat er woorden voor nodig waren." },
    { kind: "sentence", text: "Toen Anita uiteindelijk vertrok, wist ze niet wie de briefjes had achtergelaten of wat het doel precies was." },
    { kind: "sentence", text: "Toch voelde ze zich op een vreemde manier verrijkt, niet doordat ze iets kocht, maar doordat ze was uitgenodigd om anders te kijken." },
    { kind: "sentence", text: "Soms zijn het de onverwachte, onverklaarde dingen die de grootste impact maken, zonder dat er een directe oplossing of antwoord komt." },
    { kind: "sentence", text: "Anita nam die gedachte mee, wetende dat zoiets eenvoudigs haar langer zou bijblijven dan welk cadeau dan ook." },
  ],
  [
    { kind: "header", label: "chapter two" },
    { kind: "sentence", text: "De volgende ochtend werd Anita wakker met een gevoel van verwachting." },
    { kind: "sentence", text: "Ze had die avond online gezocht naar warenhuizen met geheime briefjes, maar niets gevonden." },
    { kind: "sentence", text: "Het leek alsof de ervaring van gisteren een droom was geweest, maar de kruidenpot stond nog steeds op haar aanrecht." },
  ],
];

type WordToken = {
  kind: "word";
  text: string;
  wordIndex: number;
  groupKey?: string;
  groupSurface?: string;
  groupHead?: string;
  groupLemma?: string;
  tokenPos?: string;
  tokenVerbForm?: string;
  tokenTense?: string;
};
type OtherToken = { kind: "other"; text: string };
type Token = WordToken | OtherToken;

const WORD_RE = /^[\p{L}\p{M}'’-]+$/u;

function buildTokens(
  text: string,
  grouping: GroupResponse,
  sentenceKey: string,
): Token[] {
  const out: Token[] = [];
  const groupsById = new Map<string, GroupAnnotation>(grouping.groups.map((g) => [g.id, g]));
  let cursor = 0;
  let wi = 0;

  for (const tok of grouping.tokens) {
    if (tok.start > cursor) {
      out.push({ kind: "other", text: text.slice(cursor, tok.start) });
    }
    cursor = tok.end;

    if (!WORD_RE.test(tok.text)) {
      out.push({ kind: "other", text: tok.text });
      continue;
    }

    const word: WordToken = {
      kind: "word",
      text: tok.text,
      wordIndex: wi++,
      tokenPos: tok.pos,
      tokenVerbForm: tok.verb_form,
      tokenTense: tok.tense,
    };
    if (tok.groupId) {
      const g = groupsById.get(tok.groupId);
      if (g) {
        word.groupKey = `${sentenceKey}:${tok.groupId}`;
        word.groupSurface = g.surface;
        word.groupHead = g.head;
        word.groupLemma = g.lemma;
      }
    }
    out.push(word);
  }
  if (cursor < text.length) {
    out.push({ kind: "other", text: text.slice(cursor) });
  }
  return out;
}

type ResolvedSentence = { tokens: Token[]; annotation?: string; originalIndex: number };
type ResolvedParagraph = ResolvedSentence[];

type Stage = 1 | 2 | 3;

type Selection = {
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

const MOCK_BOOK = {
  id: "mock",
  title: "Het Warenhuis van de Geheimen",
  author: "Voorbeeldauteur",
  sourceLanguage: "nl",
  targetLanguage: "en",
  progress: 0,
  paragraphCount: PARAGRAPHS.flat().length,
};

const MOCK_TOC = [
  { id: 0, label: "Chapter One", subitems: [] },
  { id: 1, label: "Chapter Two", subitems: [] },
  { id: 2, label: "Chapter Three", subitems: [] },
];

const TOTAL_PAGES = 3;

export default function MockupPage() {
  const [currentPage, setCurrentPage] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isWordSummaryOpen, setIsWordSummaryOpen] = useState(false);
  const [trackedWords, setTrackedWords] = useState<MockVocabEntry[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [resultsByKey, setResultsByKey] = useState<Record<string, ResultsByModel>>({});
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);
  const [groupingsByKey, setGroupingsByKey] = useState<Record<string, GroupResponse>>({});

  const { topVisible, bottomVisible, topBarProps, bottomBarProps } = useAutoHide();
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  const handlePageChange = useCallback((newPage: number) => {
    if (newPage < 0 || newPage >= TOTAL_PAGES) return;
    setCurrentPage(newPage);
    setSelection(null);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInputFocused = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(currentPage + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(currentPage - 1);
      } else if (e.key === 'Home') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(0);
      } else if (e.key === 'End') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(TOTAL_PAGES - 1);
      }

      if (isInputFocused) return;

      if (e.key === 'm' || e.key === 'M') {
        setIsSidebarOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentPage, handlePageChange]);

  useEffect(() => {
    PARAGRAPHS.forEach((para, pi) => {
      para.forEach((item, si) => {
        if (item.kind !== "sentence") return;
        const key = `${pi}:${si}`;
        fetch("/api/group", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lang: "nl", text: item.text }),
        })
          .then((r) => r.json() as Promise<GroupResponse>)
          .then((data) => {
            setGroupingsByKey((prev) => ({ ...prev, [key]: data }));
          })
          .catch((err) => {
            console.warn(`group fetch failed for ${key}:`, err);
          });
      });
    });
  }, []);

  const resolved = useMemo<(ResolvedParagraph | null)[]>(() => {
    return PARAGRAPHS.map((para, pi) => {
      const sentences: ResolvedSentence[] = [];
      for (let si = 0; si < para.length; si++) {
        const item = para[si];
        if (item.kind !== "sentence") continue;
        const key = `${pi}:${si}`;
        const grouping = groupingsByKey[key];
        if (!grouping) return null;
        sentences.push({ tokens: buildTokens(item.text, grouping, key), annotation: item.annotation, originalIndex: si });
      }
      return sentences;
    });
  }, [groupingsByKey]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (target.closest("[data-popover]")) return;
      if (target.closest("[data-word]")) return;
      setSelection(null);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Demo page: selection drives the chain pipeline; the synchronous state
  // writes below are intentional (cache entries for skipped/loading states)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!selection) return;
    const { cacheKey, tokenPos } = selection;
    if (resultsByKey[cacheKey]) return;

    const SKIP_POS = new Set(['NUM', 'PROPN']);
    if (tokenPos && SKIP_POS.has(tokenPos)) {
      const skippedResponse: ChainResponse = {
        lemma: selection.surface,
        pos: tokenPos,
        definition: '',
        example: '',
        clozeEn: '',
        l1: '',
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, model: 'skipped' },
        costUsd: 0,
        latencyMs: 0,
        violations: [],
        retried: false,
      };
      setResultsByKey((prev) => ({
        ...prev,
        [cacheKey]: Object.fromEntries(
          MODELS.map((m) => [m.id, { state: "ok" as const, response: skippedResponse }]),
        ) as ResultsByModel,
      }));
      return;
    }

    const para = PARAGRAPHS[selection.paragraphIndex] as ParagraphItem[];
    const sent = para[selection.sentenceIndex] as { kind: "sentence"; text: string };
    const sentence = sent.kind === "sentence" ? sent.text : "";

    setResultsByKey((prev) => ({
      ...prev,
      [cacheKey]: Object.fromEntries(
        MODELS.map((m) => [m.id, { state: "loading" }]),
      ) as ResultsByModel,
    }));

    MODELS.forEach((m) => {
      fetch("/api/chain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: selection.lemma, sentence, sourceLang: "nl", construction: selection.surface, model: m.id }),
      })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
          return (await r.json()) as ChainResponse;
        })
        .then((response) => {
          setResultsByKey((prev) => ({
            ...prev,
            [cacheKey]: { ...prev[cacheKey], [m.id]: { state: "ok", response } },
          }));
        })
        .catch((err) => {
          setResultsByKey((prev) => ({
            ...prev,
            [cacheKey]: {
              ...prev[cacheKey],
              [m.id]: {
                state: "error",
                message: err instanceof Error ? err.message : String(err),
              },
            },
          }));
        });
    });
  }, [selection, resultsByKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  function handleWordClick(token: WordToken, paragraphIndex: number, sentenceIndex: number) {
    const isGroup = !!token.groupKey;
    const surface = isGroup ? token.groupSurface! : token.text;
    const lemma = isGroup ? token.groupLemma! : token.text.toLowerCase();
    const cacheKey = isGroup
      ? `g:${lemma}:${surface.toLowerCase()}`
      : `w:${surface.toLowerCase()}`;

    let tense: string | undefined;
    let modal: string | undefined;
    let reflexive: boolean | undefined;
    let groupType: string | undefined;
    if (isGroup && token.groupKey) {
      const key = `${paragraphIndex}:${sentenceIndex}`;
      const grouping = groupingsByKey[key];
      const parts = token.groupKey.split(':');
      const gId = parts[parts.length - 1];
      const groupsForSentence = grouping?.groups ?? [];
      const ann = groupsForSentence.find((g) => g.id === gId);
      if (ann) {
        tense = ann.tense;
        modal = ann.modal;
        reflexive = ann.reflexive;
        groupType = ann.type;
      }
    } else if (token.tokenPos?.startsWith('V')) {
      if (token.tokenVerbForm === 'Part') {
        tense = 'voltooid deelwoord';
      } else if (token.tokenTense === 'Pres') {
        tense = 'onvoltooid tegenwoordige tijd';
      } else if (token.tokenTense === 'Past') {
        tense = 'onvoltooid verleden tijd';
      }
    }

    setSelection({
      cacheKey,
      surface,
      head: isGroup ? token.groupHead : undefined,
      lemma,
      paragraphIndex,
      sentenceIndex,
      groupKey: token.groupKey,
      wordIndex: isGroup ? undefined : token.wordIndex,
      stage: 1 as Stage,
      tense,
      modal,
      reflexive,
      groupType,
      tokenPos: token.tokenPos,
    });

    setTrackedWords(prev => {
      const key = `${lemma}_nl`;
      if (prev.some(w => `${w.surfaceForm.toLowerCase()}_nl` === key)) return prev;
      return [...prev, { surfaceForm: surface, type: 'word' as const, lastSeen: Date.now() }];
    });
  }

  const advance = () =>
    setSelection((s) =>
      s ? { ...s, stage: Math.min(s.stage + 1, 3) as Stage } : s,
    );
  const prev = (targetStage?: 1 | 2) =>
    setSelection((s) =>
      s ? {
        ...s,
        stage: targetStage !== undefined
          ? targetStage as Stage
          : (s.stage === 3 ? 1 : Math.max(s.stage - 1, 1)) as Stage
      } : s,
    );
  const close = () => setSelection(null);

  return (
    <div className="h-screen relative bg-base-100">
      <MockupSidebarMenu
        book={MOCK_BOOK}
        toc={MOCK_TOC}
        currentPage={currentPage}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onNavigate={handlePageChange}
      />

      <MockupReaderHeader
        title={MOCK_BOOK.title}
        visible={topVisible}
        barProps={topBarProps}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
      />

      <main className="absolute inset-0 pl-8 pr-0 pt-14 pb-14 overflow-y-auto overflow-x-hidden">
        <div className="max-w-6xl mx-auto pr-8">
          <div
            className="px-8 py-20 max-w-[64ch] mx-auto text-[18px] leading-[1.75]"
            style={{ fontFamily: LITERATA }}
          >
            <style dangerouslySetInnerHTML={{__html: `
              span[data-word]:hover { background-color: var(--accent-highlight, #C4611F20); }
            `}} />
            {resolved.map((para, pIdx) => {
              if (!para) {
                return (
                  <Fragment key={pIdx}>
                    {PARAGRAPHS[pIdx].map((item: ParagraphItem, i) => {
                      if (item.kind === "header") {
                        return <p key={i} className="mb-7 text-[13px] uppercase tracking-[0.1em]" style={{ color: "var(--accent, #C4611F)" }}>{item.label}</p>;
                      }
                      return <p key={i} className="mb-7 opacity-50" style={{ color: "var(--text-secondary, #6B6560)" }}>{item.text}</p>;
                    })}
                  </Fragment>
                );
              }
              const activeInPara =
                selection && selection.paragraphIndex === pIdx ? selection : null;
              const activeResults = activeInPara
                ? resultsByKey[activeInPara.cacheKey]
                : undefined;
              return (
                <ParagraphBlock
                  key={pIdx}
                  paragraph={para}
                  paragraphItems={PARAGRAPHS[pIdx]}
                  paragraphIndex={pIdx}
                  activeSelection={activeInPara}
                  activeResults={activeResults}
                  hoveredGroup={hoveredGroup}
                  setHoveredGroup={setHoveredGroup}
                  onWordClick={handleWordClick}
                  onAdvance={advance}
                  onPrevStage={prev}
                  onClose={close}
                />
              );
            })}
          </div>
        </div>
      </main>

      <MockupPageNavigation
        currentPage={currentPage}
        pageCount={TOTAL_PAGES}
        onPageChange={handlePageChange}
        disabled={false}
        visible={bottomVisible}
        barProps={bottomBarProps}
        newWordsCount={trackedWords.length}
        onNewWordsClick={() => setIsWordSummaryOpen(true)}
      />

      <MockupWordSummaryPanel
        entries={trackedWords}
        isOpen={isWordSummaryOpen}
        onClose={() => setIsWordSummaryOpen(false)}
      />
    </div>
  );
}

function ParagraphBlock({
  paragraph,
  paragraphItems,
  paragraphIndex,
  activeSelection,
  activeResults,
  hoveredGroup,
  setHoveredGroup,
  onWordClick,
  onAdvance,
  onPrevStage,
  onClose,
}: {
  paragraph: ResolvedParagraph;
  paragraphItems: ParagraphItem[];
  paragraphIndex: number;
  activeSelection: Selection | null;
  activeResults: ResultsByModel | undefined;
  hoveredGroup: string | null;
  setHoveredGroup: (k: string | null) => void;
  onWordClick: (token: WordToken, paragraphIndex: number, sentenceIndex: number) => void;
  onAdvance: () => void;
  onPrevStage: (target?: 1 | 2) => void;
  onClose: () => void;
}) {
  const annotationFor = new Map<string, string>();
  for (const item of paragraphItems) {
    if (item.kind === "sentence" && item.annotation) {
      annotationFor.set(item.text, item.annotation);
    }
  }

  const headerSentences = new Set<number>();
  for (let i = 0; i < paragraphItems.length; i++) {
    if (paragraphItems[i].kind === "header") {
      for (let j = i + 1; j < paragraphItems.length; j++) {
        if (paragraphItems[j].kind === "sentence") {
          headerSentences.add(j);
          break;
        }
      }
    }
  }

  const headerFor = (si: number): string | null => {
    for (let i = si; i >= 0; i--) {
      const item = paragraphItems[i];
      if (item?.kind === "header") {
        return item.label;
      }
    }
    return null;
  };

  return (
    <span className="block mb-7">
      {paragraph.map((sent, sIdx) => {
        const firstWord = sent.tokens.find((t) => t.kind === "word")?.text ?? "";
        const annotation = sent.annotation || annotationFor.get(firstWord);
        const hasHeader = headerSentences.has(sent.originalIndex);
        const headerLabel = headerFor(sent.originalIndex);

        const inline = (
          <SentenceInline
            key={`s-${sIdx}`}
            tokens={sent.tokens}
            annotation={annotation}
            paragraphIndex={paragraphIndex}
            sentenceIndex={sent.originalIndex}
            leadingSpace={sIdx > 0}
            activeSelection={activeSelection}
            hoveredGroup={hoveredGroup}
            setHoveredGroup={setHoveredGroup}
            onWordClick={onWordClick}
          />
        );
        if (activeSelection?.sentenceIndex === sent.originalIndex) {
          return (
            <span key={`wrap-${sIdx}`}>
              {headerSentences.has(sent.originalIndex) && headerLabel && (
                <div className="block mt-4 mb-1 text-[11px] uppercase tracking-[0.12em] text-accent font-medium">
                  {headerLabel}
                </div>
              )}
              {inline}
              {annotation && (
                <div className="block mt-1 text-[12px] italic" style={{ fontFamily: MONO, color: "var(--text-secondary, #6B6560)" }}>
                  {annotation}
                </div>
              )}
              <span
                data-popover
                className="block my-5 animate-[fadeIn_180ms_ease-out] space-y-3"
              >
                {MODELS.map((m) => {
                  const result = activeResults?.[m.id];
                  return (
                    <ChainCardSlot
                      key={m.id}
                      result={result}
                      selection={activeSelection}
                      onAdvance={onAdvance}
                      onPrevStage={onPrevStage}
                      onClose={onClose}
                    />
                  );
                })}
              </span>
            </span>
          );
        }
        return (
          <span key={`s-${sIdx}`}>
            {headerSentences.has(sIdx) && headerLabel && (
              <div className="block mt-4 mb-1 text-[11px] uppercase tracking-[0.12em] font-medium" style={{ color: "var(--accent, #C4611F)" }}>
                {headerLabel}
              </div>
            )}
            {inline}
            {annotation && (
              <div className="block mt-1 text-[12px] italic" style={{ fontFamily: MONO, color: "var(--text-secondary, #6B6560)" }}>
                {annotation}
              </div>
            )}
          </span>
        );
      })}
    </span>
  );
}

function SentenceInline({
  tokens,
  annotation,
  paragraphIndex,
  sentenceIndex,
  leadingSpace,
  activeSelection,
  hoveredGroup,
  setHoveredGroup,
  onWordClick,
}: {
  tokens: Token[];
  annotation?: string;
  paragraphIndex: number;
  sentenceIndex: number;
  leadingSpace: boolean;
  activeSelection: Selection | null;
  hoveredGroup: string | null;
  setHoveredGroup: (k: string | null) => void;
  onWordClick: (token: WordToken, paragraphIndex: number, sentenceIndex: number) => void;
}) {
  return (
    <>
      {leadingSpace && " "}
      {tokens.map((tok, j) => {
        if (tok.kind === "other") {
          return <span key={j}>{tok.text}</span>;
        }
        const isActiveSentence =
          activeSelection?.paragraphIndex === paragraphIndex &&
          activeSelection?.sentenceIndex === sentenceIndex;
        const isActive =
          isActiveSentence &&
          ((tok.groupKey && activeSelection?.groupKey === tok.groupKey) ||
            (!tok.groupKey && activeSelection?.wordIndex === tok.wordIndex));
        const isGroupHovered = !!tok.groupKey && hoveredGroup === tok.groupKey;
        return (
          <ClickableWord
            key={j}
            text={tok.text}
            active={!!isActive}
            grouped={!!tok.groupKey}
            groupHovered={isGroupHovered}
            onMouseEnter={() => tok.groupKey && setHoveredGroup(tok.groupKey)}
            onMouseLeave={() => tok.groupKey && setHoveredGroup(null)}
            onClick={() => onWordClick(tok, paragraphIndex, sentenceIndex)}
          />
        );
      })}
    </>
  );
}

function ClickableWord({
  text,
  active,
  grouped,
  groupHovered,
  onMouseEnter,
  onMouseLeave,
  onClick,
}: {
  text: string;
  active: boolean;
  grouped: boolean;
  groupHovered: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClick: () => void;
}) {
  const highlightColor = "var(--accent-highlight, #C4611F20)";
  const isHighlighted = active || groupHovered;
  return (
    <span
      data-word
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="cursor-pointer rounded-sm transition-colors duration-150"
      style={{
        backgroundColor: isHighlighted ? highlightColor : undefined,
      }}
    >
      {text}
    </span>
  );
}

function ChainCardSlot({
  result,
  selection,
  onAdvance,
  onPrevStage,
  onClose,
}: {
  result: ModelResult | undefined;
  selection: Selection;
  onAdvance: () => void;
  onPrevStage: (target?: 1 | 2) => void;
  onClose: () => void;
}) {
  if (!result || result.state === "loading") {
    return (
      <span
        className="block rounded-lg px-6 py-5 text-[13px] italic"
        style={{
          fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
          backgroundColor: "var(--surface, #EDE8E0)",
          border: "1px solid var(--border, #D6D0C8)",
          color: "var(--text-secondary, #6B6560)",
        }}
      >
        loading…
      </span>
    );
  }
  if (result.state === "error") {
    return (
      <span
        className="block rounded-lg px-6 py-5 text-[13px]"
        style={{
          fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
          backgroundColor: "var(--surface, #EDE8E0)",
          border: "1px solid var(--border, #D6D0C8)",
          color: "#dc2626",
        }}
      >
        {result.message}
      </span>
    );
  }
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

function ChainCard({
  content,
  selection,
  onAdvance,
  onPrevStage,
  onClose,
}: {
  content: { lemma?: string; pos: string; definition: string; example: string; clozeEn?: string; l1: string; tense?: string; modal?: string; reflexive?: boolean };
  selection: Selection;
  onAdvance: () => void;
  onPrevStage: (target?: 1 | 2) => void;
  onClose: () => void;
}) {
  const { stage, surface, head, lemma, groupType } = selection;
  const isXcomp = groupType === 'future' && head && head !== lemma;
  const headword = isXcomp ? head : ((content.lemma ?? "").trim() || lemma || surface);
  const clozeEn = (content.clozeEn ?? "").trim();
  const l1 = content.l1;
  const filledCloze = clozeEn ? clozeEn.replace("___", l1) : "";
  const legacyExamples = (content as unknown as { examples?: string[] }).examples;
  const example = (content.example ?? legacyExamples?.[0] ?? "").trim();

  return (
    <span
      className="block rounded-lg overflow-hidden"
      style={{
        fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
        backgroundColor: "var(--surface, #EDE8E0)",
        border: "1px solid var(--border, #D6D0C8)",
      }}
    >
      <span className="flex items-baseline justify-between gap-4 px-6 pt-3 pb-1">
        <span></span>
        <span></span>
      </span>

      <span className="flex items-baseline justify-between gap-4 px-6 pt-1 pb-3">
        <span className="flex items-baseline gap-3 min-w-0 flex-wrap">
          <span
            className="text-[22px]"
            style={{ fontFamily: LITERATA, fontWeight: 500, color: "var(--text-primary, #1C1917)" }}
          >
            {headword}
          </span>
          <span
            className="text-[12px]"
            style={{ fontFamily: MONO, color: "var(--accent, #C4611F)" }}
          >
            {content.pos}
            {(() => {
              const modifiers: string[] = [];
              const isVerb = content.pos.startsWith('v');
              if (isVerb && selection.tense) modifiers.push(selection.tense);
              if (selection.modal) modifiers.push(selection.modal);
              if (selection.reflexive) modifiers.push('reflexive');
              if (selection.groupType === 'separable') modifiers.push('scheidbaar');
              return modifiers.length > 0 ? (
                <span className="ml-1.5 text-[10px] normal-case font-sans" style={{ color: "var(--text-secondary, #6B6560)" }}>
                  {' · '}{modifiers.join(' · ')}
                </span>
              ) : null;
            })()}
          </span>
        </span>
        <button
          onClick={onClose}
          aria-label="Close"
          className="shrink-0 size-7 -mr-1.5 -mt-1 rounded leading-none flex items-center justify-center text-[18px] transition-colors"
          style={{ color: "var(--text-secondary, #6B6560)", backgroundColor: "transparent" }}
        >
          ×
        </button>
      </span>

      <span className="block px-6 pb-5 text-[14px] leading-[1.6]" style={{ color: "var(--text-secondary, #6B6560)" }}>
        {content.definition && <span className="block" style={{ color: "rgba(28, 25, 23, 0.92)" }}>{content.definition}</span>}

        {(example || clozeEn) && (
          <span
            className="block mt-3 italic leading-[1.55]"
            style={{ fontFamily: LITERATA, color: "rgba(28, 25, 23, 0.92)", position: "relative" }}
          >
            <span style={{ opacity: stage === 1 ? 1 : 0, transition: "opacity 180ms ease-out", position: "absolute", pointerEvents: "none" }}>
              &ldquo;{example}&rdquo;
            </span>
            <span style={{ opacity: stage === 2 ? 1 : 0, transition: "opacity 180ms ease-out", position: "absolute", pointerEvents: "none" }}>
              {clozeEn ? <>&ldquo;{clozeEn}&rdquo;</> : <>&ldquo;{example}&rdquo;</>}
            </span>
            <span style={{ opacity: stage === 3 ? 1 : 0, transition: "opacity 180ms ease-out" }}>
              {filledCloze ? (
                <>
                  &ldquo;{filledCloze.split(l1)[0]}
                  <strong className="not-italic font-medium" style={{ color: "var(--accent, #C4611F)", marginLeft: "0.05em" }}>{l1}</strong>
                  {filledCloze.split(l1).slice(1).join(l1)}&rdquo;
                </>
              ) : (
                <>
                  <span className="text-[10px] uppercase tracking-[0.12em] mr-2 not-italic" style={{ color: "var(--accent, #C4611F)" }}>
                    English
                  </span>
                  <span className="not-italic" style={{ color: "var(--text-primary, #1C1917)" }}>{l1}</span>
                </>
              )}
            </span>
          </span>
        )}
      </span>

      {(stage > 1 || stage < 3) && (
        <span className="flex items-baseline justify-end gap-6 px-6 py-3" style={{ borderTop: "1px solid rgba(214, 208, 200, 0.7)" }}>
          {stage > 1 && (
            <button
              onClick={() => onPrevStage(stage === 3 ? 1 : undefined)}
              className="text-[12px] cursor-pointer rounded px-2 py-1 -mx-2 -my-1"
              style={{
                color: "var(--text-secondary, #6B6560)",
                backgroundColor: "rgba(107, 101, 96, 0.08)",
                transition: "background-color 150ms ease",
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "rgba(107, 101, 96, 0.15)"}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "rgba(107, 101, 96, 0.08)"}
            >
              ← Nederlands
            </button>
          )}
          {stage < 3 && (
            <button
              onClick={onAdvance}
              className="text-[12px] cursor-pointer rounded px-2 py-1 -mx-2 -my-1"
              style={{
                color: "var(--accent, #C4611F)",
                backgroundColor: "rgba(196, 97, 31, 0.08)",
                transition: "background-color 150ms ease",
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "rgba(196, 97, 31, 0.15)"}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "rgba(196, 97, 31, 0.08)"}
            >
              {stage === 1 ? "English →" : "Translation →"}
            </button>
          )}
        </span>
      )}
    </span>
  );
}
