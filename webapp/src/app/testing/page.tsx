"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { ChainResponse } from "@/types/chain";
import type { GroupResponse, GroupAnnotation } from "@/types/group";

type Language = "nl" | "de" | "es" | "fr" | "it";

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

/* ---------- Types ---------- */

type ParagraphItem =
  | { kind: "header"; label: string }
  | { kind: "sentence"; text: string; annotation?: string };

type ParagraphData = Array<ParagraphItem>;

/* ---------- Source text ---------- */

const PARAGRAPHS_DE: ParagraphData[] = [
  [
    { kind: "header", label: "Perfekt mit haben" } as const,
    { kind: "sentence", text: "Er hat die Arbeit gemacht.", annotation: "Group: perfect | lemma: machen | surface: hat gemacht" } as const,
    { kind: "header", label: "Perfekt mit „sein" },
    { kind: "sentence", text: "Er ist nach Hause gegangen.", annotation: "Group: perfect | lemma: gehen | surface: ist gegangen" },
    { kind: "header", label: "Passiv (werden + Partizip)" },
    { kind: "sentence", text: "Das Buch wird gelesen.", annotation: "Group: passive | lemma: lesen | surface: wird gelesen" },
    { kind: "sentence", text: "Das Buch ist gelesen worden.", annotation: "Group: passive | lemma: lesen | surface: ist gelesen worden" },
    { kind: "header", label: "Negativkontrolle (keine Gruppen erwartet)" },
    { kind: "sentence", text: "Der Junge liest ein Buch.", annotation: "No groups — simple present" },
    { kind: "header", label: "Futur (werden + Infinitiv)" },
    { kind: "sentence", text: "Er wird morgen anrufen.", annotation: "Group: future | lemma: anrufen | surface: wird anrufen" },
    { kind: "header", label: "Futur Passiv (werden + werden + Partizip)" },
    { kind: "sentence", text: "Er wird angerufen werden.", annotation: "Group: future | lemma: anrufen | surface: wird angerufen werden" },
    { kind: "header", label: "Trennbare Verben" },
    { kind: "sentence", text: "Er ruft an.", annotation: "Group: separable | lemma: anrufen | surface: ruft an" },
    { kind: "sentence", text: "Er hat sich gemeldet.", annotation: "Group: perfect | lemma: melden | surface: hat gemeldet" },
    { kind: "header", label: "Adjektivisches Partizip (sollte NICHT gruppieren)" },
    { kind: "sentence", text: "Er ist besorgt.", annotation: "besorgt = worried, not perfect of besorgen" },
    { kind: "header", label: "Satz mit mehreren Gruppen" },
    { kind: "sentence", text: "Er hat die Arbeit gemacht, aber das Buch wurde gelesen.", annotation: "Group: perfect | lemma: machen | surface: hat gemacht + Group: passive | lemma: lesen | surface: wurde gelesen" },
  ],
];

const PARAGRAPHS_NL: ParagraphData[] = [
  [
    { kind: "header", label: "Perfect with \"hebben\" (aux + past participle)" },
    { kind: "sentence", text: "Hij heeft de brief gelezen.", annotation: "Group: perfect | lemma: lezen | surface: heeft gelezen — object between aux and participle" },
    { kind: "header", label: "Perfect with \"zijn\" (aux + past participle)" },
    { kind: "sentence", text: "Zij is naar huis gegaan.", annotation: "Group: perfect | lemma: gaan | surface: is gegaan" },
    { kind: "header", label: "Passive (worden + past participle)" },
    { kind: "sentence", text: "De brief werd geschreven.", annotation: "Group: passive | lemma: schrijven | surface: werd geschreven" },
    { kind: "sentence", text: "Het boek werd door de leraar voorgelezen.", annotation: "Group: passive | lemma: voorlezen | surface: werd voorgelezen — agent PP, separable verb" },
    { kind: "header", label: "Negative controls (no groups expected)" },
    { kind: "sentence", text: "De jongen leest een boek.", annotation: "No groups — simple present" },
    { kind: "header", label: "Adjectival participle false positive (should NOT group)" },
    { kind: "sentence", text: "Hij is bezorgd.", annotation: "\"bezorgd\" = worried, not perfect of \"bezorgen\"" },
    { kind: "header", label: "Separable — opbellen in present" },
    { kind: "sentence", text: "Hij belt zijn moeder elke zondagavond op.", annotation: "Group: separable | lemma: opbellen | surface: belt op" },
    { kind: "header", label: "Periphrastic future (zal + infinitive)" },
    { kind: "sentence", text: "Hij zal komen.", annotation: "Group: future | lemma: komen | surface: zal komen" },
    { kind: "header", label: "Reflexive verbs" },
    { kind: "sentence", text: "Hij herinnert zich aan het verleden.", annotation: "Group: reflexive | lemma: herinneren | surface: herinnert zich" },
  ],
];

const PARAGRAPHS_ES: ParagraphData[] = [
  [
    { kind: "header", label: "Pretérito perfecto (haber + participio)" },
    { kind: "sentence", text: "He comido pan.", annotation: "Group: perfect | lemma: comer | surface: He comido" },
    { kind: "header", label: "Presente continuo (estar + gerundio)" },
    { kind: "sentence", text: "Estoy comiendo.", annotation: "Group: progressive | lemma: comer | surface: Estoy comiendo" },
    { kind: "header", label: "Voz pasiva (ser + participio)" },
    { kind: "sentence", text: "El libro fue leído.", annotation: "Group: passive | lemma: leer | surface: fue leído" },
    { kind: "header", label: "Futuro (ir + a + infinitivo)" },
    { kind: "sentence", text: "Voy a salir.", annotation: "Group: future | lemma: salir | surface: Voy a salir" },
    { kind: "header", label: "Verbos modales" },
    { kind: "sentence", text: "Puedo hacerlo.", annotation: "Group: modal | lemma: hacer | surface: Puedo hacerlo" },
    { kind: "sentence", text: "Debo terminar.", annotation: "Group: modal | lemma: terminar | surface: Debo terminar" },
    { kind: "header", label: "Verbos reflexivos" },
    { kind: "sentence", text: "Me levanto temprano.", annotation: "Group: reflexive | lemma: levantar | surface: Me levanto" },
    { kind: "header", label: "Controles negativos" },
    { kind: "sentence", text: "Yo como pan.", annotation: "No groups — presente simple" },
    { kind: "sentence", text: "Se dice que es verdad.", annotation: "Se impersonal — no grupo reflexivo" },
  ],
];

const PARAGRAPHS_FR: ParagraphData[] = [
  [
    { kind: "header", label: "Passé composé avec avoir (avoir + participe passé)" },
    { kind: "sentence", text: "J'ai mangé du pain.", annotation: "Group: perfect | lemma: manger | surface: ai mangé" },
    { kind: "header", label: "Passé composé avec être (être + participe passé)" },
    { kind: "sentence", text: "Je suis allé au marché.", annotation: "Group: perfect | lemma: aller | surface: suis allé" },
    { kind: "header", label: "Voix passive (être + participe passé)" },
    { kind: "sentence", text: "Le livre a été vendu.", annotation: "Group: passive | lemma: vendre | surface: a été vendu" },
    { kind: "header", label: "Futur proche (aller + infinitif)" },
    { kind: "sentence", text: "Je vais manger.", annotation: "Group: future | lemma: manger | surface: vais manger" },
    { kind: "header", label: "Verbes modaux" },
    { kind: "sentence", text: "Je peux le faire.", annotation: "Group: modal | lemma: faire | surface: peux faire | modal: pouvoir" },
    { kind: "sentence", text: "Je dois partir.", annotation: "Group: modal | lemma: partir | surface: dois partir | modal: devoir" },
    { kind: "header", label: "Verbes réfléchis" },
    { kind: "sentence", text: "Je me suis levé.", annotation: "Group: reflexive | lemma: lever | surface: me suis levé" },
    { kind: "header", label: "Contrôles négatifs" },
    { kind: "sentence", text: "Je mange une pomme.", annotation: "No groups — présent simple" },
    { kind: "sentence", text: "Il est grand.", annotation: "No groups — adjectival être" },
  ],
];

const PARAGRAPHS_IT: ParagraphData[] = [
  [
    { kind: "header", label: "Passato prossimo con avere (avere + participio passato)" },
    { kind: "sentence", text: "Ho mangiato la mela.", annotation: "Group: perfect | lemma: mangiare | surface: Ho mangiato" },
    { kind: "header", label: "Passato prossimo con essere (essere + participio passato)" },
    { kind: "sentence", text: "Sono andato al mercato.", annotation: "Group: perfect | lemma: andare | surface: Sono andato" },
    { kind: "header", label: "Voce passiva (essere + stato + participio)" },
    { kind: "sentence", text: "Il libro è stato venduto.", annotation: "Group: passive | lemma: vendere | surface: è stato venduto" },
    { kind: "header", label: "Futuro (andare + a + infinito)" },
    { kind: "sentence", text: "Vado a mangiare.", annotation: "Group: future | lemma: mangiare | surface: Vado a mangiare" },
    { kind: "header", label: "Verbi modali" },
    { kind: "sentence", text: "Posso farlo.", annotation: "Group: modal | lemma: fare | surface: Posso farlo | modal: potere" },
    { kind: "sentence", text: "Devo partire.", annotation: "Group: modal | lemma: partire | surface: Devo partire | modal: dovere" },
    { kind: "header", label: "Progressivo (stare + gerundio)" },
    { kind: "sentence", text: "Sto parlando.", annotation: "Group: progressive | lemma: parlare | surface: Sto parlando" },
    { kind: "header", label: "Verbi riflessivi" },
    { kind: "sentence", text: "Mi sono svegliato.", annotation: "Group: reflexive | lemma: svegliare | surface: Mi sono svegliato" },
    { kind: "header", label: "Controlli negativi" },
    { kind: "sentence", text: "Mangio una mela.", annotation: "No groups — presente semplice" },
    { kind: "sentence", text: "Si dice che è vero.", annotation: "No groups — si impersonale" },
  ],
];

const PARAGRAPHS: { de: ParagraphData[]; nl: ParagraphData[]; es: ParagraphData[]; fr: ParagraphData[]; it: ParagraphData[] } = {
  de: PARAGRAPHS_DE,
  nl: PARAGRAPHS_NL,
  es: PARAGRAPHS_ES,
  fr: PARAGRAPHS_FR,
  it: PARAGRAPHS_IT,
};

/* ---------- Tokenization (sidecar-driven) ---------- */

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

/* ---------- Page ---------- */

export default function MockupPage() {
  const [lang, setLang] = useState<Language>("de");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [resultsByKey, setResultsByKey] = useState<Record<string, ResultsByModel>>({});
  const [displayLevel, setDisplayLevel] = useState<DisplayLevel>(1);
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);

  const [groupingsByKey, setGroupingsByKey] = useState<Record<string, GroupResponse>>({});

  useEffect(() => {
    let cancelled = false;
    const currentParagraphs = PARAGRAPHS[lang];
    currentParagraphs.forEach((para, pi) => {
      para.forEach((item, si) => {
        if (item.kind !== "sentence") return;
        const key = `${lang}:${pi}:${si}`;
        fetch("/api/group", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lang, text: item.text }),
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
  }, [lang]);

  const resolved = useMemo<(ResolvedParagraph | null)[]>(() => {
    return PARAGRAPHS[lang].map((para, pi) => {
      const sentences: ResolvedSentence[] = [];
      for (let si = 0; si < para.length; si++) {
        const item = para[si];
        if (item.kind !== "sentence") continue;
        const key = `${lang}:${pi}:${si}`;
        const grouping = groupingsByKey[key];
        if (!grouping) return null;
        sentences.push({ tokens: buildTokens(item.text, grouping, key), annotation: item.annotation, originalIndex: si });
      }
      return sentences;
    });
  }, [lang, groupingsByKey]);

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
    const { cacheKey, surface, paragraphIndex, sentenceIndex, tokenPos } = selection;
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

    const para = PARAGRAPHS[lang][paragraphIndex] as ParagraphItem[];
    const sent = para[sentenceIndex] as { kind: "sentence"; text: string };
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
        body: JSON.stringify({ word: selection.lemma, sentence, sourceLang: lang, construction: surface, model: m.id }),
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

    let tense: string | undefined;
    let modal: string | undefined;
    let reflexive: boolean | undefined;
    let groupType: string | undefined;
    if (isGroup && token.groupKey) {
      const key = `${lang}:${paragraphIndex}:${sentenceIndex}`;
      const grouping = groupingsByKey[key];
      const parts = token.groupKey.split(':');
      const gId = parts[parts.length - 1]; // Last part is group id (e.g., "g1")
      const groupsForSentence = grouping?.groups ?? [];
      const ann = groupsForSentence.find((g) => g.id === gId);
      if (ann) {
        tense = ann.tense;
        modal = ann.modal;
        reflexive = ann.reflexive;
        groupType = ann.type;
      }
    } else if (token.tokenPos?.startsWith('V')) {
      // Single verb - get tense from token morphology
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
      stage: initialStageFor(displayLevel),
      tense,
      modal,
      reflexive,
      groupType,
      tokenPos: token.tokenPos,
    });
  }

  const advance = () =>
    setSelection((s) =>
      s ? { ...s, stage: Math.min(s.stage + 1, 3) as Stage } : s,
    );
  const close = () => setSelection(null);

  return (
    <div className="min-h-screen bg-base-100 text-base-content">
      <div className="fixed top-3 right-3 z-50 flex items-center gap-3">
        <div
          className="flex items-center gap-2 bg-base-200/90 backdrop-blur border border-base-300 rounded-full px-2 py-1.5 text-[11px]"
          style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
        >
          <span className="uppercase tracking-[0.12em] text-[9px] text-accent px-1.5">Lang</span>
          {(["de", "nl", "es", "fr", "it"] as Language[]).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className={[
                "size-6 rounded-full text-[10px] transition-colors",
                l === lang
                  ? "bg-primary text-primary-content"
                  : "text-secondary hover:bg-base-300/60",
              ].join(" ")}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <DisplayLevelPicker level={displayLevel} onChange={setDisplayLevel} />
      </div>
      <article
        className="px-8 py-20 max-w-[64ch] mx-auto text-[18px] leading-[1.75]"
        style={{ fontFamily: LITERATA }}
      >
        {resolved.map((para, pIdx) => {
          if (!para) {
            return (
              <Fragment key={pIdx}>
                {PARAGRAPHS[lang][pIdx].map((item: ParagraphItem, i) => {
                  if (item.kind === "header") {
                    return <p key={i} className="mb-7 text-[13px] text-accent uppercase tracking-[0.1em]">{item.label}</p>;
                  }
                  return <p key={i} className="mb-7 opacity-50">{item.text}</p>;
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
              lang={lang}
              paragraph={para}
              paragraphItems={PARAGRAPHS[lang][pIdx]}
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
  lang,
  paragraph,
  paragraphItems,
  paragraphIndex,
  activeSelection,
  activeResults,
  hoveredGroup,
  setHoveredGroup,
  onWordClick,
  onAdvance,
  onClose,
}: {
  lang: Language;
  paragraph: ResolvedParagraph;
  paragraphItems: ParagraphItem[];
  paragraphIndex: number;
  activeSelection: Selection | null;
  activeResults: ResultsByModel | undefined;
  hoveredGroup: string | null;
  setHoveredGroup: (k: string | null) => void;
  onWordClick: (token: WordToken, paragraphIndex: number, sentenceIndex: number) => void;
  onAdvance: () => void;
  onClose: () => void;
}) {
  // Build a map from sentence text → annotation
  const annotationFor = new Map<string, string>();
  for (const item of paragraphItems) {
    if (item.kind === "sentence" && item.annotation) {
      annotationFor.set(item.text, item.annotation);
    }
  }

  // Track which sentence indices have headers
  let headerSentences = new Set<number>();
  for (let i = 0; i < paragraphItems.length; i++) {
    if (paragraphItems[i].kind === "header") {
      // Next sentence gets the header
      for (let j = i + 1; j < paragraphItems.length; j++) {
        if (paragraphItems[j].kind === "sentence") {
          headerSentences.add(j);
          break;
        }
      }
    }
  }

  // Find header label for a given sentence index
  const headerFor = (si: number): string | null => {
    // Walk backward to find nearest header
    for (let i = si; i >= 0; i--) {
      const item = paragraphItems[i];
      if (item?.kind === "header") {
        return item.label;
      }
    }
    return null;
  };

  let sentenceCounter = 0;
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
              lang={lang}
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
                <div className="block mt-1 text-[12px] text-secondary italic" style={{ fontFamily: MONO }}>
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
        return (
          <span key={`s-${sIdx}`}>
            {headerSentences.has(sIdx) && headerLabel && (
              <div className="block mt-4 mb-1 text-[11px] uppercase tracking-[0.12em] text-accent font-medium">
                {headerLabel}
              </div>
            )}
            {inline}
            {annotation && (
              <div className="block mt-1 text-[12px] text-secondary italic" style={{ fontFamily: MONO }}>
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
  lang,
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
  lang: Language;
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
  content: { lemma?: string; pos: string; definition: string; example: string; clozeEn?: string; l1: string; tense?: string; modal?: string; reflexive?: boolean };
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  costUsd: number;
  latencyMs: number;
  violations: string[];
  retried: boolean;
  selection: Selection;
  onAdvance: () => void;
  onClose: () => void;
}) {
  const { stage, surface, head, lemma, groupType } = selection;
  // For xcomp (future with content verb like "zou willen weten"), show head (the content verb).
  // For others (reflexive, separable, etc.), show lemma (dictionary form).
  const isXcomp = groupType === 'future' && head && head !== lemma;
  const headword = isXcomp ? head : ((content.lemma ?? "").trim() || lemma || surface);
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
        <span className="flex items-baseline gap-3 min-w-0 flex-wrap">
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
            {(() => {
              const modifiers: string[] = [];
              const isVerb = content.pos.startsWith('v');
              if (isVerb && selection.tense) modifiers.push(selection.tense);
              if (selection.modal) modifiers.push(selection.modal);
              if (selection.reflexive) modifiers.push('reflexive');
              if (selection.groupType === 'separable') modifiers.push('scheidbaar');
              return modifiers.length > 0 ? (
                <span className="ml-1.5 text-[10px] text-secondary normal-case font-sans">
                  {' · '}{modifiers.join(' · ')}
                </span>
              ) : null;
            })()}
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
        {content.definition && <span className="block">{content.definition}</span>}

        {(example || clozeEn) && (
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
        )}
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