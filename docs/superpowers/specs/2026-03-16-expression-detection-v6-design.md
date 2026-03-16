# Expression Detection v6 — Design Spec

**Date:** 2026-03-16
**Goal:** Improve idiom detection F1 (>65%) with a bias toward precision (>70%), using gpt-oss-120b with medium reasoning.

## Background

v5 prompt + gpt-oss-120b + medium reasoning gives 64.4% precision / 62.5% recall (F1 63.4%). False positives hurt the learning experience more than false negatives, so we bias toward precision. Two improvements are tested: better few-shot prompting and adding English translation context.

## Changes

### 1. Evaluation: Relaxed Matching

Add a "relaxed match" category for over-detections where the predicted indices are a superset of the gold indices with **at most 2 extra tokens**. This addresses boundary mismatches like "ça n'en valait pas la peine" vs gold "n'en valait pas la peine" (1 extra token).

- Report both strict and relaxed precision/recall/F1 in all evaluation reports
- Strict remains the primary metric for cross-experiment comparisons
- Under-detections (predicted is subset of gold) remain misses
- No changes to how exact matches work

### 2. v6 Prompt (Prompt-Only)

Base: v5 system prompt and positive examples, unchanged. Additions:

**Boundary guidance (one line):**
> "Include only the core idiom tokens. Do not include subject pronouns (il, ça, je), articles, or surrounding words that are not part of the fixed expression itself."

**~5 negative examples** illustrating common false-positive patterns, using **invented sentences** (not from the gold set) to avoid test data contamination:

1. **Compositional verb+object** — e.g. Dutch "zijn jas aantrekken" (put on his coat) → NONE
2. **Adjective+noun** — e.g. French "la grande maison" (the big house) → NONE
3. **Regular infinitive construction** — e.g. Dutch "veel te vertellen" (a lot to tell) → NONE
4. **Literal calque** — e.g. Italian "aprire la porta" (open the door) → NONE
5. **Boundary over-inclusion** — a positive example showing correct boundary exclusion of subject pronouns, e.g. French sentence where "valoir la peine" is the idiom, not "il vaut la peine"

Estimated system prompt size: ~900 tokens (up from ~600).

### 3. v6t Prompt (Prompt + Translation Context)

Everything from v6, plus:

**User message format:**
```
Identify idioms in this sentence.
Source (nl): 0:Hij 1:had 2:het 3:in 4:elk 5:geval 6:gered
Translation (en): He had saved it in any case.
```

**System prompt addition (one line, near the top):**
> "A translation is provided for context to help you understand the sentence. Detect idioms in the SOURCE sentence only. Do not detect idioms in the translation."

**Translation source:** Existing `dataset-gold-translated.json` from experiment 4 (133/135 entries). The 2 missing sentences are skipped from the v6t run.

## Code Changes

### `types.ts`
- Extend `EvalMetrics` with: `relaxedMatches`, `relaxedPrecision`, `relaxedRecall`, `relaxedF1`

### `prompt.ts`
- Extend `PromptVersion` union type: add `'v6' | 'v6t'`
- Add `v6` prompt version: v5 base + boundary guidance + negative examples
- Add `v6t` prompt version: v6 + translation context instruction
- `buildSinglePrompt` gains optional `translation?: string` parameter, used only by v6t to append translation line to user message. Ignored for all other versions.

### `detect-expressions.ts`
- `detectSingle` gains optional `translation?: string` parameter, passed through to `buildSinglePrompt`

### `evaluate.ts`
- `computeMetrics()` adds relaxed matching: new fields `relaxedMatches`, `relaxedPrecision`, `relaxedRecall`, `relaxedF1`
- `formatReport()` reports both strict and relaxed metrics
- For v6t runs: load translations from `dataset-gold-translated.json`, build lookup by entry id, and pass to `detectSingle`. Skip entries with no translation (2 entries); report evaluated count as 133 and note the different denominator in the report header.
- New CLI flag: `--prompt=v6` or `--prompt=v6t`

## Experiment Plan

All runs use gpt-oss-120b, medium reasoning, single-sentence mode.

| Run | Prompt | Translation | Purpose |
|-----|--------|-------------|---------|
| 1 | v5 | no | Re-evaluate existing predictions with relaxed metrics (no new inference) |
| 2 | v6 | no | Isolate effect of negative examples + boundary guidance |
| 3 | v6t | yes | Test added value of translation context |

## Success Criteria

- **Primary:** F1 > 65% with precision > 70%
- **Acceptable:** F1 ≥ 63% (no regression)
- **Red flag:** Recall below 55%
