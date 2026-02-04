# Context Experiments: Findings Summary

## Goal
Find methods to alleviate the "similarity confusion" problem where two source words have nearly identical cosine similarities to the same target word.

## Experiments Conducted

### 1. Multi-Sentence Context Embedding

**Hypothesis**: Embedding sentences with surrounding context gives the transformer more information to disambiguate semantically similar words.

**Method**: Instead of embedding each sentence pair independently, embed multiple consecutive sentences together and extract the target sentence's embeddings.

**Results**:

| Context Window | current_rev F1 | fwd_rev_union F1 | optimal F1 |
|----------------|----------------|------------------|------------|
| 0 (baseline)   | **0.9645**     | **0.9595**       | **0.9565** |
| 1 sentence     | 0.9630 (-0.15%)| 0.9550 (-0.47%)  | 0.9542 (-0.24%) |
| 2 sentences    | 0.9582 (-0.65%)| 0.9503 (-0.96%)  | 0.9510 (-0.57%) |
| 3 sentences    | 0.9504 (-1.46%)| 0.9411 (-1.92%)  | 0.9440 (-1.31%) |

**Conclusion**: **More context = worse performance**. LaBSE was trained on sentence-level tasks, so adding context actually degrades embedding quality. The hypothesis doesn't hold.

---

### 2. Bidirectional Consistency

**Hypothesis**: When forward alignment (src→tgt) disagrees with reverse (tgt→src), it signals uncertainty that can be exploited.

**Analysis**:
- **Both agree**: 99.4% correct (535/538 alignments)
- **Rev only**: 81.4% correct (79/97 alignments)
- **Fwd only**: 15.0% correct (6/40 alignments)

Key insight: When only forward agrees, it's almost always wrong!

**Methods Tested**:

| Method | F1 | vs Baseline |
|--------|-----|-------------|
| tiebreak_strict_0.03 | **0.9693** | +0.0016 |
| fwd_boost_0.02 | **0.9693** | +0.0016 |
| consistency_filtered_0.02 | 0.9649 | -0.0028 |
| intersection | 0.9130 | -0.0547 |

**Best method**: `fwd_boost` - add small boost (0.02) to similarity matrix for pairs where forward alignment agrees, then run reverse alignment.

```python
def fwd_boost(sim_matrix, boost=0.02):
    m, n = sim_matrix.shape
    fwd_best = [argmax(sim_matrix[i, :]) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += boost
    return current_rev(boosted)
```

**Conclusion**: **Small but consistent improvement** (+0.16% F1). The key insight is that forward-only alignments are almost always wrong, so boosting mutual agreements helps.

---

### 3. Anchor Spread (Multi-word Alignment Support)

**Hypothesis**: If a source word has a very strong alignment to a target word, it might also align to adjacent targets (supporting multi-word expressions like "to eat").

**Analysis of "eten → to eat" case**:
- eten → eat: 0.949 (very strong anchor)
- eten → to: 0.737
- gingen → to: 0.773 (incorrectly wins by 0.036)

With 0.05 boost spread from "eten→eat" to "eten→to", the case is FIXED.

**Results**:

| Method | F1 | vs Baseline |
|--------|-----|-------------|
| baseline | 0.9677 | — |
| anchor_0.85_0.03 | 0.9630 | -0.0047 |
| anchor_0.90_0.05 | 0.9567 | -0.0110 |

**Conclusion**: **Hurts overall performance**. While anchor spread can fix specific multi-word cases, it creates more spurious alignments elsewhere. Net effect is negative.

---

### 4. Second-Order Similarity

**Hypothesis**: Good alignments have neighbors that also align well.

**Methods Tested**:
- Neighbor boost: boost if neighboring src/tgt are aligned
- Phrase coherence: boost alignments forming contiguous phrases
- Multi-word aware: use strong alignments as "anchors" and prefer nearby sources

**Results**: All methods performed equal or worse than baseline.

**Conclusion**: **No improvement**. The information is too noisy to be useful.

---

### 5. Combined Methods

Tested combinations of fwd_boost + anchor_spread with various parameters.

**Results**: No combination beat `fwd_boost` alone.

---

## Summary

| Approach | Best F1 | Change | Verdict |
|----------|---------|--------|---------|
| Baseline (current_rev) | 0.9677 | — | — |
| Multi-sentence context | 0.9504 | -1.8% | ❌ Worse |
| Bidirectional fwd_boost | **0.9693** | +0.16% | ✅ Best |
| Anchor spread | 0.9630 | -0.5% | ❌ Worse |
| Second-order | 0.9677 | 0% | ❌ No help |

## Recommended Method

**Use `fwd_boost` with boost=0.02**

```python
def fwd_boost(sim_matrix: np.ndarray, boost: float = 0.02) -> Set[Tuple[int, int]]:
    """
    Boost similarity for pairs where forward alignment agrees, then run reverse.

    Rationale: Forward-only alignments are 85% wrong, so boosting mutual
    agreements increases confidence for correct alignments.
    """
    m, n = sim_matrix.shape
    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]

    boosted = sim_matrix.copy()
    for i in range(m):
        j = fwd_best[i]
        boosted[i, j] += boost

    # Run reverse alignment on boosted matrix
    alignments = set()
    for j in range(n):
        i = int(np.argmax(boosted[:, j]))
        alignments.add((i, j))

    return alignments
```

**Performance**:
- F1: 0.9693 (vs 0.9677 baseline)
- FP: 20 (vs 21)
- FN: 19 (vs 20)

## The Fundamental Limitation

The "gingen → to" vs "eten → to" confusion (gap = 0.036) cannot be fixed by any method tested. The problem is:

1. **Semantic similarity**: "gingen" (went) is genuinely more semantically similar to "to" than "eten" (eat) is
2. **Syntax vs semantics**: LaBSE captures semantics, not syntax. It doesn't know "to" is an infinitive marker
3. **Forward doesn't help**: Neither "gingen" nor "eten" has "to" as their forward best

This is an inherent limitation of embedding-based alignment. To fix it would require:
- POS tagging (syntax information)
- Fine-tuning on word alignment data
- Different model architecture

For a language learning application, the ~3-5% error rate remains acceptable.

## Files

- `experiment_context.py` - Multi-sentence context experiment
- `experiment_context_full.py` - Full benchmark with context
- `experiment_bidirectional.py` - Bidirectional consistency methods
- `experiment_tiebreak.py` - Tiebreak variations
- `experiment_second_order.py` - Second-order similarity methods
- `experiment_anchor_spread.py` - Anchor spread for multi-word
- `experiment_combined.py` - Combined method experiments
- `experiment_best_method.py` - Detailed analysis of best method
