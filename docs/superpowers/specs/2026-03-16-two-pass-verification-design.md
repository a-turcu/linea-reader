# Two-Pass Idiom Verification — Design Spec

**Date:** 2026-03-16
**Goal:** Improve idiom detection precision by adding a verification pass that filters false positives from v6t detection.

## Background

v6t on cleaned gold set (74 expressions, 133 sentences): 60.0% precision / 80.3% recall / 68.7% F1. Precision is the main concern — 40% of detections are false positives. A second LLM pass can verify each candidate.

## Design

### Two-Pass Pipeline

**Pass 1 (unchanged):** v6t detection produces candidate idioms with token indices.

**Pass 2 (new):** For each candidate, a verification call asks: "Is this an idiom?"

- Verify every candidate, always (no skipping)
- Same model: gpt-oss-120b, medium reasoning, temperature 0.0
- Include English translation for context (same as pass 1)

### Verification Prompt

**System prompt:**
```
You are a linguistic expert. Given a sentence and a highlighted phrase, determine if the phrase is a genuine idiom or fixed expression whose meaning is NOT obvious from the individual words. Answer YES or NO, then explain in one sentence.
```

**User prompt format:**
```
Source ({lang}): {source sentence}
Translation (en): {english translation}
Phrase: "{phrase text}" [tokens {indices}]

Is this an idiom?
```

**Parsing:** Check if the first non-whitespace word of the response is YES or NO (case-insensitive). If unparseable, keep the candidate (fail-open to preserve recall).

### Cost

~1.5x total API calls. v6t averages ~0.7 candidates per sentence (95 predictions across 133 sentences). Verification prompts are short (~100 tokens each).

## Code Changes

### Experiment Framework

**`experiments/expression-detection/verify.ts` (new)**
- `verifyCandidate(tokens, lang, translation, candidateIndices, candidateText)` — calls LLM with verification prompt, returns `{ keep: boolean, reason: string, raw: string }`
- `verifyAll(candidates, ...)` — verifies a list of candidates sequentially with rate-limit handling

**`experiments/expression-detection/evaluate.ts` (modify)**
- Add `--verify` flag. When set, after detection pass, run verification on each prediction and filter.
- Report both pre-verification and post-verification metrics for comparison.

### Production (later, if experiment succeeds)

**`webapp/src/lib/translation/detectIdioms.ts` (modify)**
- Add `verifyIdiom()` function with the verification prompt
- Update `detectIdioms()` to run verification on each candidate after detection
- Update `detectIdiomsBatch()` accordingly

Production integration deferred until experiment results confirm the approach works.

## Experiment Plan

Single run: gpt-oss-120b, medium reasoning.

1. Load existing v6t predictions from `predictions-single-v6t-rmedium-gpt-oss-120b.json`
2. For each prediction with candidates, run verification
3. Filter out candidates where verification returns NO
4. Re-compute metrics against cleaned gold set
5. Compare pre/post verification: precision, recall, F1

**Success criteria:**
- Primary: Precision > 70% without F1 regression below 68%
- Ideal: Precision > 75% with F1 > 70%
- Red flag: Recall drops below 70% (verification too aggressive)
