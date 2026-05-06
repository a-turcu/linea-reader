"use client";

import { useEffect, useState } from "react";
import type { ChainResponse } from "@/types/chain";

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

type ChainContent = {
  pos: string;
  forms?: string;
  definition: string;
  example: string;
  clozeEn?: string;
  l1: string;
};

const CHAIN: Record<string, ChainContent> = {
  streng: {
    pos: "adj.",
    definition: "Hard, zonder mildheid; met grote kou of grote regels.",
    example: "De leraar was streng maar rechtvaardig.",
    clozeEn: "The teacher was ___ but fair.",
    l1: "harsh",
  },
  bedekt: {
    pos: "adj.",
    definition: "Helemaal onder iets; met een laag erover.",
    example: "De velden waren bedekt met mist.",
    clozeEn: "The fields were ___ with fog.",
    l1: "covered",
  },
  verlaten: {
    pos: "adj.",
    definition: "Zonder mensen; leeg achtergelaten.",
    example: "Een verlaten station laat in de nacht.",
    clozeEn: "A ___ station late at night.",
    l1: "deserted",
  },
  bevroren: {
    pos: "adj.",
    definition: "Hard geworden door grote kou; veranderd in ijs.",
    example: "Het meer is bevroren; je kunt erop schaatsen.",
    clozeEn: "The lake is ___; you can skate on it.",
    l1: "frozen",
  },
  gewaarschuwd: {
    pos: "v.",
    definition: "Iemand op een gevaar wijzen voor het gebeurt.",
    example: "De buren hadden ons gewaarschuwd voor de hond.",
    clozeEn: "The neighbors had ___ us about the dog.",
    l1: "warned",
  },
  nieuwsgierigheid: {
    pos: "n.",
    definition: "De wens om iets nieuws te weten of te zien.",
    example: "Uit pure nieuwsgierigheid opende hij de brief.",
    clozeEn: "Out of pure ___ he opened the letter.",
    l1: "curiosity",
  },
  bedwingen: {
    pos: "v.",
    definition: "Iets sterks tegenhouden; niet laten gebeuren.",
    example: "Hij kon zijn lachen niet bedwingen.",
    clozeEn: "He couldn't ___ his laughter.",
    l1: "restrain",
  },
  schuilen: {
    pos: "v.",
    definition: "Op een veilige plek zitten om aan iets te ontkomen.",
    example: "We schuilden onder een brug voor de regen.",
    clozeEn: "We took ___ under a bridge from the rain.",
    l1: "shelter",
  },
  aarzelde: {
    pos: "v.",
    definition: "Niet meteen iets doen omdat je twijfelt.",
    example: "Hij aarzelde voor de open deur.",
    clozeEn: "He ___ in front of the open door.",
    l1: "hesitated",
  },
  voorzichtig: {
    pos: "adj.",
    definition: "Met aandacht zodat er niets misgaat.",
    example: "Loop voorzichtig op het ijs.",
    clozeEn: "Walk ___ on the ice.",
    l1: "carefully",
  },
  knerpte: {
    pos: "v.",
    definition: "Maakte een hard, kort geluid onder druk.",
    example: "De sneeuw knerpte onder zijn laarzen.",
    clozeEn: "The snow ___ under his boots.",
    l1: "crunched",
  },
  onbekende: {
    pos: "adj.",
    definition: "Niet eerder gezien of gekend.",
    example: "Een onbekende man stond op de stoep.",
    clozeEn: "An ___ man stood on the doorstep.",
    l1: "unknown",
  },
  overweldigend: {
    pos: "adj.",
    definition: "Zo groot of sterk dat je er niets tegen kunt doen.",
    example: "De stilte was overweldigend.",
    clozeEn: "The silence was ___.",
    l1: "overwhelming",
  },
  vluchtelingen: {
    pos: "n. pl.",
    definition: "Mensen die hun huis hebben verlaten om aan gevaar te ontkomen.",
    example: "De vluchtelingen kwamen uit het oosten.",
    clozeEn: "The ___ came from the east.",
    l1: "refugees",
  },
  fluisterde: {
    pos: "v.",
    definition: "Sprak heel zacht zodat anderen het niet horen.",
    example: "Ze fluisterde iets in zijn oor.",
    clozeEn: "She ___ something in his ear.",
    l1: "whispered",
  },
  ademde: {
    pos: "v.",
    definition: "Liet lucht in en uit de longen gaan.",
    example: "Hij ademde diep in.",
    clozeEn: "He ___ deeply in.",
    l1: "breathed",
  },
};

type Lemma = keyof typeof CHAIN;
type Segment = { text: string; lemma?: Lemma };
type Sentence = Segment[];
type Paragraph = Sentence[];

const PARAGRAPHS: Paragraph[] = [
  [
    [
      { text: "De winter van negentienhonderdvierenveertig was " },
      { text: "streng", lemma: "streng" },
      { text: "." },
    ],
    [
      { text: " De wegen waren " },
      { text: "bedekt", lemma: "bedekt" },
      { text: " met sneeuw, de schuren stonden er stil bij, en het dorp, dat anders altijd vol leven was, leek nu volkomen " },
      { text: "verlaten", lemma: "verlaten" },
      { text: "." },
    ],
    [{ text: " Niemand bewoog." }],
    [
      { text: " Een dunne rooklint kringelde uit één enkele schoorsteen, alsof het hele land zijn adem inhield en wachtte op iets dat niemand durfde te benoemen." },
    ],
  ],
  [
    [
      { text: "Michiel keek door het raam naar de " },
      { text: "bevroren", lemma: "bevroren" },
      { text: " rivier, die zich als een grijs lint door het witte landschap sneed en in de verte oploste in de mist boven de velden." },
    ],
    [
      { text: " Zijn vader had hem " },
      { text: "gewaarschuwd", lemma: "gewaarschuwd" },
      { text: "." },
    ],
    [{ text: " Meermaals zelfs." }],
    [
      { text: " Blijf binnen, had de man gezegd, blijf weg van de oever, blijf weg van het bos, en als je iets hoort dat je niet kent, dan moet je " },
      { text: "schuilen", lemma: "schuilen" },
      { text: " en je mond houden tot het voorbij is." },
    ],
  ],
  [
    [
      { text: "Maar de jongen kon zijn " },
      { text: "nieuwsgierigheid", lemma: "nieuwsgierigheid" },
      { text: " niet " },
      { text: "bedwingen", lemma: "bedwingen" },
      { text: "." },
    ],
    [
      { text: " Hij " },
      { text: "aarzelde", lemma: "aarzelde" },
      { text: " een ogenblik bij de deur, met zijn hand op de klink en zijn jas half dichtgeknoopt, en luisterde naar het kraken van het oude huis om hem heen." },
    ],
    [{ text: " Toen ging hij naar buiten." }],
    [
      { text: " De sneeuw " },
      { text: "knerpte", lemma: "knerpte" },
      { text: " onder zijn laarzen." },
    ],
  ],
  [
    [
      { text: "Aan de rand van het bos zag hij voetafdrukken die hij niet herkende, te groot voor een hert, te klein voor een paard, en hij volgde ze " },
      { text: "voorzichtig", lemma: "voorzichtig" },
      { text: ", met de wind in zijn rug en zijn hart bonzend in zijn keel." },
    ],
    [
      { text: " Tussen de bomen, half verscholen achter een omgevallen stam, zaten drie " },
      { text: "vluchtelingen", lemma: "vluchtelingen" },
      { text: "." },
    ],
    [{ text: " Een vrouw, een man, en een kind." }],
    [
      { text: " De vrouw " },
      { text: "fluisterde", lemma: "fluisterde" },
      { text: " iets in een taal die Michiel nog nooit had gehoord, en de " },
      { text: "onbekende", lemma: "onbekende" },
      { text: " klanken voelden tegelijk vreemd en bekend, alsof hij ze ergens in een droom al eens had ontmoet." },
    ],
  ],
  [
    [{ text: "Niemand zei iets." }],
    [
      { text: " Het kind " },
      { text: "ademde", lemma: "ademde" },
      { text: " snel, te snel, en de stilte tussen hen voelde " },
      { text: "overweldigend", lemma: "overweldigend" },
      { text: ", groter dan het bos, groter dan de oorlog die ergens daarbuiten verderging zonder dat zij er iets aan konden doen." },
    ],
    [{ text: " Michiel knielde." }],
    [
      { text: " Hij wist niet wat hij moest zeggen, dus zei hij niets, en zij zeiden ook niets terug, en op die manier — zonder taal, zonder belofte, zonder plan — sloten ze een afspraak die de rest van de winter zou bepalen." },
    ],
  ],
];

type DisplayLevel = 1 | 2 | 3 | 4 | 5;
type Stage = 1 | 2 | 3;

function initialStageFor(level: DisplayLevel): Stage {
  if (level <= 3) return 1;
  if (level === 4) return 2;
  return 3;
}

type Selection = {
  lemma: Lemma;
  word: string;
  paragraphIndex: number;
  sentenceIndex: number;
  stage: Stage;
};

function sentenceText(paragraph: Paragraph, sentenceIndex: number): string {
  return paragraph[sentenceIndex].map((seg) => seg.text).join("").trim();
}

export default function MockupPage() {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [resultsByLemma, setResultsByLemma] = useState<Record<string, ResultsByModel>>({});
  const [displayLevel, setDisplayLevel] = useState<DisplayLevel>(1);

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
    const { lemma, word, paragraphIndex, sentenceIndex } = selection;
    if (resultsByLemma[lemma]) return;

    const sentence = sentenceText(PARAGRAPHS[paragraphIndex], sentenceIndex);

    setResultsByLemma((prev) => ({
      ...prev,
      [lemma]: Object.fromEntries(MODELS.map((m) => [m.id, { state: "loading" }])) as ResultsByModel,
    }));

    MODELS.forEach((m) => {
      fetch("/api/chain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word, sentence, sourceLang: "nl", model: m.id }),
      })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
          return (await r.json()) as ChainResponse;
        })
        .then((response) => {
          setResultsByLemma((prev) => ({
            ...prev,
            [lemma]: { ...prev[lemma], [m.id]: { state: "ok", response } },
          }));
        })
        .catch((err) => {
          setResultsByLemma((prev) => ({
            ...prev,
            [lemma]: {
              ...prev[lemma],
              [m.id]: { state: "error", message: err instanceof Error ? err.message : String(err) },
            },
          }));
        });
    });
  }, [selection, resultsByLemma]);

  function handleWordClick(
    lemma: Lemma,
    word: string,
    paragraphIndex: number,
    sentenceIndex: number
  ) {
    setSelection({
      lemma,
      word,
      paragraphIndex,
      sentenceIndex,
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
        {PARAGRAPHS.map((para, pIdx) => {
          const activeInPara =
            selection && selection.paragraphIndex === pIdx ? selection : null;
          const activeResults = activeInPara ? resultsByLemma[activeInPara.lemma] : undefined;
          return (
            <ParagraphBlock
              key={pIdx}
              paragraph={para}
              paragraphIndex={pIdx}
              activeSelection={activeInPara}
              activeResults={activeResults}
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
  paragraph,
  paragraphIndex,
  activeSelection,
  activeResults,
  onWordClick,
  onAdvance,
  onClose,
}: {
  paragraph: Paragraph;
  paragraphIndex: number;
  activeSelection: Selection | null;
  activeResults: ResultsByModel | undefined;
  onWordClick: (
    lemma: Lemma,
    word: string,
    paragraphIndex: number,
    sentenceIndex: number
  ) => void;
  onAdvance: () => void;
  onClose: () => void;
}) {
  return (
    <p className="mb-7">
      {paragraph.map((sent, sIdx) => {
        const inline = (
          <SentenceInline
            key={`s-${sIdx}`}
            sentence={sent}
            paragraphIndex={paragraphIndex}
            sentenceIndex={sIdx}
            activeSelection={activeSelection}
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
  sentence,
  paragraphIndex,
  sentenceIndex,
  activeSelection,
  onWordClick,
}: {
  sentence: Sentence;
  paragraphIndex: number;
  sentenceIndex: number;
  activeSelection: Selection | null;
  onWordClick: (
    lemma: Lemma,
    word: string,
    paragraphIndex: number,
    sentenceIndex: number
  ) => void;
}) {
  return (
    <>
      {sentence.map((seg, j) =>
        seg.lemma ? (
          <UnderlinedWord
            key={j}
            word={seg.text}
            active={
              activeSelection?.word === seg.text &&
              activeSelection?.lemma === seg.lemma
            }
            onClick={() =>
              onWordClick(seg.lemma!, seg.text, paragraphIndex, sentenceIndex)
            }
          />
        ) : (
          <span key={j}>{seg.text}</span>
        )
      )}
    </>
  );
}

function UnderlinedWord({
  word,
  active,
  onClick,
}: {
  word: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <span
      data-word
      onClick={onClick}
      className={[
        "cursor-pointer",
        "underline decoration-dotted decoration-1 underline-offset-[5px]",
        "transition-[color,text-decoration-color] duration-200",
        active
          ? "text-primary decoration-primary"
          : "decoration-base-content/25 hover:decoration-base-content/55",
      ].join(" ")}
    >
      {word}
    </span>
  );
}

/* ---------- Chain card slot: handles loading/error per model ---------- */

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

/* ---------- Chain card: dictionary entry with 3-stage example morph ---------- */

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
  const { stage, word } = selection;
  // For verbs, the lemma is the infinitive ("schreeuwen") rather than the
  // inflected surface form ("schreeuwde"). Prefer the lemma in the header
  // so the learner sees the dictionary entry, not the conjugation.
  const headword = (content.lemma ?? "").trim() || word;
  const clozeEn = (content.clozeEn ?? "").trim();
  const l1 = content.l1;
  const filledCloze = clozeEn ? clozeEn.replace("___", l1) : "";
  // Tolerate legacy `examples[]` shape from a stale API route (pre dev-server reload).
  const legacyExamples = (content as unknown as { examples?: string[] }).examples;
  const example = (content.example ?? legacyExamples?.[0] ?? "").trim();

  return (
    <span
      className="block bg-base-200 border border-base-300 rounded-lg overflow-hidden"
      style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
    >
      {/* Model + usage badge */}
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

      {/* Header */}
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

      {/* Body: definition + morphing example slot */}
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

      {/* Footer: single advance button bottom-right; disappears at stage 3 */}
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
