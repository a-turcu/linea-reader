"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { ChainResponse } from "@/types/chain";
import type { GroupResponse, GroupAnnotation, GroupToken } from "@/types/group";

const LITERATA = "var(--font-literata), Georgia, serif";
const MONO = "var(--font-geist-mono), ui-monospace, monospace";

const MODELS = [
  { id: "openai/gpt-oss-120b", label: "gpt-oss-120b" },
  { id: "llama-3.3-70b-versatile", label: "llama-3.3-70b" },
] as const;

type ModelId = (typeof MODELS)[number]["id"];

type ModelResult =
  | { state: "loading" }
  | { state: "ok"; response: ChainResponse }
  | { state: "error"; message: string };

type ResultsByModel = Partial<Record<ModelId, ModelResult>>;

/* ---------- Source text ---------- */

const PARAGRAPHS: string[][] = [
  [
    "De winter van negentienhonderdvierenveertig was streng.",
    "De wegen waren bedekt met sneeuw, de schuren stonden er stil bij, en het dorp, dat anders altijd vol leven was, leek nu volkomen verlaten.",
    "Niemand bewoog.",
    "Een dunne rooklint kringelde uit één enkele schoorsteen, alsof het hele land zijn adem inhield en wachtte op iets dat niemand durfde te benoemen.",
  ],
  [
    "Michiel keek door het raam naar de bevroren rivier, die zich als een grijs lint door het witte landschap sneed en in de verte oploste in de mist boven de velden.",
    "Zijn vader had hem gewaarschuwd.",
    "Meermaals zelfs.",
    "Blijf binnen, had de man gezegd, blijf weg van de oever, blijf weg van het bos, en als je iets hoort dat je niet kent, dan moet je schuilen en je mond houden tot het voorbij is.",
  ],
  [
    "Maar de jongen kon zijn nieuwsgierigheid niet bedwingen.",
    "Hij aarzelde een ogenblik bij de deur, met zijn hand op de klink en zijn jas half dichtgeknoopt, en luisterde naar het kraken van het oude huis om hem heen.",
    "Toen ging hij naar buiten.",
    "De sneeuw knerpte onder zijn laarzen.",
  ],
  [
    "Aan de rand van het bos zag hij voetafdrukken die hij niet herkende, te groot voor een hert, te klein voor een paard, en hij volgde ze voorzichtig, met de wind in zijn rug en zijn hart bonzend in zijn keel.",
    "Tussen de bomen, half verscholen achter een omgevallen stam, zaten drie vluchtelingen.",
    "Een vrouw, een man, en een kind.",
    "De vrouw fluisterde iets in een taal die Michiel nog nooit had gehoord, en de onbekende klanken voelden tegelijk vreemd en bekend, alsof hij ze ergens in een droom al eens had ontmoet.",
  ],
  [
    "Niemand zei iets.",
    "Het kind ademde snel, te snel, en de stilte tussen hen voelde overweldigend, groter dan het bos, groter dan de oorlog die ergens daarbuiten verderging zonder dat zij er iets aan konden doen.",
    "Michiel knielde.",
    "Hij wist niet wat hij moest zeggen, dus zei hij niets, en zij zeiden ook niets terug, en op die manier — zonder taal, zonder belofte, zonder plan — sloten ze een afspraak die de rest van de winter zou bepalen.",
  ],
];

/* ---------- Tokenization (sidecar-driven) ---------- */

type WordToken = {
  kind: "word";
  text: string;
  wordIndex: number;
  groupKey?: string;
  groupSurface?: string;
  groupLemma?: string;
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
  const groupsById = new Map(grouping.groups.map((g) => [g.id, g]));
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

    const word: WordToken = { kind: "word", text: tok.text, wordIndex: wi++ };
    if (tok.groupId) {
      const g = groupsById.get(tok.groupId);
      if (g) {
        word.groupKey = `${sentenceKey}:${tok.groupId}`;
        word.groupSurface = g.surface;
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

type ResolvedSentence = { tokens: Token[] };
type ResolvedParagraph = ResolvedSentence[];

/* ---------- Selection model ---------- */

type DisplayLevel = 1 | 2 | 3 | 4 | 5;
type Stage = 1 | 2 | 3;

function initialStageFor(level: DisplayLevel): Stage {
  if (level <= 3) return 1;
  if (level === 4) return 2;
  return 3;
}

type Selection = {
  cacheKey: string;
  surface: string;
  lemma: string;
  paragraphIndex: number;
  sentenceIndex: number;
  groupKey?: string;
  wordIndex?: number;
  stage: Stage;
};

/* ---------- Live grouping demo ---------- */

const LIVE_DEMO_TEXT =
  "Hij had gewaarschuwd voor het gevaar. De brief werd gisteren geschreven. Ik moet die machine aanzetten.";

function LiveGroupingDemo() {
  const [data, setData] = useState<GroupResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);
  const [chainResult, setChainResult] = useState<{ surface: string; data: unknown } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/group", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lang: "nl", text: LIVE_DEMO_TEXT }),
    })
      .then((r) => r.json())
      .then((d: GroupResponse) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <div style={{ color: "crimson" }}>Group fetch failed: {error}</div>;
  if (!data) return <div>Loading grouping…</div>;

  const groupsById: Record<string, GroupAnnotation> = Object.fromEntries(
    data.groups.map((g) => [g.id, g]),
  );

  async function handleClickToken(tok: GroupToken) {
    if (tok.groupId === null) {
      return;
    }
    const group = groupsById[tok.groupId];
    if (!group) return;
    const body = {
      word: group.lemma,
      sentence: LIVE_DEMO_TEXT,
      sourceLang: "nl",
      surface: group.surface,
    };
    setChainResult({ surface: group.surface, data: { state: "loading" } });
    const resp = await fetch("/api/chain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await resp.json();
    setChainResult({ surface: group.surface, data: json });
  }

  return (
    <section style={{ marginTop: 48, fontFamily: LITERATA, fontSize: 18, lineHeight: 1.7 }}>
      <h2 style={{ fontFamily: MONO, fontSize: 12, opacity: 0.6, letterSpacing: 1 }}>
        LIVE GROUPING DEMO (spaCy sidecar)
      </h2>
      <p>
        {data.tokens.map((tok, i) => {
          const inGroup = tok.groupId !== null;
          const isHovered = inGroup && hoveredGroup === tok.groupId;
          const prev = i > 0 ? data.tokens[i - 1] : null;
          const gap = prev ? LIVE_DEMO_TEXT.slice(prev.end, tok.start) : "";
          return (
            <Fragment key={i}>
              {gap}
              <span
                data-group-id={tok.groupId ?? undefined}
                onMouseEnter={inGroup ? () => setHoveredGroup(tok.groupId) : undefined}
                onMouseLeave={inGroup ? () => setHoveredGroup(null) : undefined}
                onClick={inGroup ? () => handleClickToken(tok) : undefined}
                style={{
                  backgroundColor: isHovered ? "rgba(178, 75, 35, 0.18)" : "transparent",
                  borderRadius: 3,
                  padding: inGroup ? "0 1px" : 0,
                  transition: "background-color 80ms",
                  cursor: inGroup ? "pointer" : "default",
                }}
              >
                {tok.text}
              </span>
            </Fragment>
          );
        })}
      </p>
      {chainResult ? (
        <div style={{ marginTop: 16, fontFamily: MONO, fontSize: 12, padding: 12, background: "#faf6f1", borderRadius: 4 }}>
          <div style={{ opacity: 0.6 }}>chain for: {chainResult.surface}</div>
          <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(chainResult.data, null, 2)}</pre>
        </div>
      ) : null}
      <details style={{ marginTop: 16, fontFamily: MONO, fontSize: 12 }}>
        <summary>Detected groups ({data.groups.length})</summary>
        <ul>
          {data.groups.map((g: GroupAnnotation) => (
            <li key={g.id}>
              <code>{g.type}</code> · {g.surface} → <code>{g.lemma}</code>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/* ---------- Page ---------- */

export default function MockupPage() {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [resultsByKey, setResultsByKey] = useState<Record<string, ResultsByModel>>({});
  const [displayLevel, setDisplayLevel] = useState<DisplayLevel>(1);
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);

  const [groupingsByKey, setGroupingsByKey] = useState<Record<string, GroupResponse>>({});

  useEffect(() => {
    let cancelled = false;
    PARAGRAPHS.forEach((para, pi) => {
      para.forEach((sent, si) => {
        const key = `${pi}:${si}`;
        fetch("/api/group", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lang: "nl", text: sent }),
        })
          .then((r) => r.json() as Promise<GroupResponse>)
          .then((data) => {
            if (cancelled) return;
            setGroupingsByKey((prev) => ({ ...prev, [key]: data }));
          })
          .catch((err) => {
            if (!cancelled) console.warn(`group fetch failed for ${key}:`, err);
          });
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const resolved = useMemo<(ResolvedParagraph | null)[]>(() => {
    return PARAGRAPHS.map((para, pi) => {
      const sentences: ResolvedSentence[] = [];
      for (let si = 0; si < para.length; si++) {
        const key = `${pi}:${si}`;
        const grouping = groupingsByKey[key];
        if (!grouping) return null; // paragraph not ready yet
        sentences.push({ tokens: buildTokens(para[si], grouping, key) });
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

  useEffect(() => {
    if (!selection) return;
    const { cacheKey, surface, paragraphIndex, sentenceIndex } = selection;
    if (resultsByKey[cacheKey]) return;

    const sentence = PARAGRAPHS[paragraphIndex][sentenceIndex];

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
        body: JSON.stringify({ word: surface, sentence, sourceLang: "nl", model: m.id }),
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
  }, [selection, resultsByKey, resolved]);

  function handleWordClick(token: WordToken, paragraphIndex: number, sentenceIndex: number) {
    const isGroup = !!token.groupKey;
    const surface = isGroup ? token.groupSurface! : token.text;
    const lemma = isGroup ? token.groupLemma! : token.text.toLowerCase();
    const cacheKey = isGroup
      ? `g:${lemma}:${surface.toLowerCase()}`
      : `w:${surface.toLowerCase()}`;

    setSelection({
      cacheKey,
      surface,
      lemma,
      paragraphIndex,
      sentenceIndex,
      groupKey: token.groupKey,
      wordIndex: isGroup ? undefined : token.wordIndex,
      stage: initialStageFor(displayLevel),
    });
  }

  const advance = () =>
    setSelection((s) =>
      s ? { ...s, stage: Math.min(s.stage + 1, 3) as Stage } : s,
    );
  const close = () => setSelection(null);

  return (
    <div className="min-h-screen bg-base-100 text-base-content">
      <DisplayLevelPicker level={displayLevel} onChange={setDisplayLevel} />
      <article
        className="px-8 py-20 max-w-[64ch] mx-auto text-[18px] leading-[1.75]"
        style={{ fontFamily: LITERATA }}
      >
        {resolved.map((para, pIdx) => {
          if (!para) {
            return (
              <p key={pIdx} className="mb-7 opacity-50">
                {PARAGRAPHS[pIdx].join(" ")}
              </p>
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
              paragraphIndex={pIdx}
              activeSelection={activeInPara}
              activeResults={activeResults}
              hoveredGroup={hoveredGroup}
              setHoveredGroup={setHoveredGroup}
              onWordClick={handleWordClick}
              onAdvance={advance}
              onClose={close}
            />
          );
        })}

        <LiveGroupingDemo />
        <PageEndSummary />
      </article>
    </div>
  );
}

const LEVEL_LABELS: Record<DisplayLevel, string> = {
  1: "1 · New",
  2: "2 · Seen",
  3: "3 · Learning",
  4: "4 · Familiar",
  5: "5 · Known",
};

function DisplayLevelPicker({
  level,
  onChange,
}: {
  level: DisplayLevel;
  onChange: (l: DisplayLevel) => void;
}) {
  return (
    <div
      className="fixed top-3 right-3 z-50 flex items-center gap-2 bg-base-200/90 backdrop-blur border border-base-300 rounded-full px-2 py-1.5 text-[11px]"
      style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
    >
      <span className="uppercase tracking-[0.12em] text-[9px] text-accent px-1.5">
        Level
      </span>
      {([1, 2, 3, 4, 5] as DisplayLevel[]).map((l) => (
        <button
          key={l}
          onClick={() => onChange(l)}
          title={LEVEL_LABELS[l]}
          className={[
            "size-6 rounded-full text-[10px] transition-colors",
            l === level
              ? "bg-primary text-primary-content"
              : "text-secondary hover:bg-base-300/60",
          ].join(" ")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function PageEndSummary() {
  return (
    <div
      className="mt-16 pt-5 border-t border-base-300 flex items-baseline gap-4 text-[13px] text-secondary"
      style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
    >
      <span className="uppercase tracking-[0.12em] text-[10px] text-accent">
        end of page
      </span>
      <span>3 new · 2 learning</span>
    </div>
  );
}

function ParagraphBlock({
  paragraph,
  paragraphIndex,
  activeSelection,
  activeResults,
  hoveredGroup,
  setHoveredGroup,
  onWordClick,
  onAdvance,
  onClose,
}: {
  paragraph: ResolvedParagraph;
  paragraphIndex: number;
  activeSelection: Selection | null;
  activeResults: ResultsByModel | undefined;
  hoveredGroup: string | null;
  setHoveredGroup: (k: string | null) => void;
  onWordClick: (token: WordToken, paragraphIndex: number, sentenceIndex: number) => void;
  onAdvance: () => void;
  onClose: () => void;
}) {
  return (
    <p className="mb-7">
      {paragraph.map((sent, sIdx) => {
        const inline = (
          <SentenceInline
            key={`s-${sIdx}`}
            tokens={sent.tokens}
            paragraphIndex={paragraphIndex}
            sentenceIndex={sIdx}
            leadingSpace={sIdx > 0}
            activeSelection={activeSelection}
            hoveredGroup={hoveredGroup}
            setHoveredGroup={setHoveredGroup}
            onWordClick={onWordClick}
          />
        );
        if (activeSelection?.sentenceIndex === sIdx) {
          return (
            <span key={`wrap-${sIdx}`}>
              {inline}
              <span
                data-popover
                className="block my-5 animate-[fadeIn_180ms_ease-out] space-y-3"
              >
                {MODELS.map((m) => {
                  const result = activeResults?.[m.id];
                  return (
                    <ChainCardSlot
                      key={m.id}
                      modelLabel={m.label}
                      result={result}
                      selection={activeSelection}
                      onAdvance={onAdvance}
                      onClose={onClose}
                    />
                  );
                })}
              </span>
            </span>
          );
        }
        return inline;
      })}
    </p>
  );
}

function SentenceInline({
  tokens,
  paragraphIndex,
  sentenceIndex,
  leadingSpace,
  activeSelection,
  hoveredGroup,
  setHoveredGroup,
  onWordClick,
}: {
  tokens: Token[];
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
  return (
    <span
      data-word
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={[
        "cursor-pointer rounded-[2px]",
        "transition-[color,background-color,text-decoration-color] duration-150",
        active
          ? "text-primary underline decoration-primary decoration-1 underline-offset-[5px]"
          : grouped
            ? groupHovered
              ? "bg-primary/10 text-base-content underline decoration-primary/40 decoration-1 underline-offset-[5px]"
              : "hover:bg-primary/10 hover:underline hover:decoration-primary/40 hover:decoration-1 hover:underline-offset-[5px]"
            : "hover:underline hover:decoration-base-content/40 hover:decoration-1 hover:underline-offset-[5px]",
      ].join(" ")}
    >
      {text}
    </span>
  );
}

/* ---------- Chain card slot ---------- */

function ChainCardSlot({
  modelLabel,
  result,
  selection,
  onAdvance,
  onClose,
}: {
  modelLabel: string;
  result: ModelResult | undefined;
  selection: Selection;
  onAdvance: () => void;
  onClose: () => void;
}) {
  if (!result || result.state === "loading") {
    return (
      <span
        className="block bg-base-200 border border-base-300 rounded-lg px-6 py-5 text-[13px] text-secondary italic"
        style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
      >
        <span className="text-[10px] uppercase tracking-[0.12em] text-accent mr-3">{modelLabel}</span>
        loading…
      </span>
    );
  }
  if (result.state === "error") {
    return (
      <span
        className="block bg-base-200 border border-base-300 rounded-lg px-6 py-5 text-[13px] text-error"
        style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
      >
        <span className="text-[10px] uppercase tracking-[0.12em] text-accent mr-3">{modelLabel}</span>
        {result.message}
      </span>
    );
  }
  return (
    <ChainCard
      modelLabel={modelLabel}
      content={result.response}
      usage={result.response.usage}
      costUsd={result.response.costUsd}
      latencyMs={result.response.latencyMs}
      violations={result.response.violations}
      retried={result.response.retried}
      selection={selection}
      onAdvance={onAdvance}
      onClose={onClose}
    />
  );
}

/* ---------- Chain card ---------- */

function ChainCard({
  modelLabel,
  content,
  usage,
  costUsd,
  latencyMs,
  violations,
  retried,
  selection,
  onAdvance,
  onClose,
}: {
  modelLabel: string;
  content: { lemma?: string; pos: string; definition: string; example: string; clozeEn?: string; l1: string };
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  costUsd: number;
  latencyMs: number;
  violations: string[];
  retried: boolean;
  selection: Selection;
  onAdvance: () => void;
  onClose: () => void;
}) {
  const { stage, surface } = selection;
  const headword = (content.lemma ?? "").trim() || surface;
  const clozeEn = (content.clozeEn ?? "").trim();
  const l1 = content.l1;
  const filledCloze = clozeEn ? clozeEn.replace("___", l1) : "";
  const legacyExamples = (content as unknown as { examples?: string[] }).examples;
  const example = (content.example ?? legacyExamples?.[0] ?? "").trim();

  return (
    <span
      className="block bg-base-200 border border-base-300 rounded-lg overflow-hidden"
      style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
    >
      <span
        className="flex items-baseline justify-between gap-4 px-6 pt-3 pb-1 text-[10px] uppercase tracking-[0.12em] text-accent"
        style={{ fontFamily: MONO }}
      >
        <span>
          {modelLabel}
          {retried && <span className="ml-2 text-warning">retried</span>}
          {violations.length > 0 && (
            <span className="ml-2 text-error" title={violations.join('\n')}>
              {violations.length} violation{violations.length === 1 ? '' : 's'}
            </span>
          )}
        </span>
        <span className="text-secondary normal-case tracking-normal">
          {usage.promptTokens}→{usage.completionTokens} tok · ${costUsd.toFixed(5)} · {latencyMs}ms
        </span>
      </span>

      <span className="flex items-baseline justify-between gap-4 px-6 pt-1 pb-3">
        <span className="flex items-baseline gap-3 min-w-0">
          <span
            className="text-[22px] text-base-content"
            style={{ fontFamily: LITERATA, fontWeight: 500 }}
          >
            {headword}
          </span>
          <span
            className="text-[12px] text-primary"
            style={{ fontFamily: MONO }}
          >
            {content.pos}
          </span>
        </span>
        <button
          onClick={onClose}
          aria-label="Close"
          className="shrink-0 size-7 -mr-1.5 -mt-1 rounded text-secondary hover:text-base-content hover:bg-base-300/50 leading-none flex items-center justify-center text-[18px] transition-colors"
        >
          ×
        </button>
      </span>

      <span className="block px-6 pb-5 text-[14px] text-secondary leading-[1.6]">
        <span className="block">{content.definition}</span>

        <span
          key={stage}
          className="block mt-3 italic text-base-content/85 leading-[1.55] animate-[fadeIn_180ms_ease-out]"
          style={{ fontFamily: LITERATA }}
        >
          {stage === 1 && <>&ldquo;{example}&rdquo;</>}
          {stage === 2 && clozeEn && <>&ldquo;{clozeEn}&rdquo;</>}
          {stage === 2 && !clozeEn && <>&ldquo;{example}&rdquo;</>}
          {stage === 3 && filledCloze && (
            <>
              &ldquo;{filledCloze.split(l1)[0]}
              <strong className="not-italic font-medium text-primary">{l1}</strong>
              {filledCloze.split(l1).slice(1).join(l1)}&rdquo;
            </>
          )}
          {stage === 3 && !filledCloze && (
            <>
              <span className="text-[10px] uppercase tracking-[0.12em] text-accent mr-2 not-italic">
                English
              </span>
              <span className="not-italic text-base-content">{l1}</span>
            </>
          )}
        </span>
      </span>

      {stage < 3 && (
        <span className="flex items-baseline justify-end gap-4 border-t border-base-300/70 px-6 py-3">
          <button
            onClick={onAdvance}
            className="text-[12px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary transition-colors"
          >
            English →
          </button>
        </span>
      )}
    </span>
  );
}
