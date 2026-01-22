# Alignment Method Comparison - Handoff Document

**Date**: January 22, 2025
**Status**: Dutch-English analysis complete, ready for cross-language validation

---

## What We Did

### 1. Built Testing Infrastructure
- `compute_similarities.py`: Pre-computes LaBSE similarity matrices
- `alignment_methods.py`: 20+ alignment method implementations
- `test_alignment_methods.py`: Comparison framework with precision/recall/F1/coverage metrics
- `data/golden_alignments.json`: Human-verified ground truth for 10 Dutch sentences

### 2. Tested Multiple Alignment Approaches

| Category | Methods Tested |
|----------|----------------|
| Basic | forward_full, current_fwd, current_rev, intersection |
| Length-adaptive | len_switch, len_optimal, len_primary_fallback |
| Reverse+fallback | rev_full_fb, rev_smart_fb, rev_cascade_fb |
| Threshold-based | thresh_gap, thresh_diff, thresh_combined, thresh_adaptive |

### 3. Key Findings

**Best method: `optimal_bidirectional`** (aka `len_optimal`)
- F1 = 0.948, Precision = 0.937, Recall = 0.960, Coverage = 93.1%
- Language-agnostic (only uses matrix shape + argmax)

**The algorithm:**
```python
def optimal_bidirectional(sim_matrix):
    m, n = sim_matrix.shape
    alignments = set()

    # Step 1: Reverse (each target picks best source)
    for j in range(n):
        i = argmax(sim_matrix[:, j])
        alignments.add((i, j))

    # Step 2: Forward fallback ONLY if src <= tgt
    if m <= n:
        covered = {i for i, j in alignments}
        for i in range(m):
            if i not in covered:
                j = argmax(sim_matrix[i, :])
                alignments.add((i, j))

    return alignments
```

**Why it works:**
- When src > tgt (compression): Pure reverse leaves extra source words (usually function words) unaligned - this is correct behavior
- When src <= tgt (expansion): Reverse + fallback ensures content words get aligned

**Threshold filtering conclusion:** Doesn't help. LaBSE gives high similarity to function words, and reverse alignment already naturally filters them.

---

## Current File Structure

```
alignment-method/
├── FINDINGS.md              # Detailed findings and recommendations
├── HANDOFF.md               # This document
├── compute_similarities.py  # Generate similarity matrices
├── alignment_methods.py     # All method implementations (20+)
├── test_alignment_methods.py # Test runner
├── source.txt               # Dutch source text (not used - hardcoded in compute_similarities.py)
├── translation.txt          # English translation (not used)
└── data/
    ├── similarity_matrices.json  # Pre-computed LaBSE similarities (10 sentences)
    └── golden_alignments.json    # Human-verified alignments
```

---

## Next Steps: Cross-Language Validation

### Hypothesis to Test
The `optimal_bidirectional` method is language-agnostic and should work for:
- German → English
- Italian → English
- French → English
- Spanish → English

### What Needs to Be Done

1. **Create test sentences for each language pair**
   - 5-10 sentences per language
   - Mix of: simple sentences, compound words, verb constructions, function words
   - Include challenging cases specific to each language:
     - **German**: Separable verbs ("Ich rufe dich an"), compound nouns ("Krankenhaus")
     - **Italian**: Pro-drop ("Mangio" = "I eat"), clitics ("Lo vedo")
     - **French**: "ne...pas" negation, reflexive verbs
     - **Spanish**: Pro-drop, clitics, enclitic pronouns

2. **Create golden alignments for each**
   - Same format as `data/golden_alignments.json`
   - Mark genuinely untranslatable words with empty alignment arrays

3. **Run `compute_similarities.py` for each language**
   - Update `SENTENCE_PAIRS` in the script
   - Or create separate scripts per language

4. **Compare results**
   - Does `optimal_bidirectional` maintain F1 > 0.90?
   - Are there language-specific patterns that break it?
   - Do we need language-specific adjustments?

### Potential Issues to Watch For

| Language | Potential Challenge |
|----------|---------------------|
| German | Long compound words may have low similarity to multi-word English |
| Italian | Pro-drop means source often shorter than target |
| French | "ne...pas" wraps verbs - may confuse alignment |
| Spanish | Similar to Italian with pro-drop |

---

## How to Run Tests

```bash
# From server directory (has Python environment with dependencies)
cd server

# Regenerate similarity matrices (after updating SENTENCE_PAIRS)
uv run python ../alignment-method/compute_similarities.py

# Run comparison tests
uv run python ../alignment-method/test_alignment_methods.py

# Quick test of specific method
uv run python -c "
import sys
sys.path.insert(0, '../alignment-method')
from alignment_methods import optimal_bidirectional
import numpy as np

# Test with a similarity matrix
sim = np.array([[0.9, 0.3], [0.4, 0.8], [0.5, 0.6]])
print(optimal_bidirectional(sim))
"
```

---

## User Context

**App purpose**: Bilingual reader for vocabulary learning through extensive reading

**User's 3 narratives** (from this session):
1. ✅ Stress test with Dutch edge cases - partially done, could expand
2. ⏳ **Cross-language validation** - NEXT UP
3. ⏳ LLM-guided translations for better alignability - future work

**Decision made**: Accuracy > Coverage for vocabulary learning
- Function words without translations = useful signal to learners
- Wrong alignments are more harmful than missing ones
- UI should show indicator for unaligned words (e.g., dot with tooltip)

---

## Quick Reference: Best Methods by Use Case

| Use Case | Method | F1 | Coverage |
|----------|--------|-----|----------|
| Best quality | `optimal` / `len_optimal` | 0.948 | 93.1% |
| 100% coverage needed | `rev_full_fb` | 0.916 | 100% |
| High precision | `intersection` | 0.990 | 90.0% |
| Pure reverse baseline | `current_rev` | 0.942 | 90.3% |
