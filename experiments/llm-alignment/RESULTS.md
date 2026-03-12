# LLM-Based Word Alignment: Research Results

**Date:** 2026-03-11
**Goal:** Can we replace SimAlign (LaBSE embeddings + GPU server) with LLM calls via Groq for word alignment, enabling a fully serverless architecture?

## Background

Our interlinear reader shows word-level alignments between source text (Dutch/Italian) and English translations. Currently this requires SimAlign running on a GPU server. We explored whether an LLM (gpt-oss-120b on Groq) can produce comparable alignments using only API calls.

Word alignment is hard because of:
- One-to-many mappings (compound words: "fietsenstalling" → "bicycle parking area")
- Many-to-one mappings (compound verbs: "heb...gelezen" → "read")
- Many-to-many mappings (separable verbs: "bel...op" → "will call")
- Word order differences (Dutch V2: "Gisteren heb ik..." → "Yesterday I...")
- Idioms with no word-level correspondence
- Unaligned words (articles, particles)

## Experiment Design

15 test cases covering all the above difficulties, drawn from Dutch and Italian. Three prompt approaches tested, two models compared.

### Prompt Approaches

1. **Index-Based JSON** — LLM outputs `[[srcIdx, tgtIdx], ...]` pairs
2. **Word-Mapping (arrows)** — LLM outputs `source_word -> target_word` lines
3. **Tagged-Inline (groups)** — LLM tags both sentences with `[N:word]` group markers

### Models

- **llama-3.3-70b-versatile** (Groq) — our existing translation model
- **openai/gpt-oss-120b** (Groq) — with reasoning_effort: none/low/medium/high

## Phase 1: Prompt Approach Comparison

Tested all 3 approaches on both models (no reasoning effort parameter).

**Winner: Word-Mapping (Approach 2)** — most natural for LLMs, reliable parsing, good many-to-many support via comma syntax.

| Approach | Strengths | Weaknesses |
|----------|-----------|------------|
| Index-Based | Clean JSON, easy parsing | LLMs miscount indices on long sentences |
| **Word-Mapping** | **Natural for LLMs, reliable, graceful errors** | Occasionally misses restructured mappings |
| Tagged-Inline | Best many-to-many | Over-groups on complex sentences, slowest |

**gpt-oss-120b >> llama-3.3-70b** across all approaches. Llama confused indices, hallucinated mappings, and created 57 spurious pairs on one complex sentence.

## Phase 2: SimAlign vs LLM + Reasoning Levels

Compared word-mapping approach (gpt-oss-120b) at all reasoning levels against SimAlign as ground truth, measuring F1 score, latency, tokens, and cost.

### Aggregate Results (15 test cases)

| Method | Avg Latency | Avg F1 | Prompt Tokens | Completion Tokens | Reasoning Tokens | Total Cost |
|--------|-------------|--------|---------------|-------------------|-----------------|------------|
| **SimAlign** | **265ms** | ref | - | - | - | **$0** |
| gpt-oss (none) | 1,126ms | 0.88 | 4,243 | 4,878 | 4,369 | $0.008 |
| gpt-oss (low) | **536ms** | 0.87 | 4,243 | 2,729 | 2,226 | **$0.005** |
| gpt-oss (medium) | 1,039ms | 0.87 | 4,243 | 4,804 | 4,297 | $0.008 |
| gpt-oss (high) | 2,359ms | **0.90** | 3,931 | 12,819 | 12,394 | $0.020 |

Notes:
- `none` and `medium` produce nearly identical results — gpt-oss appears to default to medium-level reasoning internally
- `low` is fastest and cheapest but misses compound words
- `high` is best on hard restructuring cases but 4x more expensive, and timed out on the longest sentence

### Cost Extrapolation: 300-Page Book

Assumptions: ~12 sentences/page = 3,600 sentences, ~10 source tokens/sentence average.

| Method | Cost per Book | Time (sequential) | Avg Tokens/Sentence |
|--------|--------------|-------------------|---------------------|
| **SimAlign** | **$0** (self-hosted GPU) | **16 min** | - |
| gpt-oss (none) | $1.94 | 68 min | 283 prompt + 325 completion |
| **gpt-oss (low)** | **$1.17** | **32 min** | 283 prompt + 182 completion |
| gpt-oss (medium) | $1.91 | 62 min | 283 prompt + 320 completion |
| gpt-oss (high) | $5.14 | 142 min | 281 prompt + 916 completion |

Groq pricing used: $0.30/M input, $0.50/M output, $1.50/M reasoning tokens.

## Interesting Examples

### Perfect match — filler words with heavy reordering
```
src: Nou  dat  weet  ik  eigenlijk  niet
tgt: Well  I  don't  actually  know  that

SimAlign:       Nou→Well  dat→that  weet→know  ik→I  eigenlijk→actually  niet→don't
gpt-oss (all):  Nou→Well  dat→that  weet→know  ik→I  eigenlijk→actually  niet→don't  ✅ F1=1.00
```

### Compound word 1-to-3 — low reasoning fails
```
src: De  fietsenstalling  was  vol
tgt: The  bicycle  parking  area  was  full

SimAlign:        De→The  fietsenstalling→bicycle,parking,area  was→was  vol→full
gpt-oss (none):  De→The  fietsenstalling→bicycle,parking,area  was→was  vol→full  ✅ F1=1.00
gpt-oss (low):   De→The  was→was  vol→full  (MISSED fietsenstalling entirely)     ❌ F1=0.67
```

### Separable verb — defensible disagreement
```
src: Ik  bel  je  morgen  op
tgt: I  will  call  you  tomorrow

SimAlign:        Ik→I,will  bel→call  je→you  morgen→tomorrow
gpt-oss (none):  Ik→I  bel→call  je→you  morgen→tomorrow  op→call   F1=0.80
gpt-oss (high):  Ik→I  bel→call  je→you  morgen→tomorrow  op→will   F1=0.80
```
SimAlign links subject to auxiliary (embedding similarity). LLM links separated prefix to verb (linguistic reasoning). Both defensible.

### Possessive restructuring — high reasoning shines
```
src: Het  boek  van  mijn  vader  lag  op  tafel
tgt: My  father's  book  was  on  the  table

SimAlign:        boek→book  mijn→My  vader→father's  lag→was  op→on,the  tafel→table
gpt-oss (none):  boek→book  van,mijn,vader→father's  lag→was  op→on  tafel→table      F1=0.71
gpt-oss (high):  boek→book  mijn→My  vader→father's  lag→was  op→on  tafel→table      F1=0.92
```
High reasoning correctly separated mijn→My from vader→father's instead of lumping them together.

### Italian reflexive — over-merging vs precision
```
src: Mi  sono  svegliato  presto  stamattina
tgt: I  woke  up  early  this  morning

SimAlign:        Mi→I  svegliato→woke,up  presto→early  stamattina→this,morning
gpt-oss (none):  Mi,sono,svegliato→I,woke,up (9 pairs!)  presto→early  stamattina→this,morning  F1=0.67
gpt-oss (high):  Mi→I  sono→woke,up  svegliato→woke,up  presto→early  stamattina→this,morning   F1=0.86
```

### Idioms — everyone struggles
```
src: Hij  stak  de  hand  in  eigen  boezem
tgt: He  looked  at  his  own  faults

SimAlign:        Hij→He  stak→looked,at  eigen→his,own  boezem→faults
gpt-oss (none):  Hij→He  stak→looked  in→at  eigen→his,own  boezem→faults  F1=0.83
```
SimAlign links stak→at (embedding), LLM links in→at (literal). Neither is wrong.

## Phase 3: Expression Detection as Preprocessing

Explored whether detecting multi-word expressions (idioms, separable verbs, compound tenses, phrasal verbs) before alignment improves quality. Two approaches tested, both using gpt-oss-120b with bilateral expression detection (source AND target).

### Approaches

1. **Expression-Context** — Detect expressions in both sentences in a first LLM call, then feed them as linguistic context to the alignment LLM (2 sequential calls)
2. **Expression-PostProcess** — Run baseline alignment and expression detection in parallel, then post-process: propagate alignments to unaligned words within detected expressions (2 parallel calls)

### Expression Detection Quality

The detection prompt reliably identifies:
- Separable verbs: "bel ... op" → opbellen (to call)
- Compound tenses: "heb ... gelezen" → perfect tense, "had ... been ... thinking"
- Idioms: "Non ... vedo ... l'ora" → can't wait
- Phrasal verbs in English: "woke ... up", "looked ... at", "can't ... wait"

Bilateral detection (both source and target) is valuable — knowing "woke up" is a phrasal verb in the target helps the LLM correctly align "svegliato → woke, up" instead of over-linking "Mi, sono, svegliato → I, woke, up".

Occasional false positives: "lag op tafel" (lay on table) was incorrectly detected as separable verb "opliggen".

### Aggregate Results (15 test cases)

| Method | Avg F1 | Avg Latency | Wins | Prompt Tokens | Completion Tokens |
|--------|--------|-------------|------|---------------|-------------------|
| **Baseline** | 0.90 | **962ms** | 2 | 4,243 | 4,801 |
| **Expr-Context** | **0.92** | 3,108ms | **2** | 14,387 | 12,877 |
| Expr-PostProcess | 0.87 | 1,780ms | 1 | 11,428 | 11,306 |
| Ties | | | 11 | | |

### Where Expression-Context Helped

**Italian reflexive** — biggest improvement (F1 0.67 → 1.00):
```
src: Mi  sono  svegliato  presto  stamattina
tgt: I  woke  up  early  this  morning
Detected: [SRC] "Mi ... sono ... svegliato" = I woke up  |  [TGT] "woke ... up" = phrasal verb

Baseline:      Mi,sono,svegliato → I,woke,up (9 pairs!)  presto→early  stamattina→this,morning  F1=0.67
Expr-Context:  Mi→I  svegliato→woke,up  presto→early  stamattina→this,morning                   F1=1.00 ✅
```

**Italian idiom** — reduced over-linking (F1 0.60 → 0.80):
```
src: Non  vedo  l'ora  di  partire
tgt: I  can't  wait  to  leave
Detected: [SRC] "Non ... vedo ... l'ora" = can't wait  |  [TGT] "can't ... wait" = idiom

Baseline:      Non→can't  vedo→can't  l'ora→wait  di→to  partire→leave       F1=0.60
Expr-Context:  Non→can't  vedo→wait  l'ora→wait  di→to  partire→leave        F1=0.80 ✅
```

### Where Expression-Context Hurt

**Possessive restructuring** — added spurious Het→the mapping (F1 0.92 → 0.80):
```
Baseline:      boek→book  mijn→My  vader→father's  lag→was  op→on  tafel→table          F1=0.92
Expr-Context:  Het→the  boek→book  van→father's  mijn→My  vader→father's  lag→was  ...  F1=0.80
```

### Why Post-Processing Failed

The post-process approach (F1 0.87, below baseline) has a structural problem: it can only **add** pairs, never **remove** wrong ones. When the baseline over-links (e.g., "Mi, sono, svegliato → I, woke, up"), post-processing can't fix it. Worse, when expression words like "de" and "hand" in the Dutch idiom are unaligned, propagation links them to ALL targets of other expression words, creating a cartesian product of spurious pairs (6 → 14 pairs, F1 0.83 → 0.50).

### Conclusions on Expression Detection

1. **Bilateral expression detection is a good idea** — detecting phrasal verbs/idioms in the target is as valuable as detecting them in the source
2. **Expression-context (preprocessing) works, post-processing doesn't** — providing expressions as context lets the LLM make better decisions; fixing after the fact mostly adds noise
3. **Net gain is modest** (+0.02 avg F1) at significant cost (3x latency, ~3x tokens)
4. **Best value: use expression detection selectively** — the biggest wins are on idioms and reflexive constructions where baseline badly over-links. For simple sentences it adds cost without benefit

## Phase 4: Cross-Provider Model Comparison

Tested the word-mapping prompt across seven models from four providers, all compared against SimAlign as ground truth. Models ranged from cheap/fast (gpt-4.1-nano) to "smart but concise" (gpt-4.1-mini, qwen3-32b with thinking disabled).

### Models Tested

| Model | Provider | Pricing (input/output per M) | Notes |
|-------|----------|------------------------------|-------|
| gpt-oss-120b | Groq | $0.15 / $0.60 | Current best, 120B MoE |
| gpt-4.1-nano | OpenAI | $0.10 / $0.40 | Cheapest OpenAI |
| gpt-4.1-mini | OpenAI | $0.40 / $1.60 | Mid-tier, better structured output |
| gemini-2.5-flash-lite | Google | $0.10 / $0.40 | Fastest cheap model |
| deepseek-v3 | DeepSeek | $0.28 / $0.42 | DeepSeek-chat |
| qwen3-32b | Groq | $0.29 / $0.59 | Thinking disabled via /no_think |

Also tested but dropped: **Gemini 2.5 Flash** (thinking_budget=0) — hit aggressive rate limits (429 errors) after 6 calls, and massively over-linked on idioms (31 pairs) and literary Dutch (53 pairs). Not viable.

### Aggregate Results (15 test cases)

| Model | Avg F1 | Avg Latency | Compl Tokens/sent | Cost/Book | Notes |
|-------|--------|-------------|-------------------|-----------|-------|
| **gpt-oss-120b** | **0.89** | 862ms | 322 | **$0.85** | Quality leader |
| gemini-2.5-flash-lite | 0.87* | 749ms | 30 | $0.13 | *Only 6/15 cases (rate limited) |
| deepseek-v3 | 0.79 | 2,883ms | 29 | $0.26 | Best on literary Dutch |
| gpt-4.1-mini | 0.77 | 955ms | 25 | $0.46 | Got compounds, failed idioms |
| gpt-4.1-nano | 0.77 | 646ms | 28 | $0.12 | Same F1 as mini at 1/4 cost |
| qwen3-32b | 0.75 | **243ms** | 33 | $0.31 | Fastest, worst quality |

### Key Observation: Verbosity Correlates with Quality

gpt-oss-120b produces **~322 completion tokens per sentence** vs ~28 for the cheaper models — it's actually reasoning through the alignment, while the others output quick terse mappings and skip hard cases. No "smart but concise" sweet spot was found.

### Per-Case Analysis

**Where cheaper models matched gpt-oss-120b (F1=1.00 for all):**
- Simple 1:1 alignment
- Compound past tense (all except DeepSeek and Qwen3)
- Article + preposition contraction

**Where gpt-oss-120b clearly won:**
```
Compound word "fietsenstalling" → "bicycle parking area" (1-to-3):
  gpt-oss-120b:  fietsenstalling → bicycle, parking, area     F1=1.00
  gpt-4.1-mini:  fietsenstalling → bicycle, parking, area     F1=1.00 ✅
  gpt-4.1-nano:  (MISSED entirely)                             F1=0.67
  qwen3-32b:     (MISSED entirely)                             F1=0.67
  deepseek:      fietsenstalling → bicycle, parking, area     F1=1.00 ✅

Italian reflexive "Mi sono svegliato" → "I woke up":
  gpt-oss-120b:  Mi→I  stamattina→this,morning  (missed svegliato)  F1=0.80
  deepseek:      Mi→I  sono→woke,up  svegliato→woke,up             F1=0.86 ✅ (best!)
  qwen3-32b:     Mi→I  sono→woke,up  svegliato→woke,up             F1=0.67
  gpt-4.1-mini:  Mi→I  presto→early  (skipped reflexive!)           F1=0.50
  gpt-4.1-nano:  Mi→I  presto→early  (skipped reflexive!)           F1=0.50

Italian double negation "Non ho visto nessuno" → "I didn't see anyone":
  gpt-oss-120b:  Non→didn't  visto→see  nessuno→anyone              F1=0.86
  qwen3-32b:     Non→I,didn't  ho→I,didn't  visto→see  nessuno→anyone  F1=0.80
  deepseek:      Ho→didn't,see  visto→didn't,see (over-linked)      F1=0.40
  gpt-4.1-mini:  Non→I  nessuno→anyone (only 2 pairs!)              F1=0.33
```

**Where DeepSeek surprised (best of all models):**
```
Literary Dutch (long sentence):
  deepseek-v3:  F1=0.89  (best! got er→been, lang→for,a,long,time)
  gpt-oss-120b: F1=0.86
  gpt-4.1-nano: F1=0.62  (garbled mappings)
  gpt-4.1-mini: F1=0.55  (massive over-linking on "er al lang over")
```

**gpt-4.1-mini: higher cost, no quality gain over nano:**
```
gpt-4.1-mini vs gpt-4.1-nano (both 15/15 cases):
  mini:  F1=0.77, $0.46/book — got compound words, failed Italian negation (F1=0.33)
  nano:  F1=0.77, $0.12/book — missed compound words, slightly better on negation (F1=0.50)
  → mini costs 4x more for identical average F1
```

**qwen3-32b: speed demon, quality laggard:**
```
qwen3-32b: 243ms average, 13 min/book (fastest by far!)
  But: over-linked possessive (18 pairs, F1=0.48), over-linked idiom (F1=0.50),
  garbled literary Dutch (F1=0.65). Thinking disabled hurts complex cases.
```

### Conclusions on Cross-Provider Comparison

1. **gpt-oss-120b remains the quality leader** (F1 0.89) — the 10x verbosity isn't waste, it's reasoning
2. **No "smart but concise" model exists** — gpt-4.1-mini (0.77) = gpt-4.1-nano (0.77) at 4x the cost; qwen3-32b with thinking off (0.75) is worse
3. **DeepSeek is the value pick for long sentences** — best F1 on literary Dutch (0.89), cheapest at $0.26/book, but slow and poor on idioms
4. **qwen3-32b is the speed champion** (243ms, 13 min/book) but 0.75 F1 makes it unsuitable for language learning
5. **Gemini Flash-Lite is promising** (0.87 F1 on 6 cases) but rate limits make it unreliable for batch processing
6. **The quality gap matters for language learning** — missing "fietsenstalling → bicycle parking area" or skipping the entire reflexive construction means learners miss exactly the structures they need to understand
7. **Recommendation: stick with gpt-oss-120b on Groq** ($0.85/book) unless Gemini rate limits improve, in which case Flash-Lite at $0.13/book is worth revisiting

## Phase 5: Frontier Model Comparison

Tested whether more expensive/capable models could beat gpt-oss-120b's F1=0.88. Benchmarked 6 models across 4 providers on all 15 standard test cases.

### Models Tested

| Model | Provider | Pricing (in/out per M) | Notes |
|-------|----------|------------------------|-------|
| gpt-oss-120b | Groq | $0.15 / $0.60 | Incumbent |
| gpt-5-mini | OpenAI | $0.25 / $2.00 | GPT-5 family, no temperature control |
| deepseek-reasoner | DeepSeek | $0.55 / $2.19 | Reasoning model with `<think>` chains |
| mistral-large-3 | Mistral | $0.50 / $1.50 | 675B MoE (41B active) |
| qwen3-235b | Together AI | $0.20 / $0.60 | 235B MoE (22B active), thinking disabled |
| qwen3.5-397b | Together AI | $0.60 / $3.60 | Newest Qwen, 397B MoE |

### Aggregate Results (15 test cases, vs SimAlign)

| Model | Avg F1 | Avg Latency | Book Cost | Book Time | Errors |
|-------|--------|-------------|-----------|-----------|--------|
| **qwen3-235b** | **0.88** | 1,820ms | **$0.23** | 109 min | 0 |
| **gpt-oss-120b** | **0.88** | 1,245ms | $0.88 | 75 min | 0 |
| gpt-5-mini | 0.87 | 10,347ms | $4.90 | 10.3 hrs | 0 |
| deepseek-reasoner | 0.87 | 60,236ms | $10.77 | 60 hrs | 0 |
| mistral-large-3 | 0.84 | 1,402ms | $0.55 | 84 min | 1 |
| qwen3.5-397b | 0.96* | 44,163ms | $16.08 | 44 hrs | 10/15 |

*qwen3.5-397b F1 is unreliable — only 5/15 cases succeeded; mostly empty content errors.

### Head-to-Head: gpt-oss-120b vs qwen3-235b (16 hard cases, 5 languages)

Ran both models on 16 hard expression-heavy cases across Dutch, Italian, Spanish, German, and French. gpt-oss-120b used `reasoning_effort: 'high'`, qwen3-235b used thinking enabled.

**Score: gpt-oss-120b 11, qwen3-235b 3, tie 2**

**gpt-oss-120b advantages:**
- Handles idioms, clitics, and contracted forms far better (IT clitic cluster "Gliel'ho"→I,have,him,it vs qwen missing it entirely)
- Maps more words — rarely leaves gaps, even on complex constructions
- Correctly decomposes expressions (FR "se rendre compte"→realized, ES "Ojalá"→I wish)

**qwen3-235b advantages:**
- When it maps, it maps cleanly — high precision, fewer wrong cross-product connections
- Better on some idioms where gpt-oss creates noisy blobs (IT "Non vedo l'ora": qwen gives Non→can't, vedo→wait vs gpt-oss 4×4=16 pair blob)
- 3x faster, 17x cheaper

**qwen3-235b weakness — dealbreaker for language learning:**
- Gives up on hard constructions. Maps easy words and skips the rest.
- ES subjunctive wish: only 2 of 10 words mapped (antes→earlier, ahora→now)
- Consistently misses main verbs (NL "voorgelezen", DE "lagen", DE "gefallen lassen")
- IT clitic cluster: only 2 pairs vs gpt-oss's 8

### Conclusions on Frontier Models

1. **No frontier model beats gpt-oss-120b on quality** — gpt-5-mini and deepseek-reasoner score F1=0.87, below gpt-oss's 0.88
2. **qwen3-235b ties on F1** (0.88) at 1/4 the cost, but fails on exactly the hard cases where learners need help most
3. **Expensive ≠ better** — deepseek-reasoner ($10.77/book) and gpt-5-mini ($4.90/book) offer no quality improvement
4. **qwen3.5-397b is not production-ready** — 10/15 failures, 44s avg latency when it works

## Phase 6: Expression-Focused Reasoning Benchmark

The key question: which reasoning level produces the best expression/idiom alignments? Tested gpt-oss-120b at all 4 reasoning levels on 16 expression-heavy cases across all 5 languages.

### Test Cases

16 cases focused exclusively on hard linguistic constructions:
- **Dutch (4):** separable verbs in subordinate clauses, split er-compounds, pronominal adverb splits, idiomatic separable verbs
- **Italian (3):** farcela idiom, andarsene compound tense, stare per + gerund
- **Spanish (3):** tener que ver fixed expression, darse cuenta idiom, echar de menos split idiom
- **German (3):** joined separable verbs, sich freuen auf, es sich gemütlich machen
- **French (3):** avoir beau concessive, s'en prendre à idiom, en avoir marre idiom

### Aggregate Results

| Level | Avg Compl Tokens | Avg Latency | Book Cost (13,500 sent) | Book Time |
|-------|-----------------|-------------|------------------------|-----------|
| none | 502 | 2,009ms | $4.65 | 7.5 hrs |
| **low** | **266** | **721ms** | **$2.74** | **2.7 hrs** |
| medium | 484 | 1,697ms | $4.50 | 6.4 hrs |
| high | 1,672 | 4,526ms | $14.12 | 17 hrs |

### Per-Case Winners

| Case | none | low | med | high | Key observation |
|------|:----:|:---:|:---:|:----:|-----------------|
| NL: Separable in subordinate | = | = | = | = | Easy — all identical |
| NL: Double separable idiom | | **W** | **W** | | Low/med give clean 1:1; high cross-products |
| NL: Fixed expr + er-compound | **W** | | | **W** | Low maps er→not (WRONG) |
| NL: Pronominal adverb split | **W** | | **W** | **W** | Low drops "nog" |
| IT: Farcela idiom | | | **W** | | Med: Non→can't, ce→I, la→it, faccio→take (perfect!) |
| IT: Andarsene compound | | **W** | | **W** | None/med completely miss andarsene expression |
| IT: Stare per + gerund | | **W** | **W** | **W** | None misses "stavo per" entirely |
| ES: Tener que ver | **W** | | **W** | **W** | Low maps no,tiene,nada ALL to "nothing" |
| ES: Darse cuenta + clitic | | | | **W** | High is most complete (9 pairs) |
| ES: Echar de menos | | | | **W** | High maps mucho→a,lot that others miss |
| DE: Trennbar in Nebensatz | | **W** | | **W** | Low/high get full "is coming along" |
| DE: Sich freuen auf | | | **W** | | **High MISSES the main expression!** Over-reasoned. |
| DE: Gemütlich machen | **W** | **W** | | **W** | Medium creates 3×3 blob on prepositional phrase |
| FR: Avoir beau | | **W** | | | High creates 22-pair mega-blob; low gives clean J'ai→No, beau→matter |
| FR: S'en prendre à | | **W** | | **W** | Medium maps à→her (wrong) |
| FR: En avoir marre | = | = | = | = | All identical — clean idiom mapping |
| **Total wins** | **4** | **8** | **6** | **10** | |

### Key Findings on Reasoning Levels and Expressions

**High reasoning (10 wins):** Most raw wins but WORST failure modes:
- FR "avoir beau": 22-pair blob (3 source words × 6 target words in one cross-product)
- DE "sich freuen auf": completely LOSES the main expression after 2,389 tokens of reasoning
- Cost: $14.12/book, 17 hours sequential — impractical

**Low reasoning (8 wins):** Best quality/cost ratio:
- Produces clean individual mappings: FR "avoir beau" → J'ai→No, beau→matter (not a blob)
- IT "stare per": correctly decomposes Stavo→I,was; per→about,to
- Fastest (721ms), cheapest ($2.74/book), most tokens-efficient (266 completion tokens avg)
- Failure mode: occasionally drops a word (NL "nog", DE "is" in "is coming along")

**None (4 wins):** Surprisingly bad despite 502 completion tokens:
- Misses complete expressions (IT "andarsene", IT "stavo per")
- Creates 4×4 blobs on idioms (IT farcela: 16 pairs)
- Costs MORE than low ($4.65 vs $2.74) because it generates more output without reasoning better

**Medium (6 wins):** Inconsistent:
- Best on IT farcela (ce→I is linguistically insightful)
- But identical to none on IT andarsene (completely misses expression)
- Creates unexpected blobs (DE gemütlich machen: 14 pairs)

### Expression-Specific Examples

**IT: Farcela — "Non ce la faccio più" → "I can't take it anymore"**
```
none:    Non,ce,la,faccio → I,can't,take,it (16-pair blob!)    ← useless for learner
low:     Non→can't  la→it  faccio→take                         ← clean but misses ce/I
medium:  Non→can't  ce→I  la→it  faccio→take                   ← BEST: perfect decomposition
high:    Non→can't  la→it  faccio→I,take                       ← good but misses ce
```

**FR: Avoir beau — "J'ai beau essayer" → "No matter how hard I try"**
```
none:    J'ai,beau → No,matter,how,hard (8-pair blob)
low:     J'ai→No  beau→matter  essayer→try                     ← BEST: clean individual
medium:  J'ai,beau → No,matter (4-pair blob)
high:    J'ai,beau,essayer → No,matter,how,hard,I,try (22 pairs!)  ← worst
```

**IT: Andarsene — "Se ne sono andati" → "They left"**
```
none:    (MISSED entirely — only mapped senza,dire,niente)      ← expression lost
low:     Se,ne,sono,andati → They,left (8-pair blob)            ← noisy but present
medium:  (MISSED entirely — same as none)                       ← expression lost
high:    Se,ne,sono,andati → They,left (8-pair blob)            ← noisy but present
```

**DE: Sich freuen auf — "Ich freue mich darauf" → "I am looking forward to it"**
```
none:    mich→looking,forward  darauf→to,it                     ← maps reflexive to expression
low:     freue,mich→am,looking,forward (6-pair blob)            ← noisy
medium:  freue→am,looking,forward  darauf→to,it                 ← BEST: clean
high:    (MISSED freue→looking,forward entirely!)                ← over-reasoning failure
```

## Phase 7: Batch Size Benchmark

**Date:** 2026-03-12
**Question:** Can we batch multiple sentences into a single API call to reduce cost and latency, and at what batch size does quality degrade?

### Setup

- **Model:** gpt-oss-120b, reasoning: low, optimized word-mapping prompt
- **Test data:** Real page from Oorlogswinter — 33 sentences (a full page)
- **Batch sizes tested:** 1 (sentence-by-sentence), 5, 10, 15, 33 (full page)
- **Baseline:** sentence-by-sentence results; batched results compared via Jaccard similarity

### Results

| Metric | single | b=5 | b=10 | b=15 | b=33 |
|---|---|---|---|---|---|
| API calls | 33 | 7 | 4 | 3 | 1 |
| Total latency | 35s | 24s | 13s | 10.5s | 10s |
| Latency/sentence | 1062ms | 738ms | 405ms | 318ms | 305ms |
| Prompt tokens | 15,797 | 4,478 | 3,092 | 2,630 | 1,706 |
| Completion tokens | 9,646 | 6,496 | 5,503 | 4,333 | 3,471 |
| Compl tok/sentence | 292 | 197 | 167 | 131 | 105 |
| Cost (page) | $0.0082 | $0.0046 | $0.0038 | $0.0030 | $0.0023 |
| Total pairs | 329 | 315 | 319 | 301 | 282 |
| Pairs/sentence | 10.0 | 9.5 | 9.7 | 9.1 | 8.5 |
| **Jaccard vs single** | **1.000** | **0.864** | **0.867** | **0.760** | **0.750** |
| J>=0.9 (good) | 100% | 67% | 55% | 36% | 21% |
| J<0.7 (poor) | 0% | 18% | 18% | 33% | 27% |
| Cost vs single | 100% | 56% | 46% | 37% | 29% |
| Latency vs single | 100% | 70% | 38% | 30% | 29% |

### Book extrapolation (300 pages, 9,000 sentences)

| | single | b=5 | b=10 | b=15 | b=33 |
|---|---|---|---|---|---|
| API calls | 9,000 | 1,800 | 900 | 600 | 273 |
| Cost/book | $2.22 | $1.25 | $1.03 | $0.82 | $0.64 |
| Time (sequential) | 159 min | 111 min | 61 min | 48 min | 46 min |

### Quality observations

**What degrades with larger batches:**
- The model spends less reasoning per sentence (292 → 105 completion tokens). It gets more terse.
- Compound word splits are lost: "trekkersstroom" → "stream, of, refugees" (single) vs just "stream" (b=33)
- Function words get dropped: "er", "nog", articles
- Longer sentences sometimes get shuffled alignments (sentence 25 at b=33: words mapped to wrong targets)
- Short idiomatic sentences may be skipped entirely (sentence 14 "Eigen schuld" got 0 pairs at b=5)

**What stays stable:**
- Simple 1:1 sentences (J=1.0 across all sizes)
- Core content words always get aligned
- Named entities ("Van Beusekom", "Michiel", "Jochem") stay correct

### Analysis

1. **b=10 is the sweet spot for cost/quality.** Same Jaccard as b=5 (0.867 vs 0.864) at 46% the cost of single. Latency drops to 38%. Only 18% of sentences fall below J=0.7.

2. **b=5 isn't worth it over b=10.** Nearly identical quality but 56% cost (vs 46%) and 70% latency (vs 38%).

3. **b=15 and b=33 degrade noticeably.** Jaccard drops to 0.76/0.75, with 27-33% of sentences below J=0.7. The model is too compressed.

4. **Diminishing latency returns past b=15.** 10.5s → 10s — reasoning time dominates, not API overhead.

5. **The cost savings come from two sources:**
   - Eliminating repeated system prompt (337 tokens × N calls → 1 call)
   - Reduced reasoning per sentence (the model amortizes its "thinking" across sentences)
   - The second factor is also why quality drops — less thinking per sentence.

### Recommendation

- **b=10** for production if cost is a concern ($1.03/book, 61 min, good quality)
- **b=1** (single) if alignment quality is paramount ($2.22/book, 159 min, best quality)
- **b=5** has no advantage over b=10 — skip it
- **b=15+** too much quality loss for the marginal savings

## Final Conclusions

1. **WINNER: gpt-oss-120b with `reasoning_effort: 'low'`** — best overall quality-to-cost ratio
   - $2.22/book sentence-by-sentence, or $1.03/book at batch=10 (9,000 sentences)
   - Clean expression mappings without cross-product blobs
   - Catches most expressions that none/medium miss
   - Failure mode (dropping a word) is less harmful than high's failure mode (massive blobs or expression loss)
2. **Batching at b=10 halves the cost** ($1.03 vs $2.22/book) with minimal quality loss (Jaccard 0.87 vs single). Larger batches (15+) degrade too much.
3. **LLM alignment is viable for serverless deployment** — eliminates GPU server dependency
4. **Expression detection preprocessing** can boost quality further (+0.02 F1) for idiom-heavy texts
5. **No frontier model (GPT-5 mini, DeepSeek reasoner, Mistral Large 3, Qwen3.5) beats gpt-oss-120b** — the quality is in the reasoning, not the model size
6. **qwen3-235b is the budget alternative** ($0.23/book, F1=0.88) but fails on complex expressions
7. **SimAlign remains better** for pure latency/cost if you have a GPU, but LLM alignment at $1-2/book with no infrastructure is a compelling tradeoff

## Files

```
experiments/llm-alignment/
├── run.ts                  # Original runner (3 prompt approaches × 2 models)
├── compare.ts              # SimAlign vs LLM comparison with reasoning levels
├── compareExpressions.ts   # Expression-context vs post-process vs baseline
├── compareModels.ts        # Cross-provider model comparison (6 frontier models)
├── headToHead.ts           # gpt-oss-120b vs qwen3-235b on 16 hard cases (5 languages)
├── expressionBenchmark.ts  # Expression-focused: gpt-oss-120b × 4 reasoning levels
├── batchBenchmark.ts       # Batch size benchmark: 1, 5, 10, 15, 33 sentences per call
├── groq.ts                 # Groq API client with reasoning_effort support
├── llm.ts                  # Multi-provider LLM client (Groq, OpenAI, Google, DeepSeek, Mistral, Together)
├── testApis.ts             # API smoke test
├── testCases.ts            # 15 test cases (Dutch + Italian)
├── tokenizer.ts            # Unicode tokenizer (from webapp)
├── types.ts                # Shared types
├── approaches/
│   ├── indexBased.ts       # Approach 1: JSON index pairs
│   ├── wordMapping.ts      # Approach 2: word -> word arrows (RECOMMENDED)
│   ├── taggedInline.ts     # Approach 3: [N:word] group tags
│   ├── expressionAware.ts  # Approach 4: bilateral expression detection → context
│   └── expressionPostProcess.ts  # Approach 5: baseline + expression post-processing
└── RESULTS.md              # This file
```

### Running the experiments

```bash
# Compare all 3 prompt approaches (llama or gpt-oss)
npx tsx experiments/llm-alignment/run.ts
npx tsx experiments/llm-alignment/run.ts --model=gpt-oss-120b

# Compare SimAlign vs LLM with reasoning levels (requires server running)
npx tsx experiments/llm-alignment/compare.ts

# Compare expression-aware approaches vs baseline (requires server for F1)
npx tsx experiments/llm-alignment/compareExpressions.ts
npx tsx experiments/llm-alignment/compareExpressions.ts --no-simalign

# Cross-provider model comparison (requires server for F1)
npx tsx experiments/llm-alignment/compareModels.ts
npx tsx experiments/llm-alignment/compareModels.ts --no-simalign

# Batch size benchmark (default: 1, 5, 10, 15, 33)
npx tsx experiments/llm-alignment/batchBenchmark.ts
npx tsx experiments/llm-alignment/batchBenchmark.ts --sizes=1,10,20

# Filter by test case name
npx tsx experiments/llm-alignment/run.ts "Separable"
npx tsx experiments/llm-alignment/compareModels.ts "Italian idiom"
```
