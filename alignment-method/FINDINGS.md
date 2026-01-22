# Alignment Method Comparison: Findings & Recommendations

## Overview

This document summarizes the findings from comparing different word alignment methods for Dutch-English sentence pairs. The goal is to find the optimal method for an interlinear bilingual reader focused on vocabulary learning through extensive reading.

## Test Setup

- **Source**: 10 Dutch sentences from "Het Diner" by Herman Koch
- **Target**: English translations
- **Ground truth**: Manually created golden alignments
- **Similarity model**: LaBSE (Language-agnostic BERT Sentence Embedding)

## Methods Tested

### Original Methods

| Method | Description |
|--------|-------------|
| `forward_full` | Every source word picks best target (no threshold) |
| `current_fwd` | Forward with 0.85 similarity threshold |
| `current_rev` | Each target picks best source (no threshold) |
| `intersection` | Only alignments agreed by both fwd and rev |
| `fwd_rev_union` | Union of forward (with threshold) + reverse |

### Length-Adaptive Methods

| Method | Description |
|--------|-------------|
| `len_optimal` | src>tgt: pure reverse \| src≤tgt: reverse+fallback |
| `len_primary_fallback` | Length-appropriate primary + fallback for coverage |
| `len_aware_union` | Forward (coverage) + reverse (multi-word), always |

### Reverse with Fallback Methods

| Method | Description |
|--------|-------------|
| `rev_full_fb` | Reverse + full forward fallback (100% coverage) |
| `rev_smart_fb` | Reverse + forward fallback only if similarity ≥ 0.7 |
| `rev_cascade_fb` | Reverse + cascading threshold fallback |

## Key Findings

### 1. Reverse Alignment Outperforms Forward

The reverse method (`current_rev`) achieved the highest F1 score (0.942) because:
- Each target word picks its best source word
- Naturally captures multi-word alignments (e.g., "gereserveerd" → "made a reservation")
- Leaves function words unaligned (which is often correct)

### 2. Length Ratio Matters

Performance varies based on source vs target length:

| Direction | Best Method | Reason |
|-----------|-------------|--------|
| Dutch > English | `current_rev` (pure) | Extra Dutch words are usually function words that shouldn't align |
| Dutch ≤ English | `rev_full_fb` | Fallback needed to catch orphaned content words |

### 3. The Coverage-Accuracy Tradeoff

| Coverage Need | Best Method | F1 Score |
|---------------|-------------|----------|
| Best quality (93%) | `len_optimal` | **0.948** |
| 100% coverage | `rev_full_fb` | 0.916 |

The 7% of words left unaligned by `len_optimal` are mostly function words:
- Articles: "de", "het"
- Particles: "er", "ook", "wel"
- Untranslatable words: "eigenlijk", "zelf"

### 4. Why Forced Alignments Hurt

When we force alignments for all words:
- Precision drops from 0.942 → 0.876
- Function words get incorrect translations
- Example: "er" might align to "it" or "there" incorrectly

## Results Summary

| Method | F1 | Precision | Recall | Coverage |
|--------|-----|-----------|--------|----------|
| **len_optimal** | **0.948** | 0.937 | 0.960 | 93.1% |
| current_rev | 0.942 | 0.942 | 0.942 | 90.3% |
| rev_full_fb | 0.916 | 0.876 | 0.964 | 100% |
| len_primary_fallback | 0.914 | 0.873 | 0.964 | 100% |
| fwd_rev_union | 0.929 | 0.913 | 0.946 | 93.2% |
| forward_full | 0.861 | 0.915 | 0.836 | 100% |

## Recommendations

### For Vocabulary Learning (Recommended)

**Use `len_optimal`** (F1 = 0.948, 93% coverage)

```python
def length_adaptive_optimal(sim_matrix):
    m, n = sim_matrix.shape
    if m > n:
        return current_rev(sim_matrix)  # Pure reverse
    else:
        return rev_full_fallback(sim_matrix)  # Reverse + fallback
```

**Rationale**:
- Accurate alignments for content words (nouns, verbs, adjectives)
- Function words without translations signal grammatical complexity
- Wrong associations are more harmful than missing translations for learning

**UI Suggestion**: Show a visual indicator (dot, dash) for unaligned words with hover tooltip: "grammatical particle - no direct translation"

### For 100% Coverage Requirements

**Use `rev_full_fb`** (F1 = 0.916, 100% coverage)

```python
def rev_full_fallback(sim_matrix):
    # Primary: reverse
    for j in range(n):
        i = argmax(sim_matrix[:, j])
        alignments.add((i, j))

    # Fallback: forward for orphaned sources
    for i in range(m):
        if i not in covered:
            j = argmax(sim_matrix[i, :])
            alignments.add((i, j))
```

**Rationale**:
- Every word gets a translation
- 3% F1 drop is acceptable if coverage is critical
- Consider visually marking low-confidence alignments

## Algorithm Details

### The `len_optimal` Method

```
Input: similarity matrix (m × n) where m = source words, n = target words

If source > target (compression):
    Use pure REVERSE alignment
    - Each target picks its best source
    - Some source words remain unaligned (usually function words)

Else (expansion or equal):
    Use REVERSE + FORWARD FALLBACK
    - Each target picks its best source
    - Then: each unaligned source picks its best target

Output: list of (source_idx, target_idx) pairs
```

### Why This Works

1. **Compression (src > tgt)**: Multiple source words map to fewer target words. Reverse naturally handles this - target words pick their best source, and "extra" source words (usually function words) stay unaligned.

2. **Expansion (src ≤ tgt)**: Source words expand to more target words. Reverse gives sources multiple targets. Fallback catches any orphaned content words.

## Threshold-Based Filtering Analysis

We analyzed whether threshold-based filtering could identify untranslatable particles:

### Similarity Statistics

| Metric | Words WITH alignments | Words WITHOUT alignments |
|--------|----------------------|-------------------------|
| max_sim | 0.946 | 0.839 |
| **gap (best - 2nd)** | **0.100** | **0.024** |
| max - mean | 0.198 | 0.103 |

The **gap metric** (difference between best and second-best match) is the most discriminating feature. Function words match multiple targets similarly (low gap), while content words have a clear best match (high gap).

### Threshold Methods Tested

| Method | Precision | Recall | F1 | Coverage |
|--------|-----------|--------|-----|----------|
| thresh_gap (≥0.05) | 0.988 | 0.648 | 0.771 | 71.2% |
| thresh_diff (≥0.12) | 0.979 | 0.779 | 0.855 | 86.2% |
| thresh_gap_rev | 0.934 | 0.942 | 0.937 | 91.1% |

### Key Finding

Gap-based thresholding achieves very high precision but sacrifices too much recall. When combined with reverse alignment (`thresh_gap_rev`), results improve but don't exceed the simpler `optimal` method.

**Conclusion**: The reverse alignment method naturally filters function words without explicit thresholding. Adding gap thresholds doesn't improve results because:
1. Even function words have non-zero gaps
2. LaBSE gives high similarity scores to function words
3. The reverse method already leaves function words unaligned

## Final Recommended Method

```python
def optimal_bidirectional(sim_matrix):
    """
    Language-agnostic optimal alignment.
    F1=0.948, Precision=0.937, Recall=0.960, Coverage=93.1%
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Primary: Reverse (each target picks best source)
    for j in range(n):
        i = argmax(sim_matrix[:, j])
        alignment_set.add((i, j))

    # Fallback: Forward for orphaned sources (only when src <= tgt)
    if m <= n:
        covered_src = {i for i, j in alignment_set}
        for i in range(m):
            if i not in covered_src:
                j = argmax(sim_matrix[i, :])
                alignment_set.add((i, j))

    return sorted(alignment_set)
```

This method is **language-agnostic** - it only uses:
1. Matrix shape comparison (m vs n)
2. Argmax operations on similarity scores

No language-specific rules, thresholds tuned on specific languages, or external resources required.

## Future Work

1. **Edge case testing**: Test with Dutch separable verbs, compound words, idioms
2. **Cross-language validation**: Test if these methods work for German, Italian, French, Spanish
3. **LLM-guided translations**: Explore prompting LLMs for more alignable translations

## Files

```
alignment-method/
├── FINDINGS.md                   # This document
├── compute_similarities.py       # Pre-compute LaBSE similarity matrices
├── alignment_methods.py          # All alignment method implementations
├── test_alignment_methods.py     # Comparison test runner
└── data/
    ├── similarity_matrices.json  # Cached similarity matrices
    └── golden_alignments.json    # Human-verified ground truth
```

## Usage

```bash
# From server directory (has Python environment)
cd server

# Regenerate similarity matrices
uv run python ../alignment-method/compute_similarities.py

# Run comparison tests
uv run python ../alignment-method/test_alignment_methods.py
```
