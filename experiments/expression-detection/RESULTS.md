# Expression Detection Experiment — Results

**Date:** 2026-03-14
**Model:** Groq gpt-oss-120b (temperature 0.0)
**Gold set:** 135 sentences, 104 idiom expressions (separable verbs excluded), 5 languages (nl/de/es/it/fr)
**Books:** Camera Obscura, Die Verwandlung, El sombrero de tres picos, I promessi sposi, Het Diner, Le tour du monde en 80 jours, Oorlogswinter

## Summary

LLM-based idiom detection works at ~65% precision / ~62% recall (F1 ~63%) in single-sentence mode. Batching is not viable. Reasoning effort has minimal impact except low (which hurts). The "idiom" framing with multilingual examples and concise exclusion rules performs best.

## Evaluation Method

- **Exact set matching**: predicted token indices must match gold indices exactly
- **Partial tracking**: over-detections (predicted superset of gold) and under-detections (predicted subset) are logged but don't count toward precision/recall
- Typical v5 run: 8 over-detections, 1 under-detection — so ~9 "almost right" predictions are counted as misses

## Experiment 1: Single vs Batched (v1 prompt)

**Question:** Can we batch multiple sentences per LLM call to reduce API costs?

| Mode | Precision | Recall | F1 | Exact Matches | API Calls |
|------|-----------|--------|-----|---------------|-----------|
| **Single** | 47.4% | **77.8%** | 59.0% | 91/117 | 135 |
| Batch-5 | 54.2% | 11.1% | 18.6% | 13/117 | 27 |
| Batch-10 | 75.0% | 7.7% | 14.0% | 9/117 | 14 |

**Finding:** Batching causes catastrophic recall loss (89-92% of expressions missed). Higher batch precision is an artifact — the model barely detects anything. **Single-sentence is the only viable mode.**

Note: this experiment used the v1 prompt with 117 gold expressions (including 13 separable verbs). Later experiments exclude separable verbs (104 expressions).

## Experiment 2: Prompt Iteration (v1→v5)

**Question:** How does prompt framing affect precision/recall tradeoff?

| Version | Precision | Recall | F1 | Key Change |
|---------|-----------|--------|-----|------------|
| v1 | 47.4% | **77.8%** | 59.0% | Broad "expression" framing, minimal guidance |
| v2 | 79.6% | 36.8% | 50.3% | "Idiom" framing + long exclusion list + "Be STRICT" |
| v3 | **100%** | 28.2% | 44.0% | Same as v2 but Dutch-biased examples |
| v4 | 66.0% | 59.8% | **62.8%** | Compact exclusions, multilingual examples |
| v5 | 64.6% | 61.5% | 63.0% | v4 but dropped separable verbs, idiom-only focus |

### Key Learnings

1. **"Expression" → "idiom" framing improves precision** by ~20pp but costs recall. The LLM knows what idioms are and naturally excludes compositional phrases.
2. **Explicit exclusion lists make the model too conservative.** V2's long "what NOT to detect" section and "Be STRICT" instruction crushed recall to 37%.
3. **Multilingual examples are critical.** V3 had 100% precision but 0% Spanish recall and 3.7% Italian recall because all examples were Dutch. V4 added examples for all 5 languages and fixed this.
4. **Compact > verbose.** A one-line exclusion rule ("Do NOT detect: compound tenses, regular prepositions, adjective+noun pairs, verb+preposition") works as well as a detailed bulleted list.
5. **The best balance (v4/v5)** uses: idiom framing + multilingual positive examples + concise exclusion line.

### V5 Prompt (current best)

System prompt focuses on three types: idioms/fixed phrases, fixed collocations, compound prepositions/conjunctions. One-line exclusion for compound tenses, regular prepositions, adjective+noun, verb+preposition, separable verbs. Examples for nl, fr, it, es, plus one negative example (NONE). User message: "Identify idioms in this sentence."

## Experiment 3: Reasoning Effort (v5 prompt)

**Question:** Does enabling reasoning tokens improve detection quality?

| Reasoning | Precision | Recall | F1 | Speed |
|-----------|-----------|--------|-----|-------|
| **none** | 64.6% | 61.5% | 63.0% | fast |
| **low** | 60.6% | 38.5% | 47.1% | fast |
| **medium** | 64.4% | **62.5%** | **63.4%** | moderate |
| **high** | **76.3%** | 58.7% | 66.3% | slow (~3x) |

### Key Learnings

1. **Low reasoning hurts badly** — recall drops to 38.5%. The model under-thinks and under-detects.
2. **None and medium are nearly identical** — medium finds 1 more expression (65 vs 64).
3. **High reasoning improves precision** (+12pp over none) with minimal recall loss (-3pp), giving best F1 (66.3%). But it's ~3x slower per call.
4. **Recommendation: none or medium** for production. High is only worth it if latency isn't a concern.

## Experiment 3b: Model Comparison (v5 prompt, no reasoning)

**Question:** Does switching to a different LLM on Groq improve detection quality?

| Model | Precision | Recall | F1 | Notes |
|-------|-----------|--------|-----|-------|
| **gpt-oss-120b** | **64.6%** | **61.5%** | **63.0%** | Baseline, best overall |
| qwen3-32b | 53.4% | 59.6% | 56.3% | Decent recall, lower precision |
| kimi-k2 | 39.3% | 46.2% | 42.5% | Mediocre across the board |
| llama-3.3-70b | 9.5% | 24.0% | 13.6% | Flags everything, unusable |

Note: qwen3-32b only supports `reasoning_effort: none | default` on Groq (low/medium/high return 400 errors), so reasoning effort tuning is not possible with this model.

### Key Learnings

1. **gpt-oss-120b is the clear winner** — no alternative comes close on F1.
2. **llama-3.3-70b is unusable** for this task — 9.5% precision means it detects far too many false positives. It treats regular collocations, verb phrases, and even plain word sequences as idioms.
3. **qwen3-32b is second-best** with competitive recall (59.6%) but 11pp lower precision than gpt-oss-120b, and no reasoning effort support limits further tuning.
4. **kimi-k2 underperforms** on both precision and recall.
5. **Recommendation: stick with gpt-oss-120b.** No model switch is warranted.

## Per-Language Results (v5, no reasoning)

| Language | Precision | Recall | Gold Expressions | Sentences |
|----------|-----------|--------|-----------------|-----------|
| Dutch | 63.6% | 63.6% | 22 | 30 |
| French | 65.4% | 65.4% | 26 | 30 |
| Italian | 76.5% | 48.1% | 27 | 31 |
| Spanish | 72.7% | 72.7% | 11 | 29 |
| German | 50.0% | 37.5% | 8 | 15 |

Note: German has smallest test set (15 sentences from one book with very long paragraphs), so metrics are least reliable.

## Common False Positive Patterns

Even with the idiom-focused prompt, the model still flags:
- **"naar boven"** (upwards) — borderline collocation
- **"de eerste keer"** (the first time) — adjective+noun
- **"Dat is toch niet normaal"** — a full clause, not an idiom
- **"er nu al"** (already) — compositional
- **"leunde...achterover"** (leaned back) — verb+adverb, not idiomatic

## Common False Negatives (Missed Idioms)

- **"er niks wijzer van wordt"** (to be none the wiser) — inconsistently detected
- **"nu eenmaal"** (just the way it is) — short, easily overlooked
- **"uit zijn humeur raken"** (to lose one's temper) — sometimes detected, sometimes not
- Some French collocations like **"au moment où"**, **"sans compter"**
- Many Italian expressions underdetected (48% recall)

## Experiment 4: Reverse Detection via English Translation

**Question:** Does detecting idioms in the English translation and mapping back to source words via alignments outperform direct source-language detection?

**Method:** Three-step pipeline:
1. Translate each source sentence → English (llama-3.3-70b, same prompt as webapp)
2. Align source ↔ English tokens (gpt-oss-120b, medium reasoning, same prompt as webapp)
3. Detect idioms in English translation (gpt-oss-120b, medium reasoning)
4. Map detected English idiom indices back to source indices via alignment pairs

**Cost:** 3 API calls per sentence (translate + align + detect) vs 1 for direct detection.

| Approach | Precision | Recall | F1 | API Calls/Sentence |
|----------|-----------|--------|-----|-------------------|
| **Direct (v5, baseline)** | 64.6% | 61.5% | **63.0%** | 1 |
| **Reverse (English)** | 36.4% | 23.8% | **28.7%** | 3 |

### Per-Language Comparison

| Language | Direct F1 | Reverse F1 | Difference |
|----------|-----------|------------|------------|
| Dutch | 63.6% | 20.0% | -43.6pp |
| French | 65.4% | 40.7% | -24.7pp |
| Italian | 59.1% | 24.4% | -34.7pp |
| Spanish | 72.7% | 21.1% | -51.6pp |
| German | 42.9% | 25.0% | -17.9pp |

### Why Reverse Detection Fails

Three compounding error sources make this approach fundamentally worse:

1. **Translation erases source idioms.** Many source-language idioms translate to compositional English. "wat er over is" → "what's left", "aan elkaar" → "together", "heen en weer" → untranslated (paragraph truncated). The English text simply has no idiom to detect.

2. **Alignment is unreliable for non-compositional phrases.** Even when the English translation preserves the idiom ("lose his temper" for "uit zijn humeur te raken"), word-level alignment between idiomatic expressions is inherently noisy. The mapped source indices often miss words or include wrong ones.

3. **Spurious English idioms inflate false positives.** The LLM detects English expressions ("join in", "quite a bit") that don't correspond to any gold source-language idiom, producing false positives that map to single or wrong source words.

These errors compound multiplicatively: translation must preserve the idiom AND alignment must be correct AND English detection must find it — any failure in the chain means a miss.

### Recommendation: Do Not Use

**The reverse approach is not viable.** It is 3x more expensive (API calls), significantly slower, and produces dramatically worse results (F1 28.7% vs 63.0%) across all languages. Direct source-language detection is superior in every dimension.

### Dataset

The translated+aligned dataset is saved at `results/dataset-gold-translated.json` (133/135 entries, 2 translation failures) for potential reuse in other experiments.

## Production Recommendations

1. **Use single-sentence mode** — batching is not viable
2. **Use v5 prompt** with "idiom" framing and multilingual examples
3. **Reasoning effort: none** (or medium if budget allows — marginal gain)
4. **Model: gpt-oss-120b** on Groq — fast, cheap, adequate quality
5. **Accept ~65% precision / ~62% recall** — false positives are mostly borderline collocations (annoying but not confusing); false negatives mean some idioms won't be grouped (invisible to user)
6. **Run in parallel with alignment** to avoid added latency

## Files

```
experiments/expression-detection/
├── types.ts                   # Type definitions
├── groq.ts                    # Groq API client
├── tokenizer.ts               # Word tokenizer
├── epub-extractor.ts          # EPUB text extraction
├── prompt.ts                  # Source-language prompt versions (v1-v5)
├── prompt-reverse.ts          # English idiom detection prompt
├── detect-expressions.ts      # Detection + parsing logic
├── detect-expressions.test.ts # Parser unit tests
├── translate.ts               # Translation wrapper (llama-3.3-70b)
├── translate.test.ts          # Translation parser tests
├── align.ts                   # Alignment wrapper (gpt-oss-120b)
├── align.test.ts              # Alignment parser tests
├── mine-sentences.ts          # Sentence extraction + initial detection
├── evaluate.ts                # Gold set evaluation (direct detection)
├── prepare-dataset.ts         # Build translated+aligned dataset
├── evaluate-reverse.ts        # Reverse detection evaluation
├── gold-set.json              # 135 annotated sentences, 104 idiom expressions
└── results/                   # All evaluation reports and predictions
    ├── eval-single-v5-*.md    # v5 evaluation reports
    ├── eval-reverse-*.md      # Reverse detection reports
    ├── dataset-gold-translated.json  # Reusable translated+aligned dataset
    ├── predictions-*.json     # Raw predictions for analysis
    └── mined-*.json           # Initial sentence mining results
```

## Design Spec

See `docs/superpowers/specs/2026-03-13-expression-grouping-design.md` for the full design including merge algorithm, rendering changes, and production API endpoint design.
