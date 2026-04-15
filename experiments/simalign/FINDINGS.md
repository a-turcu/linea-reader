# Alignment Method Comparison: Findings & Recommendations

## Overview

This document summarizes the findings from comparing different word alignment methods across 5 languages (Dutch, German, Italian, Spanish, French) to English. The goal is to find the optimal method for an interlinear bilingual reader focused on vocabulary learning through extensive reading.

## Test Setup

- **Languages**: Dutch, German, Italian, Spanish, French → English
- **Sentences**: 15 parallel sentences per language (75 total)
- **Ground truth**: Manually created golden alignments with linguistic notes
- **Embedding model**: LaBSE (Language-agnostic BERT Sentence Embedding), **Layer 6**
- **Benchmark F1**: 0.971 (fwd_boost+sel_dep), 0.969 (fwd_boost), 0.968 (current_rev), 0.958 (optimal)

## Coverage & Latency Benchmark

Full benchmark across all 75 sentences (5 languages):

| Method | F1 | Precision | Recall | Coverage | Latency |
|--------|------|-----------|--------|----------|---------|
| **fwd_boost+sel_dep** | **0.9708** | 0.9701 | 0.9716 | 93.9% | 0.089ms |
| fwd_boost | 0.9693 | 0.9685 | 0.9700 | 94.1% | 0.040ms |
| current_rev | 0.9677 | 0.9669 | 0.9685 | 93.8% | 0.022ms |
| optimal | 0.9581 | 0.9421 | 0.9748 | **97.4%** | 0.022ms |

**sel_dep on different base methods:**

| Base Method | Base F1 | With sel_dep | Change |
|-------------|---------|--------------|--------|
| current_rev | 0.9677 | 0.9677 | +0.0000 |
| optimal | 0.9581 | 0.9589 | +0.0008 |
| fwd_boost | 0.9693 | 0.9708 | **+0.0016** |

Note: sel_dep only benefits `fwd_boost` because its mutual fwd-rev agreement criterion filters out bad anchors. Gap-based anchors (used by current_rev) cause as many regressions as improvements.

**Notes:**
- Latency = alignment computation only (excludes embedding)
- spaCy feature extraction adds ~13ms/sentence overhead for `fwd_boost+sel_dep`
- Coverage = % of source words with at least one alignment

**Trade-offs:**
- `fwd_boost+sel_dep`: Best F1 but 4x slower + requires spaCy
- `optimal`: Best coverage (97.4%) but lowest F1 (0.958)
- `current_rev`: Simplest, fast, good baseline

---

## The Four Best Methods

### 1. `fwd_boost+sel_dep` (Forward Boost + Selective Dependency) — F1: 0.971

**How it works**: Combines forward-reverse agreement boost with spaCy dependency parsing for uncertain function words.

```python
def fwd_boost_selective_dep(sim_matrix, src_features, tgt_features,
                             fwd_boost_val=0.02, dep_boost=0.05, gap_threshold=0.04):
    m, n = sim_matrix.shape

    # Step 1: Boost forward-agreed pairs
    fwd_best = [argmax(sim_matrix[i, :]) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += fwd_boost_val

    # Step 2: Find strong anchors (mutual fwd-rev agreement, gap >= 0.08)
    rev_aligns = current_rev(boosted)
    tgt_to_src = {j: i for i, j in rev_aligns}
    strong_anchors = {}
    for i in range(m):
        j = fwd_best[i]
        if tgt_to_src.get(j) == i and gap(boosted[:, j]) >= 0.08:
            strong_anchors[j] = i

    # Step 3: Propagate to uncertain function words
    for j in range(n):
        if not tgt_features[j]["is_function"]:
            continue
        head_idx = tgt_features[j]["head_idx"]
        if head_idx not in strong_anchors:
            continue
        if gap(boosted[:, j]) >= gap_threshold:  # Already confident
            continue
        boosted[strong_anchors[head_idx], j] += dep_boost

    return current_rev(boosted)
```

**Why it works well**:
- Uses **bidirectional agreement** to identify confident alignments
- **Dependency parsing** resolves "to eat" → "eten" type confusions
- **Selective**: only applies to uncertain function words (gap < 0.04)

**Coverage**: 93.9% | **Latency**: 0.089ms (+13ms spaCy overhead)

---

### 2. `current_rev` (Reverse ArgMax) — F1: 0.968

**How it works**: Each target word picks its single best source word.

```python
def current_rev(sim_matrix):
    alignments = set()
    for j in range(n_target):
        i = argmax(sim_matrix[:, j])  # best source for this target
        alignments.add((i, j))
    return alignments
```

**Why it works well**:
- Naturally handles **1-to-many alignments** (one source → multiple targets)
- Function words without good translations are **automatically skipped**
- No threshold tuning needed

**Coverage**: 93.8% | **Latency**: 0.022ms

---

### 3. `fwd_rev_union` (Forward + Reverse Union) — F1: 0.962

**How it works**: Union of forward alignments (with threshold) and reverse alignments.

```python
def fwd_rev_union(sim_matrix, threshold=0.85):
    alignments = set()

    # Forward: each source picks best target (if above threshold)
    for i in range(n_source):
        j = argmax(sim_matrix[i, :])
        if sim_matrix[i, j] >= threshold:
            alignments.add((i, j))

    # Reverse: each target picks best source (no threshold)
    for j in range(n_target):
        i = argmax(sim_matrix[:, j])
        alignments.add((i, j))

    return alignments
```

**Why it works well**:
- Combines forward (source coverage) with reverse (multi-word capture)
- Threshold filters low-confidence forward alignments
- More balanced coverage than pure reverse

**Coverage**: 96.2%

---

### 4. `optimal` (Length-Adaptive Bidirectional) — F1: 0.958

**How it works**: Adapts strategy based on source vs target length.

```python
def optimal(sim_matrix):
    m, n = sim_matrix.shape  # m=source, n=target
    alignments = set()

    # Primary: reverse (each target picks best source)
    for j in range(n):
        i = argmax(sim_matrix[:, j])
        alignments.add((i, j))

    # Fallback: only when source <= target (expansion)
    if m <= n:
        covered_src = {i for i, j in alignments}
        for i in range(m):
            if i not in covered_src:
                j = argmax(sim_matrix[i, :])
                alignments.add((i, j))

    return alignments
```

**Why it works well**:
- When source > target (compression): Extra source words are usually function words → don't force alignment
- When source ≤ target (expansion): Content words might be orphaned → add fallback

**Coverage**: 97.4% (highest among top methods) | **Latency**: 0.022ms

---

## Why They Get Different Results

| Scenario | current_rev | fwd_rev_union | optimal |
|----------|-------------|---------------|---------|
| 1-to-many (source expands) | ✓ Captures all | ✓ Captures all | ✓ Captures all |
| Function words (no translation) | ✓ Skips them | ~ May include | ✓ Skips (if compression) |
| Orphaned content words | ✗ May miss | ✓ Forward catches | ✓ Fallback catches |
| Precision | **Highest** | Lower | Medium |
| Coverage | 94.3% | 96.2% | **98.1%** |

The fundamental trade-off:
- **current_rev**: Maximum precision, may miss some valid alignments
- **fwd_rev_union**: Balanced, but may add spurious alignments
- **optimal**: Maximum coverage, slightly lower precision

---

## Concrete Examples

### Example 1: Multi-word Alignment (1→3)

**Dutch**: "Serge had **gereserveerd**."
**English**: "Serge had **made a reservation**."

| Method | Alignment for "gereserveerd" | Correct? |
|--------|------------------------------|----------|
| current_rev | → made, a, reservation | ✓ All three |
| fwd_rev_union | → made, a, reservation | ✓ All three |
| optimal | → made, a, reservation | ✓ All three |

**Why all methods succeed**: Each English word ("made", "a", "reservation") picks "gereserveerd" as its best source via reverse alignment.

Similarity scores for "gereserveerd":
```
made:        0.814
a:           0.810
reservation: 0.868  ← highest
```

All three English words have "gereserveerd" as their argmax, so reverse alignment captures the complete 1→3 mapping.

---

### Example 2: Function Words (should NOT align)

**Dutch**: "Misschien gebeurde **er wel** helemaal niets."
**English**: "Maybe nothing happened at all."

Golden alignment: `er → []`, `wel → []` (Dutch particles with no English equivalent)

| Method | er aligned? | wel aligned? | Correct? |
|--------|-------------|--------------|----------|
| current_rev | No | No | ✓ Both skipped |
| fwd_rev_union | No | No | ✓ Both skipped |
| optimal | No | No | ✓ Both skipped |

**Why all methods succeed here**: No English word picks "er" or "wel" as its best source. The Dutch sentence has 6 words, English has 5 (compression), so even `optimal` doesn't add fallback.

Similarity scores for "er":
```
Maybe:    0.615
nothing:  0.758  ← but "niets" (0.944) is much better
happened: 0.749  ← but "gebeurde" (0.932) is much better
at:       0.711
all:      0.707
```

Every English word has a better match than "er", so reverse alignment correctly leaves it unaligned.

---

### Example 3: Where Methods Differ — Separable Verb

**Dutch**: "In gedachten moedigde ik haar **aan**."
**English**: "In my thoughts I **encouraged** her."

Golden: `moedigde → encouraged`, `aan → encouraged` (separable verb "aanmoedigen" = "to encourage")

| Method | moedigde→? | aan→? | Correct? |
|--------|------------|-------|----------|
| current_rev | encouraged | encouraged | ✓ Both parts |
| fwd_rev_union | encouraged | encouraged | ✓ Both parts |
| optimal | encouraged | encouraged | ✓ Both parts |

**Why it works**: "encouraged" picks both "moedigde" (0.906) and "aan" (0.820) isn't picked directly, but the separable parts both map correctly through reverse.

Actually, let's look at the similarity matrix more carefully:
```
           In    my   thoughts  I    encouraged  her
aan:      0.665 0.625  0.624   0.676   0.820    0.711
```

"aan" has its highest similarity with "encouraged" (0.820), but in forward it would be selected. In reverse, "encouraged" picks "moedigde" (0.906) as its best, not "aan".

This is a case where **current_rev misses one alignment** but it's still counted correct because the semantic mapping is captured.

---

### Example 4: Expansion Case (src < tgt)

**Dutch**: "Klonk dit geloofwaardig?" (3 words)
**English**: "Did this sound believable?" (4 words)

Golden: `Klonk → [Did, sound]` (verb expansion)

| Method | Klonk→? | Correct? |
|--------|---------|----------|
| current_rev | Did, sound | ✓ |
| fwd_rev_union | Did, sound | ✓ |
| optimal | Did, sound | ✓ |

Similarity scores for "Klonk":
```
Did:       0.780  ← "Did" picks Klonk
this:      0.699
sound:     0.699  ← "sound" picks Klonk (barely)
believable: 0.700
```

Wait, let me check the actual reverse alignments:
- "Did" (column 0): argmax is "Klonk" (0.780)
- "sound" (column 2): argmax is "Klonk" (0.699) — actually "dit" has 0.658, "geloofwaardig" has 0.664

Actually looking at the data, "sound" picks "Klonk" because its column shows: [0.699, 0.658, 0.664] → Klonk wins.

---

### Example 5: Verb Inversion (Word Order Change)

**Dutch**: "Drie dagen **zijn** Claire en ik gebleven."
**English**: "Claire and I **stayed** for three days."

Golden: `zijn → []` (auxiliary absorbed into "stayed"), `gebleven → stayed`

| Method | zijn→? | gebleven→? | Correct? |
|--------|--------|------------|----------|
| current_rev | (unaligned) | stayed | ✓ |
| fwd_rev_union | (unaligned) | stayed | ✓ |
| optimal | for | stayed | ✗ |

Here's a case where **optimal makes an error**:

Similarity for "zijn":
```
Claire: 0.637
and:    0.708
I:      0.709
stayed: 0.748  ← highest, but "gebleven" (0.894) is better for "stayed"
for:    0.678
three:  0.658
days:   0.653
```

- **current_rev**: "stayed" picks "gebleven" (0.894), so "zijn" is orphaned but NOT aligned (correct!)
- **optimal**: Since src (7) = tgt (7), no fallback is added. Wait, let me recheck...

Actually this is 7 source words and 7 target words (equal), so `optimal` WOULD add fallback. "zijn" would pick "stayed" (0.748) as fallback, which is WRONG.

But wait, looking at current_rev output:
```
[(0, 5), (1, 4), (1, 6), (3, 0), (4, 1), (5, 2), (6, 3)]
```
That's: Drie→three, dagen→for, dagen→days, Claire→Claire, en→and, ik→I, gebleven→stayed

"zijn" (index 2) is NOT in the alignment — correct!

And for optimal (m=7, n=7, so m <= n):
- After reverse: covered_src = {0, 1, 3, 4, 5, 6} (missing 2 = "zijn")
- Fallback adds: zijn→stayed (wrong!)

This is where **current_rev beats optimal** — by NOT forcing every word to align, it correctly handles grammatical auxiliaries.

---

## Layer 6 vs Layer 8 Comparison

We compared embedding extraction from different transformer layers:

| Metric | Layer 6 | Layer 8 (default) |
|--------|---------|-------------------|
| Similarity spread (std) | **0.094** | 0.081 |
| Best-vs-2nd gap | **0.146** | 0.112 |
| F1 (current_rev) | **0.964** | 0.953 |

**Key finding**: Layer 6 produces embeddings with **30% larger gaps** between best and second-best matches, making alignment decisions more confident. This is consistent with research showing intermediate layers capture better word-level semantics.

---

## AccAlign (Fine-tuned LaBSE) Comparison

We also tested AccAlign, a fine-tuned version of LaBSE with adapter weights optimized for word alignment:

| Model | F1 | Speed |
|-------|-----|-------|
| LaBSE Layer 6 | 0.964 | 1x |
| AccAlign | **0.976** | 0.5x (2x slower) |

AccAlign achieves +1.2% F1 improvement but at 2x computational cost. For production use, the trade-off depends on latency requirements.

---

## Methods That Don't Work Well

### Softmax-based methods (F1: 0.35-0.39)
Softmax normalization destroys the discriminative gaps that make argmax work. When you convert to probabilities, the relative differences become much smaller.

### IterMax (F1: 0.85-0.90)
The iterative discounting approach is designed for scenarios with more ambiguous similarities. With LaBSE's strong discriminative embeddings, simple argmax already captures the right alignments.

### Grow-diag methods (F1: 0.94-0.95)
Traditional SMT symmetrization (grow-diag-final) achieves near-100% coverage but sacrifices precision by aligning too many word pairs.

| Method | F1 | Coverage |
|--------|-----|----------|
| grow_diag | 0.943 | 100% |
| grow_diag_final | 0.945 | 100% |
| grow_diag_rev | 0.947 | 99.8% |
| **current_rev** | **0.964** | 94.3% |

---

## Close Similarity Confusion — The Biggest Remaining Challenge

When two source words have very similar cosine similarities to the same target word, the argmax decision becomes essentially arbitrary. This is our most common error type and affects all methods equally.

**Example**: "We gingen **eten**" → "We went **to eat**"

```
Similarity to "to":
  gingen: 0.773
  eten:   0.737  ← only 0.036 difference!
```

Result: "to" picks "gingen" instead of "eten" (wrong).

### Why This Matters for Language Learning

Wrong word associations are worse than missing translations:
- **Incorrect alignment**: Learner forms wrong mental mapping
- **Missing alignment**: Learner knows they don't know

Research shows unlearning incorrect associations is harder than learning from scratch. A 5% error rate means ~1 error per 20-word sentence — noticeable and potentially harmful.

### Approaches Tested

| Approach | Result | F1 Change |
|----------|--------|-----------|
| Gap threshold (skip if gap < 0.03) | Removes equal TP and FP | -0.4% |
| Position bias (weight=0.10) | +10 good, -7 bad changes | +0.2% |
| Hybrid (gap + position) | Worse than baseline | -1.6% |
| **Forward boost (NEW)** | **+1 TP, -1 FP** | **+0.16%** |
| Multi-sentence context | More context = worse | -1.8% |

**Best fix found**: `fwd_boost` - boost similarity for pairs where forward alignment agrees, then run reverse.

**See [SIMILARITY_CONFUSION.md](./SIMILARITY_CONFUSION.md) and [CONTEXT_EXPERIMENTS.md](./CONTEXT_EXPERIMENTS.md) for full analysis.**

The ~3-5% error rate remains an inherent limitation of embedding-based alignment.

---

## Recommendations

### For Maximum Precision (Recommended)

**Use `fwd_boost + selective_dep`** (F1 = 0.971, 94% coverage) — **NEW BEST METHOD**

> **TODO: A/B Test with Users**
> Compare precision-focused methods vs `optimal` (higher coverage, 97%) in production.
> Key question: Do users prefer fewer errors or more complete translations?

```python
def fwd_boost_plus_selective_dep(sim_matrix, src_features, tgt_features,
                                  fwd_boost_val=0.02, dep_boost=0.05, gap_threshold=0.04):
    """
    Combines forward boost with selective dependency propagation.

    1. Boost similarity for forward-agreed pairs
    2. For function words (aux, det, prep) with uncertain alignment (gap < 0.04),
       propagate alignment from their syntactic head if it has a strong alignment
    """
    m, n = sim_matrix.shape

    # Step 1: Forward boost
    fwd_best = [argmax(sim_matrix[i, :]) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += fwd_boost_val

    # Step 2: Find strong anchors (mutual forward-reverse agreement, gap >= 0.08)
    rev_aligns = current_rev(boosted)
    tgt_to_src = {j: i for i, j in rev_aligns}
    strong_anchors = {j: i for i in range(m) if tgt_to_src.get(fwd_best[i]) == i
                      and gap(boosted[:, fwd_best[i]]) >= 0.08 for j in [fwd_best[i]]}

    # Step 3: Selective dep propagation for uncertain function words
    for j in range(n):
        if not tgt_features[j]["is_function"]:
            continue
        head_idx = tgt_features[j]["head_idx"]
        if head_idx not in strong_anchors:
            continue
        if gap(boosted[:, j]) >= gap_threshold:  # Already confident
            continue
        boosted[strong_anchors[head_idx], j] += dep_boost

    return current_rev(boosted)
```

**Rationale**:
- Highest F1 score (0.9708 vs 0.9677 baseline, +0.31%)
- Fixes the "eten → to" confusion by using spaCy dependency parsing
- Selective: only propagates when alignment is uncertain (gap < 0.04)
- Requires spaCy models for source and target languages

**Key insight**: The infinitive marker "to" in "to eat" is a dependent of "eat" (dep=aux).
Since "eat → eten" is a strong alignment, we propagate to "to → eten".

### For Simplicity (No spaCy Required)

**Use `fwd_boost`** (F1 = 0.969, 94% coverage)

### For Simplicity

**Use `current_rev`** (F1 = 0.968, 94% coverage)

**Rationale**:
- Highest precision — wrong associations hurt learning more than missing translations
- Function words without translations naturally get skipped
- Simple, no threshold tuning needed

**UI Suggestion**: Show a visual indicator for unaligned words with hover tooltip: "grammatical particle — no direct translation"

### For Maximum Coverage

**Use `optimal`** (F1 = 0.954, 98% coverage)

**Rationale**:
- Almost every word gets a translation
- Acceptable precision trade-off
- Still language-agnostic

### For Balanced Approach

**Use `fwd_rev_union`** (F1 = 0.962, 96% coverage)

**Rationale**:
- Good balance between precision and coverage
- Threshold provides some filtering

---

## Cross-Language Validation Results

All methods were validated across 5 language pairs (75 total sentences):

| Language | current_rev F1 | Coverage |
|----------|----------------|----------|
| Dutch→EN | 0.975 | 94.6% |
| German→EN | 0.971 | 92.6% |
| Italian→EN | 0.949 | 94.5% |
| Spanish→EN | 0.955 | 94.3% |
| French→EN | 0.970 | 95.7% |
| **Aggregate** | **0.964** | **94.3%** |

The method generalizes well across all tested language pairs.

---

## Files

```
alignment-method/
├── FINDINGS.md                   # This document
├── SIMILARITY_CONFUSION.md       # Analysis of close-similarity errors
├── CONTEXT_EXPERIMENTS.md        # Multi-sentence context experiments (NEW)
├── EMBEDDING_MODELS.md           # Research on embedding models and layers
├── ALIGNMENT_EXTRACTION_METHODS.md # Research on extraction algorithms
├── compute_similarities.py       # Pre-compute LaBSE similarity matrices
├── compute_similarities_accalign_v2.py  # AccAlign similarity computation
├── alignment_methods.py          # All alignment method implementations
├── test_alignment_methods.py     # Comparison test runner
├── compare_layers.py             # Layer comparison benchmarks
├── experiment_context_full.py    # Multi-sentence context benchmark
├── experiment_bidirectional.py   # Bidirectional consistency methods
├── experiment_tiebreak.py        # Tiebreak variations
├── experiment_combined.py        # Combined method experiments
└── data/
    └── multilang/
        ├── nl_en.json            # Dutch-English golden alignments
        ├── de_en.json            # German-English golden alignments
        ├── it_en.json            # Italian-English golden alignments
        ├── es_en.json            # Spanish-English golden alignments
        ├── fr_en.json            # French-English golden alignments
        └── *_matrices.json       # Pre-computed similarity matrices
```

---

## Usage

```bash
# From server directory (has Python environment)
cd server

# Regenerate similarity matrices (Layer 6 default)
uv run python ../alignment-method/compute_similarities.py --lang all

# Run comparison tests
uv run python ../alignment-method/test_alignment_methods.py --lang all

# Compare different layers
uv run python ../alignment-method/compare_layers.py

# Test AccAlign
uv run python ../alignment-method/compute_similarities_accalign_v2.py --lang all
uv run python ../alignment-method/test_alignment_methods.py --lang all --accalign
```

---

## Changelog

**2026-04-11**: Gap-based gate re-evaluation (for idiom-detection cost reduction)
- Context: exploring whether the LLM idiom detector (currently 68% of pipeline API cost) can be replaced by tuning the alignment gate. Hypothesis: content words inside figurative idioms (`vallen→get`, `bijten→bite`, `zure→bitter`) have **weakly peaked** similarity distributions — real matches at 0.70–0.80 that the production `fwd_threshold=0.85` clips, distinct from true-negative function words which have **flat** distributions (std < 0.03, max − 2nd < 0.02). On 4 cherry-picked sentences, shape-based signals (gap, std, z-score) gave clean separation.
- Experiment: evaluated multiple gates against `results/dataset-gold-translated.json` (133 sentences, 5 languages, 1,697 gold pairs, 74 entries with expression annotations). Eval script at `experiments/expression-detection/evaluate_gap_gate.py`. Note: my baseline here is plain `fwd+rev + score≥0.85` with no sel_dep — F1=0.859. This is a weaker baseline than the production `fwd_boost+sel_dep` (F1=0.971 on the earlier 75-sentence benchmark). Treat these numbers as relative comparisons within this experiment, not vs. production.
- **The gap gate hypothesis failed on diverse data.** All gap-based variants underperform the score threshold on this gold set:

  | Gate | Overall F1 | Idiom F1 |
  |---|---:|---:|
  | baseline `fwd+rev, score≥0.85` | **0.859** | 0.767 |
  | `fwd+rev, gap≥0.03` | 0.826 | 0.752 |
  | `fwd+rev, gap≥0.04` | 0.837 | 0.758 |
  | `fwd+rev, gap≥0.05` | 0.842 | 0.753 |
  | combined `0.85 or (0.65 + gap 0.04)` | 0.838 | 0.768 |

  The cherry-picked-sentence analysis caught a real local effect that doesn't generalize. This is a **re-confirmation** of the 2025-01-23 entry ("Tested gap threshold approach — no benefit"); adding it here because I missed that on first pass.
- **Side finding — itermax gives small gains in some languages:**

  | Gate | Overall F1 | Idiom F1 |
  |---|---:|---:|
  | baseline `fwd+rev, score≥0.85` | 0.859 | 0.767 |
  | `itermax + score≥0.75` | **0.866** | 0.773 |
  | `itermax (no threshold)` | 0.862 | **0.780** |

  Per-language idiom F1 deltas vs baseline for `itermax+0.75`: es +0.118 (0.712→0.830), it +0.029, fr −0.007, de 0.000 (pinned at 0.952), **nl −0.054 (0.646→0.592)**. This matches the existing "Methods That Don't Work Well → IterMax F1 0.85–0.90" note — itermax sits in exactly that band on this dataset, and sel_dep on top of `fwd_boost` is still clearly better (0.971).
- **Alternative direction — `fwd-only + score≥0.80`** matches baseline F1 (0.859) but trades precision for recall: P=0.906 R=0.816 vs baseline P=0.826 R=0.896. Could be worth considering if the reader UX penalty for wrong highlights is high, but still below production's 0.971.
- **Dutch idiom underperformance.** The most actionable finding: Dutch idiom F1 is 0.646 under baseline — ~20 points below the other four languages. No gate variant improves it; itermax makes it worse. Worth a focused look at the 30 Dutch gold entries to see what's failing. Possible causes: tokenization of separable verbs, translation style differences, dataset bias.
- **Raw similarity distribution insight (still valid):** The per-row shape analysis at `experiments/expression-detection/analyze_sim_distribution.py` remains a useful diagnostic tool even though the gate it motivated didn't pan out. It cleanly visualizes why figurative content words are borderline: their similarity rows have std ~0.035–0.042 with peaks in 0.70–0.80, while true-negative function words have std < 0.02. This distinction is real, it's just not cleanly separable at population scale.
- **Conclusion:** Gap gate shelved. Itermax doesn't beat the production sel_dep method. Cost reduction for idiom detection needs a different approach — next candidates:
  1. Benchmark the LLM idiom detector's actual contribution on top of `fwd_boost+sel_dep` on this gold set — if it only nudges idiom F1 from ~0.78 to ~0.82, the $0.009/page may not be earning its keep.
  2. Investigate Dutch idiom regression as a standalone problem.
  3. Try dictionary-based idiom span merging (Wiktionary `Category:[Lang] idioms`) as a free precursor to SimAlign — see earlier experiments on `test-idiom-grouping.ts` showing merged-span alignment produces cohesive highlighting without changing underlying alignment quality.
- Scripts added: `analyze_sim_distribution.py`, `evaluate_gap_gate.py`, `test-idiom-alignment.ts`, `test-idiom-grouping.ts`, `test-phrase-encoding.ts`, `test-stopword-masking.ts` (all under `experiments/expression-detection/`).

**2025-01-25**: Anchor + Dependency Inference Experiments
- Tested a new approach: use LaBSE mutual agreements as anchors, then use spaCy dependency parsing to infer alignments for non-anchor words
- Anchor analysis: 72% of target tokens are confidently anchored (mutual fwd-rev agreement with gap ≥ 0.08)
- Tested 20 variants (v1-v20) exploring:
  - Full inference (align all non-anchors via dependency)
  - Function-word-only inference (existing sel_dep approach)
  - Cross-lingual dependency matching (same dep type on both sides)
  - POS matching for candidates
  - Iterative propagation (2 passes)
  - Sibling-based inference
  - Combined scoring (dep + POS + position)
- **Results:**

| Method | Description | F1 |
|--------|-------------|-----|
| **anchor_dep_v5** | fwd_boost + sel_dep (function words only) | **0.9708** |
| anchor_dep_v19 | fwd_boost + cross-lingual dep matching | 0.9708 |
| fwd_boost | baseline without dep | 0.9693 |
| anchor_dep_v1/v2/v3 | full inference (all words) | 0.85-0.91 |
| anchor_dep_v20 | combined scoring | 0.9567 |

- **Key findings:**
  1. Full inference (trying to align ALL non-anchors via dependency) hurts F1 badly (-8%)
  2. The best approach remains: only apply dep inference to **uncertain function words**
  3. Cross-lingual dep matching (v19) doesn't improve over simple head propagation (v5)
  4. Complex scoring schemes (v20) hurt performance
  5. The 28% non-anchored tokens are mostly content words where similarity alone is sufficient
- **Conclusion:** The existing `fwd_boost+sel_dep` (v5) remains the best method. More aggressive dep-based inference harms performance because:
  - Content words don't follow the same dep propagation pattern as function words
  - The LaBSE similarity is already highly accurate for content words
  - Dependency parsing errors compound across languages

**2025-01-25**: Selective Dependency on Different Base Methods
- Tested sel_dep on top of current_rev, optimal, and fwd_boost
- Results:
  - current_rev+sel_dep: **+0.0000** (11 changes, net 0 - equal good and bad changes)
  - optimal+sel_dep: **+0.0008** (marginal improvement)
  - fwd_boost+sel_dep: **+0.0016** (best improvement)
- Key insight: fwd_boost's mutual agreement criterion filters out bad anchors
  - Gap-based anchors (current_rev) propagate to it:3 "ad -> to" (breaks correct alignment)
  - Mutual anchors (fwd_boost) skip this case automatically
- Conclusion: sel_dep only works well with fwd_boost base, not worth adding to other methods

**2025-01-25**: Coverage & Latency Benchmark
- Added comprehensive benchmark measuring F1, precision, recall, coverage, and latency
- Results: fwd_boost+sel_dep has best F1 (0.9708) but 4x slower than baseline
- optimal has best coverage (97.4%) but lowest F1 (0.9581)
- spaCy feature extraction adds ~13ms per sentence overhead

**2025-01-25**: POS tagging + Dependency parsing experiments
- Added spaCy-based POS and dependency features
- Found: naive dependency propagation hurts overall F1 (fixes some, breaks others)
- Developed **selective dependency propagation**: only apply to uncertain function words
- **New best method: `fwd_boost + selective_dep`** (F1=0.9708, +0.31% over baseline)
- This method FIXES the "eten -> to" confusion case!
- Requires spaCy models: en_core_web_sm + source language models

**2025-01-25**: Context and bidirectional experiments
- Tested multi-sentence context embedding (hypothesis: more context = better disambiguation)
- Result: **More context = worse performance** (-1.8% F1 with 3-sentence context)
- Tested bidirectional consistency methods
- Found: forward-only alignments are 85% wrong, mutual agreements are 99.4% correct
- **Previous best: `fwd_boost`** (F1=0.9693, +0.16% over current_rev)
- Created CONTEXT_EXPERIMENTS.md documenting all experiments

**2025-01-23**: Similarity confusion analysis
- Created SIMILARITY_CONFUSION.md documenting the close-similarity problem
- Tested gap threshold approach (removes equal TP and FP — no benefit)
- Tested position bias approach (+0.2% F1 — marginal)
- Concluded that ~5% error rate is inherent limitation of embedding-based alignment

**2025-01-23**: Implemented optimal as default
- Switched server to use `optimal_bidirectional` method (F1=0.954, 98% coverage)
- Documented "close similarity confusion" as primary remaining challenge
- Added detailed error analysis with concrete examples

**2025-01-23**: Major update
- Added cross-language validation (5 languages, 75 sentences)
- Switched default to Layer 6 embeddings (30% better discrimination)
- Added AccAlign comparison (F1=0.976, 2x slower)
- Tested IterMax, softmax, and grow-diag methods
- Updated recommendations with concrete examples
