# Similarity Confusion in Word Alignment

## What is Similarity Confusion?

Similarity confusion occurs when two or more source words have nearly identical cosine similarity scores to the same target word. The alignment algorithm must pick one, but with scores this close, the decision is essentially arbitrary.

**Example:**
```
Dutch:   "We gingen eten in het restaurant."
English: "We went to eat at the restaurant."

Similarity to target "to":
  gingen: 0.773
  eten:   0.737  ← only 0.036 difference
```

Result: The algorithm picks "gingen" → "to" instead of the correct "eten" → "to".

## Why This Matters for Language Learning

### 1. Wrong Associations Hurt Learning

When a learner sees an incorrect word-to-word mapping, they form a wrong association in memory. For vocabulary acquisition, this is worse than showing no translation at all:

- **Incorrect**: "gingen" = "to" (wrong! "gingen" = "went")
- **Missing**: "eten" = ??? (learner knows they don't know)

Research on vocabulary learning shows that **unlearning incorrect associations is harder than learning from scratch**. A wrong alignment actively interferes with acquisition.

### 2. Function Words Are Most Affected

Similarity confusion disproportionately affects:
- Prepositions (in, to, at, for)
- Articles (the, a, an)
- Auxiliary verbs (had, was, is)
- Particles (up, out, on)

These are exactly the words that differ most between languages and cause the most confusion for learners. Getting them wrong reinforces incorrect mental models of how the target language works.

### 3. Trust Erosion

If a learner notices several wrong alignments, they lose trust in the tool. Even 5% error rate means roughly one error per 20-word sentence — noticeable and frustrating.

## The Technical Problem

### Why Embeddings Fail Here

LaBSE (and similar models) create embeddings based on **semantic similarity**, not syntactic relationships. In our example:

- "gingen" (went) and "eten" (to eat) are both **verbs**
- Both appear in similar **contexts** (action sequences)
- Both relate to the semantic field of **movement/activity**

The embedding space doesn't encode that "to" in "to eat" is an infinitive marker, not a preposition. It just sees that both Dutch verbs are somewhat related to the English "to".

### The Gap Problem

We measure "confidence" by the gap between best and second-best similarity:

| Alignment Type | Typical Gap | Confidence |
|----------------|-------------|------------|
| Content words (nouns, adjectives) | 0.15 - 0.30 | High |
| Verbs | 0.05 - 0.15 | Medium |
| Function words | 0.02 - 0.05 | Low |

When gap < 0.05, the alignment is essentially a coin flip.

## Approaches Tested

### Approach 1: Skip Low-Confidence Alignments

**Hypothesis**: If the gap between best and second-best is too small, skip the alignment entirely.

```python
def align_with_gap_threshold(sim_matrix, min_gap=0.03):
    for j in range(n_target):
        scores = sim_matrix[:, j]
        best = np.argmax(scores)
        second_best = np.partition(scores, -2)[-2]
        gap = scores[best] - second_best

        if gap >= min_gap:
            alignments.add((best, j))
        # else: skip this alignment
```

**Results (5 languages, 75 sentences):**

| Gap Threshold | F1 | Precision | Recall | FP Removed | TP Removed |
|---------------|-----|-----------|--------|------------|------------|
| 0.00 (baseline) | 0.958 | 0.942 | 0.975 | — | — |
| 0.025 | 0.954 | 0.956 | 0.953 | 13 | 14 |
| 0.03 | 0.951 | 0.955 | 0.946 | 14 | 18 |
| 0.05 | 0.934 | 0.969 | 0.900 | 20 | 47 |

**Finding**: Gap threshold removes roughly equal amounts of false positives (good) and true positives (bad). No net benefit.

**Why it fails**: Many legitimate multi-word alignments have small gaps. Example: "gedachten" → ["my", "thoughts"] — both target words have similar similarity to "gedachten", so both get skipped.

### Approach 2: Position-Aware Tie-Breaking

**Hypothesis**: When similarities are close, prefer alignments that preserve word order.

```python
def align_with_position_bias(sim_matrix, position_weight=0.10):
    for j in range(n_target):
        expected_src = j * (m / n)  # Linear mapping

        adjusted_scores = [
            sim_matrix[i, j] - position_weight * abs(i - expected_src) / m
            for i in range(m)
        ]
        best = np.argmax(adjusted_scores)
        alignments.add((best, j))
```

**Results:**

| Position Weight | F1 | FP | FN | Net Changes |
|-----------------|-----|----|----|-------------|
| 0.00 (baseline) | 0.958 | 38 | 16 | — |
| 0.10 | 0.960 | 36 | 15 | +10 good, -7 bad |
| 0.15 | 0.954 | 40 | 19 | Worse |

**Finding**: Small improvement (+0.2% F1) but marginal.

**Specific fixes:**
```
[FIXED] das → Did       (German article wrongly aligned to verb)
[FIXED] Tage → for      (German "days" wrongly aligned to "for")
[FIXED] giorni → for    (Italian "days" wrongly aligned to "for")

[BROKEN] zu → to        (German "to" alignment lost)
[BROKEN] avevo → I      (Italian "I had" alignment lost)
```

**Why it partially works**: Word order is loosely preserved across languages. When "days" and "for" have similar scores, position bias correctly picks "days" → "days" over "days" → "for".

**Why it partially fails**: Some languages reorder significantly (German V2, Dutch verb-final). Position bias breaks legitimate non-local alignments.

### Approach 3: Hybrid (Gap + Position)

**Hypothesis**: Only use position bias when the gap is small.

```python
def align_hybrid(sim_matrix, gap_threshold=0.05, position_weight=0.10):
    for j in range(n_target):
        scores = sim_matrix[:, j]
        best = np.argmax(scores)
        gap = scores[best] - np.partition(scores, -2)[-2]

        if gap >= gap_threshold:
            alignments.add((best, j))  # Confident
        else:
            # Use position to break tie
            expected_src = j * (m / n)
            candidates = [i for i in range(m) if scores[i] >= scores[best] - gap_threshold]
            best = min(candidates, key=lambda i: abs(i - expected_src))
            alignments.add((best, j))
```

**Results**: Worse than baseline. F1 dropped to 0.942-0.948.

**Why it fails**: When the gap is small, both the "correct" and "incorrect" candidates are often positionally plausible. Position bias doesn't reliably pick the right one.

## Error Analysis

### Distribution of Errors by Gap

We analyzed all 38 false positives in our baseline:

| Gap Range | Count | % of FP | Example |
|-----------|-------|---------|---------|
| 0.00 - 0.03 | 12 | 32% | gingen→to (gap=0.036) |
| 0.03 - 0.05 | 8 | 21% | dagen→for (gap=0.042) |
| 0.05 - 0.10 | 11 | 29% | das→Did (gap=0.071) |
| 0.10+ | 7 | 18% | Various |

**Key insight**: Only 53% of errors occur with gap < 0.05. Filtering by gap would miss nearly half the errors while removing many correct alignments.

### Error Patterns Across Languages

| Language | Total FP | Gap < 0.05 | Notes |
|----------|----------|------------|-------|
| Dutch | 5 | 2 | Particles (er, wel) |
| German | 5 | 3 | Verb position issues |
| Italian | 9 | 4 | Article confusion |
| Spanish | 12 | 5 | Preposition ambiguity |
| French | 7 | 3 | Article/preposition |

Spanish has the most errors, likely due to more flexible word order and extensive use of prepositions.

## Why Simple Solutions Don't Work

### The Fundamental Tradeoff

Any method that reduces false positives by filtering uncertain alignments will also reduce true positives:

```
More aggressive filtering → Fewer FP, but also fewer TP → Lower recall
Less aggressive filtering → More TP, but also more FP → Lower precision
```

The optimal point is already at our baseline — the F1 score represents the best tradeoff achievable with current embeddings.

### Semantic vs Syntactic Information

The core problem is that **embeddings capture semantics, not syntax**. To correctly align:
- "to eat" (infinitive) vs "to the store" (preposition)
- "had eaten" (auxiliary) vs "had a book" (main verb)

We would need syntactic information that LaBSE doesn't provide.

## Potential Future Approaches

### 1. Syntactic Features (Not Tested)

Add POS tags as features:
```python
score = similarity + 0.1 * (src_pos == expected_tgt_pos)
```

**Challenge**: POS taggers have their own errors, and POS categories don't map 1:1 across languages.

### 2. Ensemble Models (Not Tested)

Combine multiple embedding models:
```python
score = 0.5 * labse_sim + 0.3 * mbert_sim + 0.2 * xlmr_sim
```

**Challenge**: If all models make similar errors (likely, since they're trained similarly), ensemble won't help.

### 3. Attention from Translation Model (Not Tested)

Use attention weights from a neural MT model as alignment signal:
```python
score = 0.7 * embedding_sim + 0.3 * mt_attention
```

**Challenge**: Requires running a full MT model, significantly slower.

### 4. Context-Dependent Embeddings (Not Tested)

Instead of word-level LaBSE, use token-level embeddings from a model that sees the full sentence context.

**Challenge**: This is essentially what we already do — LaBSE provides contextualized embeddings.

## Conclusions

1. **Similarity confusion accounts for ~3-5% of alignments** and is the primary remaining error source.

2. **Gap-based filtering doesn't help** — it removes equal amounts of correct and incorrect alignments.

3. **Position bias provides marginal improvement** (+0.2% F1) but adds complexity and breaks some valid alignments.

4. **The problem is fundamental** to embedding-based alignment. Without syntactic information, distinguishing "gingen" from "eten" when both have ~0.74 similarity to "to" is impossible.

5. **For a language learning application**, the current ~95% accuracy is acceptable. Users will occasionally see wrong alignments, but the vast majority are correct. The UI should make it easy to ignore or report suspicious alignments.

## Recommendation

**Keep the current `optimal_bidirectional` method without modifications.**

The added complexity of gap thresholds or position bias isn't worth the marginal (or zero) improvement. Instead:

1. Accept ~5% error rate as inherent limitation
2. Consider UI indicators for low-confidence alignments (gap < 0.05)
3. Allow users to report/correct wrong alignments
4. Focus optimization efforts elsewhere (translation quality, UI/UX)

## Files

- `SIMILARITY_CONFUSION.md` — This document
- `FINDINGS.md` — Overall alignment method findings
- `alignment_methods.py` — Method implementations
- `test_alignment_methods.py` — Benchmark runner
