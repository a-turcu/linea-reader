"""
Alignment methods operating on similarity matrices.

Each method takes a similarity matrix (m x n) where m = source words, n = target words.
Returns a list of (src_idx, tgt_idx) alignment pairs.
"""

import numpy as np
from typing import List, Tuple

Alignment = List[Tuple[int, int]]


def forward_full_coverage(sim_matrix: np.ndarray) -> Alignment:
    """
    Every source word picks its best target (no threshold).
    Guarantees 100% source coverage.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        alignments.append((i, j))

    return alignments


def forward_threshold_cascade(
    sim_matrix: np.ndarray,
    thresholds: List[float] = [0.85, 0.7, 0.5, 0.3, 0.0]
) -> Alignment:
    """
    Progressive threshold lowering for source words.
    First pass uses highest threshold, unaligned words try lower thresholds.

    Args:
        sim_matrix: (m x n) similarity matrix
        thresholds: List of thresholds to try in order (descending)

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    aligned = {}  # src_idx -> tgt_idx

    for threshold in thresholds:
        for i in range(m):
            if i in aligned:
                continue

            j = int(np.argmax(sim_matrix[i, :]))
            if sim_matrix[i, j] >= threshold:
                aligned[i] = j

    return [(i, j) for i, j in sorted(aligned.items())]


def forward_top_k(
    sim_matrix: np.ndarray,
    k: int = 2,
    delta: float = 0.1
) -> Alignment:
    """
    Allow multiple targets if scores are close to the best.
    Each source word aligns to its best target, plus any targets within delta of best.

    Args:
        sim_matrix: (m x n) similarity matrix
        k: Maximum number of target alignments per source word
        delta: Score difference threshold from best (e.g., 0.1 means within 10% of best)

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        row = sim_matrix[i, :]
        best_score = np.max(row)

        # Find all targets within delta of best score
        candidates = np.where(row >= best_score - delta)[0]

        # Take top k by score
        if len(candidates) > k:
            # Sort by score descending and take top k
            sorted_candidates = sorted(candidates, key=lambda j: row[j], reverse=True)
            candidates = sorted_candidates[:k]

        for j in candidates:
            alignments.append((i, int(j)))

    return alignments


def forward_reverse_union(sim_matrix: np.ndarray, fwd_threshold: float = 0.85) -> Alignment:
    """
    Union of forward and reverse alignments.
    Forward: each source picks best target (with threshold)
    Reverse: each target picks best source (no threshold)

    Args:
        sim_matrix: (m x n) similarity matrix
        fwd_threshold: Threshold for forward alignments

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Forward: each source picks best target
    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        if sim_matrix[i, j] >= fwd_threshold:
            alignment_set.add((i, j))

    # Reverse: each target picks best source
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    return sorted(alignment_set)


def current_fr_method(sim_matrix: np.ndarray, threshold: float = 0.85) -> Alignment:
    """
    Current SimAlign forward method with threshold.
    Baseline for comparison (matches simalign.py:142-159).

    Args:
        sim_matrix: (m x n) similarity matrix
        threshold: Minimum similarity for forward alignment

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        if sim_matrix[i, j] >= threshold:
            alignments.append((i, j))

    return alignments


def current_rev_method(sim_matrix: np.ndarray) -> Alignment:
    """
    Current SimAlign reverse method (no threshold).
    Each target picks its best source.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    return sorted(alignment_set)


def intersection_method(sim_matrix: np.ndarray, fwd_threshold: float = 0.85) -> Alignment:
    """
    Intersection of forward and reverse (high precision).

    Args:
        sim_matrix: (m x n) similarity matrix
        fwd_threshold: Threshold for forward alignments

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    fwd = set(current_fr_method(sim_matrix, fwd_threshold))
    rev = set(current_rev_method(sim_matrix))
    return sorted(fwd & rev)


# ============== LENGTH-ADAPTIVE METHODS ==============


def length_adaptive_switch(sim_matrix: np.ndarray) -> Alignment:
    """
    Switch between forward and reverse based on length ratio.

    - src > tgt (compression): Use forward (each src picks one tgt)
    - src < tgt (expansion): Use reverse (each tgt picks one src, src gets multiple)
    - src == tgt: Use intersection for precision

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    if m > n:
        # Compression: forward ensures each source gets something
        return forward_full_coverage(sim_matrix)
    elif m < n:
        # Expansion: reverse gives sources multiple targets
        return current_rev_method(sim_matrix)
    else:
        # Equal: use intersection for high precision
        return intersection_method(sim_matrix, fwd_threshold=0.0)


def length_adaptive_optimal(sim_matrix: np.ndarray) -> Alignment:
    """
    Optimal length-adaptive method based on empirical findings.

    - src > tgt (compression): Use pure reverse (no fallback)
      Rationale: Extra src words are usually function words that shouldn't align
    - src <= tgt (expansion/equal): Use reverse + full fallback
      Rationale: Need fallback to catch orphaned content words

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    if m > n:
        # Compression: pure reverse is best (proven empirically)
        return current_rev_method(sim_matrix)
    else:
        # Expansion or equal: reverse + fallback for coverage
        return rev_full_fallback(sim_matrix)


def length_adaptive_primary_fallback(sim_matrix: np.ndarray) -> Alignment:
    """
    Use length-appropriate direction as primary, other fills gaps.

    - src > tgt: Primary=forward, fallback=reverse for any uncovered src
    - src < tgt: Primary=reverse, fallback=forward for uncovered src
    - Always ensures 100% source coverage

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    if m >= n:
        # Primary: forward (each src picks best tgt)
        for i in range(m):
            j = int(np.argmax(sim_matrix[i, :]))
            alignment_set.add((i, j))
        # Fallback: add reverse alignments for additional coverage
        for j in range(n):
            i = int(np.argmax(sim_matrix[:, j]))
            alignment_set.add((i, j))
    else:
        # Primary: reverse (each tgt picks best src)
        for j in range(n):
            i = int(np.argmax(sim_matrix[:, j]))
            alignment_set.add((i, j))
        # Fallback: forward for any uncovered source words
        covered_src = {i for i, j in alignment_set}
        for i in range(m):
            if i not in covered_src:
                j = int(np.argmax(sim_matrix[i, :]))
                alignment_set.add((i, j))

    return sorted(alignment_set)


def length_ratio_threshold(sim_matrix: np.ndarray, base_threshold: float = 0.85) -> Alignment:
    """
    Adjust forward threshold based on length ratio.

    - High compression (src >> tgt): Lower threshold (more permissive)
    - High expansion (src << tgt): Higher threshold (more selective for fwd)
    - Intuition: When compressing, we need to align even weak matches

    Args:
        sim_matrix: (m x n) similarity matrix
        base_threshold: Base threshold before adjustment

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    ratio = m / n if n > 0 else 1.0

    # Adjust threshold: lower when compressing, higher when expanding
    # ratio > 1 (compression) -> lower threshold
    # ratio < 1 (expansion) -> higher threshold
    if ratio > 1:
        # Compression: reduce threshold (more permissive)
        threshold = base_threshold * (1 / ratio)
    else:
        # Expansion: keep or raise threshold
        threshold = min(base_threshold * (1 / ratio), 0.95)

    threshold = max(0.3, min(threshold, 0.95))  # Clamp to reasonable range

    return current_fr_method(sim_matrix, threshold)


def length_aware_union(sim_matrix: np.ndarray) -> Alignment:
    """
    Union of forward and reverse, with length-based filtering.

    - Forward: always include (ensures src coverage)
    - Reverse: only add if it doesn't duplicate forward for same src
    - When src < tgt: reverse adds multi-word alignments for sources

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Forward: each source picks its best target (always, for coverage)
    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        alignment_set.add((i, j))

    # Reverse: add additional alignments from target perspective
    # This helps when src < tgt (expansion case)
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    return sorted(alignment_set)


def length_adaptive_weighted(sim_matrix: np.ndarray) -> Alignment:
    """
    Weight forward vs reverse confidence based on length ratio.

    For each potential alignment, compute a weighted score:
    - Forward score: how strongly src_i wants tgt_j
    - Reverse score: how strongly tgt_j wants src_i
    - Weight by length ratio

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    ratio = m / n if n > 0 else 1.0

    # Weight: higher ratio (compression) favors forward
    fwd_weight = min(ratio, 2.0) / 2.0  # 0.5 to 1.0
    rev_weight = 1.0 - fwd_weight + 0.5  # 0.5 to 1.0

    alignment_set = set()

    # For each source word, find best weighted target
    for i in range(m):
        best_j = -1
        best_score = -1

        for j in range(n):
            # Forward: is j the best for i?
            fwd_rank = 1.0 if np.argmax(sim_matrix[i, :]) == j else 0.5
            # Reverse: is i the best for j?
            rev_rank = 1.0 if np.argmax(sim_matrix[:, j]) == i else 0.5

            # Combined score
            score = sim_matrix[i, j] * (fwd_weight * fwd_rank + rev_weight * rev_rank)

            if score > best_score:
                best_score = score
                best_j = j

        if best_j >= 0:
            alignment_set.add((i, best_j))

    # Also add reverse alignments for multi-word cases
    if ratio < 1.0:  # Expansion: add reverse
        for j in range(n):
            i = int(np.argmax(sim_matrix[:, j]))
            alignment_set.add((i, j))

    return sorted(alignment_set)


def rev_with_smart_fallback(sim_matrix: np.ndarray, fallback_threshold: float = 0.7) -> Alignment:
    """
    Reverse alignment + smart forward fallback for orphaned content words.

    - Primary: reverse (each target picks best source) - naturally skips function words
    - Fallback: forward only for uncovered sources with high similarity (content words)

    Args:
        sim_matrix: (m x n) similarity matrix
        fallback_threshold: Min similarity to add fallback alignment (filters function words)

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Primary: reverse (each target picks best source)
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    # Smart fallback: only align orphaned sources with high similarity
    covered_src = {i for i, j in alignment_set}
    for i in range(m):
        if i not in covered_src:
            j = int(np.argmax(sim_matrix[i, :]))
            # Only add if similarity is high enough (likely a content word)
            if sim_matrix[i, j] >= fallback_threshold:
                alignment_set.add((i, j))

    return sorted(alignment_set)


def rev_with_fallback_cascade(sim_matrix: np.ndarray) -> Alignment:
    """
    Reverse alignment + cascading threshold fallback.

    Tries progressively lower thresholds for orphaned words,
    allowing content words to be aligned while filtering noise.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Primary: reverse
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    # Cascading fallback for orphaned sources
    covered_src = {i for i, j in alignment_set}
    thresholds = [0.85, 0.75, 0.65]

    for threshold in thresholds:
        for i in range(m):
            if i not in covered_src:
                j = int(np.argmax(sim_matrix[i, :]))
                if sim_matrix[i, j] >= threshold:
                    alignment_set.add((i, j))
                    covered_src.add(i)

    return sorted(alignment_set)


def rev_full_fallback(sim_matrix: np.ndarray) -> Alignment:
    """
    Reverse alignment + full forward fallback (100% coverage).

    Like current_rev but ensures every source gets aligned.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Primary: reverse
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    # Full fallback: all orphaned sources
    covered_src = {i for i, j in alignment_set}
    for i in range(m):
        if i not in covered_src:
            j = int(np.argmax(sim_matrix[i, :]))
            alignment_set.add((i, j))

    return sorted(alignment_set)


# ============== THRESHOLD-BASED FILTERING METHODS ==============


def threshold_max_sim(sim_matrix: np.ndarray, threshold: float = 0.85) -> Alignment:
    """
    Only align source words with max similarity above threshold.

    Simple approach: if a word's best match isn't strong enough, skip it.

    Args:
        sim_matrix: (m x n) similarity matrix
        threshold: Minimum max similarity to align

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        if sim_matrix[i, j] >= threshold:
            alignments.append((i, j))

    return alignments


def threshold_gap(sim_matrix: np.ndarray, min_gap: float = 0.05) -> Alignment:
    """
    Only align if there's a clear winner (gap between best and second-best).

    Insight: Function words match multiple targets similarly (low gap),
    content words have a clear best match (high gap).

    Args:
        sim_matrix: (m x n) similarity matrix
        min_gap: Minimum difference between best and second-best similarity

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        row = sim_matrix[i, :]
        sorted_indices = np.argsort(row)[::-1]
        best_j = sorted_indices[0]
        best_sim = row[best_j]
        second_sim = row[sorted_indices[1]] if n > 1 else 0

        gap = best_sim - second_sim
        if gap >= min_gap:
            alignments.append((i, int(best_j)))

    return alignments


def threshold_max_minus_mean(sim_matrix: np.ndarray, min_diff: float = 0.12) -> Alignment:
    """
    Only align if best match stands out from row average.

    Insight: Content words have best match well above their row mean,
    function words have flatter distributions.

    Args:
        sim_matrix: (m x n) similarity matrix
        min_diff: Minimum (max - mean) to align

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        row = sim_matrix[i, :]
        best_j = int(np.argmax(row))
        max_sim = row[best_j]
        mean_sim = np.mean(row)

        if (max_sim - mean_sim) >= min_diff:
            alignments.append((i, best_j))

    return alignments


def threshold_combined(
    sim_matrix: np.ndarray,
    min_max: float = 0.80,
    min_gap: float = 0.03,
    min_diff: float = 0.10
) -> Alignment:
    """
    Combined threshold: must pass multiple criteria.

    A word is aligned only if:
    1. max similarity >= min_max (baseline quality)
    2. gap to second best >= min_gap (clear winner)
    3. max - mean >= min_diff (stands out from row)

    Args:
        sim_matrix: (m x n) similarity matrix
        min_max: Minimum max similarity
        min_gap: Minimum gap to second best
        min_diff: Minimum max-mean difference

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        row = sim_matrix[i, :]
        sorted_indices = np.argsort(row)[::-1]
        best_j = sorted_indices[0]
        best_sim = row[best_j]
        second_sim = row[sorted_indices[1]] if n > 1 else 0
        mean_sim = np.mean(row)

        gap = best_sim - second_sim
        diff = best_sim - mean_sim

        if best_sim >= min_max and gap >= min_gap and diff >= min_diff:
            alignments.append((i, int(best_j)))

    return alignments


def threshold_gap_with_rev(sim_matrix: np.ndarray, min_gap: float = 0.04) -> Alignment:
    """
    Gap-based filtering on forward, then add reverse alignments.

    Combines gap filtering (removes function words) with reverse
    (captures multi-word alignments).

    Args:
        sim_matrix: (m x n) similarity matrix
        min_gap: Minimum gap for forward alignments

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Forward with gap filter
    for i in range(m):
        row = sim_matrix[i, :]
        sorted_indices = np.argsort(row)[::-1]
        best_j = sorted_indices[0]
        best_sim = row[best_j]
        second_sim = row[sorted_indices[1]] if n > 1 else 0

        if (best_sim - second_sim) >= min_gap:
            alignment_set.add((i, int(best_j)))

    # Add reverse alignments
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    return sorted(alignment_set)


def threshold_gap_lenopt(sim_matrix: np.ndarray, min_gap: float = 0.03) -> Alignment:
    """
    Gap-based filtering combined with length-adaptive strategy.

    - src > tgt: pure reverse (gap filter doesn't help here)
    - src <= tgt: gap-filtered forward + reverse

    This is language-agnostic (uses similarity statistics, not language rules).

    Args:
        sim_matrix: (m x n) similarity matrix
        min_gap: Minimum gap for forward alignments

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    if m > n:
        # Compression: pure reverse is best
        alignment_set = set()
        for j in range(n):
            i = int(np.argmax(sim_matrix[:, j]))
            alignment_set.add((i, j))
        return sorted(alignment_set)
    else:
        # Expansion: gap-filtered forward + reverse
        alignment_set = set()

        # Forward with gap filter
        for i in range(m):
            row = sim_matrix[i, :]
            sorted_indices = np.argsort(row)[::-1]
            best_j = sorted_indices[0]
            best_sim = row[best_j]
            second_sim = row[sorted_indices[1]] if n > 1 else 0

            if (best_sim - second_sim) >= min_gap:
                alignment_set.add((i, int(best_j)))

        # Add reverse
        for j in range(n):
            i = int(np.argmax(sim_matrix[:, j]))
            alignment_set.add((i, j))

        return sorted(alignment_set)


def optimal_bidirectional(sim_matrix: np.ndarray) -> Alignment:
    """
    Optimal language-agnostic alignment method.

    Strategy based on empirical findings:
    - src > tgt (compression): Pure reverse
      Each target picks best source. Extra source words (usually function words)
      naturally get no alignment.

    - src <= tgt (expansion/equal): Reverse + forward fallback
      Reverse captures multi-word alignments. Forward fallback ensures
      orphaned content words get aligned.

    This method is language-agnostic - it only uses:
    1. Length comparison (m vs n from similarity matrix shape)
    2. Argmax operations on similarity scores

    Achieves F1=0.948 on Dutch-English test set with 93% coverage.

    Args:
        sim_matrix: (m x n) similarity matrix where m=source, n=target

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Primary: Reverse alignment (each target picks best source)
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    # Fallback: Forward for orphaned sources (only when src <= tgt)
    if m <= n:
        covered_src = {i for i, j in alignment_set}
        for i in range(m):
            if i not in covered_src:
                j = int(np.argmax(sim_matrix[i, :]))
                alignment_set.add((i, j))

    return sorted(alignment_set)


def threshold_adaptive(sim_matrix: np.ndarray) -> Alignment:
    """
    Adaptive thresholding based on matrix statistics.

    Computes thresholds from the similarity matrix itself,
    making it language-agnostic.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    # Compute per-row statistics
    row_maxes = np.max(sim_matrix, axis=1)
    row_means = np.mean(sim_matrix, axis=1)
    row_diffs = row_maxes - row_means

    # Adaptive threshold: use median as cutoff
    diff_threshold = np.median(row_diffs)

    alignments = []
    for i in range(m):
        if row_diffs[i] >= diff_threshold:
            j = int(np.argmax(sim_matrix[i, :]))
            alignments.append((i, j))

    return alignments


def length_adaptive_bidirectional(sim_matrix: np.ndarray, threshold: float = 0.7) -> Alignment:
    """
    Bidirectional alignment with length-aware priority.

    1. Compute intersection (high confidence)
    2. Add from primary direction (based on length) above threshold
    3. Fill remaining from secondary direction

    Args:
        sim_matrix: (m x n) similarity matrix
        threshold: Minimum similarity for primary direction

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Step 1: Start with intersection (high confidence alignments)
    fwd_best = {i: int(np.argmax(sim_matrix[i, :])) for i in range(m)}
    rev_best = {j: int(np.argmax(sim_matrix[:, j])) for j in range(n)}

    for i, j in fwd_best.items():
        if rev_best.get(j) == i:
            alignment_set.add((i, j))

    # Step 2: Primary direction based on length
    covered_src = {i for i, j in alignment_set}

    if m >= n:
        # Compression: forward is primary
        for i in range(m):
            if i not in covered_src:
                j = fwd_best[i]
                if sim_matrix[i, j] >= threshold:
                    alignment_set.add((i, j))
                    covered_src.add(i)
    else:
        # Expansion: reverse is primary (gives multi-word)
        for j in range(n):
            i = rev_best[j]
            if sim_matrix[i, j] >= threshold:
                alignment_set.add((i, j))
                covered_src.add(i)

    # Step 3: Fill any remaining uncovered sources
    for i in range(m):
        if i not in covered_src:
            j = fwd_best[i]
            alignment_set.add((i, j))

    return sorted(alignment_set)


# ============== SIMALIGN-STYLE METHODS ==============


def itermax(sim_matrix: np.ndarray, n_iter: int = 2, alpha: float = 0.9) -> Alignment:
    """
    SimAlign IterMax: iteratively find alignments with discounting.

    After finding initial alignments, discount already-aligned words
    and find additional alignments. This increases recall.

    Args:
        sim_matrix: (m x n) similarity matrix
        n_iter: Number of iterations
        alpha: Discount factor for partially aligned words (0-1)

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()
    aligned_src = set()
    aligned_tgt = set()

    for iteration in range(n_iter):
        # Build discount mask
        mask = np.ones_like(sim_matrix)
        for i in range(m):
            for j in range(n):
                src_aligned = i in aligned_src
                tgt_aligned = j in aligned_tgt
                if src_aligned and tgt_aligned:
                    mask[i, j] = 0.0  # Both aligned: zero out
                elif src_aligned or tgt_aligned:
                    mask[i, j] = alpha  # One aligned: discount

        # Find alignments on masked matrix
        S_masked = sim_matrix * mask

        # Forward argmax
        for i in range(m):
            j = int(np.argmax(S_masked[i, :]))
            if S_masked[i, j] > 0:
                alignment_set.add((i, j))
                aligned_src.add(i)
                aligned_tgt.add(j)

        # Reverse argmax
        for j in range(n):
            i = int(np.argmax(S_masked[:, j]))
            if S_masked[i, j] > 0:
                alignment_set.add((i, j))
                aligned_src.add(i)
                aligned_tgt.add(j)

    return sorted(alignment_set)


def itermax_intersection(sim_matrix: np.ndarray, n_iter: int = 2, alpha: float = 0.9) -> Alignment:
    """
    IterMax variant that only keeps mutual agreements.

    Same as itermax but filters to intersection (both directions agree).

    Args:
        sim_matrix: (m x n) similarity matrix
        n_iter: Number of iterations
        alpha: Discount factor

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()
    aligned_src = set()
    aligned_tgt = set()

    for iteration in range(n_iter):
        mask = np.ones_like(sim_matrix)
        for i in range(m):
            for j in range(n):
                src_aligned = i in aligned_src
                tgt_aligned = j in aligned_tgt
                if src_aligned and tgt_aligned:
                    mask[i, j] = 0.0
                elif src_aligned or tgt_aligned:
                    mask[i, j] = alpha

        S_masked = sim_matrix * mask

        # Find mutual best matches
        for i in range(m):
            j_best = int(np.argmax(S_masked[i, :]))
            i_best = int(np.argmax(S_masked[:, j_best]))
            if i == i_best and S_masked[i, j_best] > 0:
                alignment_set.add((i, j_best))
                aligned_src.add(i)
                aligned_tgt.add(j_best)

    return sorted(alignment_set)


def softmax_extraction(sim_matrix: np.ndarray, threshold: float = 0.1) -> Alignment:
    """
    Softmax-based extraction (awesome-align style).

    Convert similarities to probabilities via row-wise softmax,
    then threshold to get alignments.

    Args:
        sim_matrix: (m x n) similarity matrix
        threshold: Minimum probability to create alignment

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    from scipy.special import softmax as scipy_softmax

    m, n = sim_matrix.shape

    # Row-wise softmax (each source word's distribution over targets)
    probs = scipy_softmax(sim_matrix, axis=1)

    alignments = []
    for i in range(m):
        for j in range(n):
            if probs[i, j] >= threshold:
                alignments.append((i, j))

    return alignments


def softmax_bidirectional(sim_matrix: np.ndarray, threshold: float = 0.15) -> Alignment:
    """
    Bidirectional softmax: union of row-wise and column-wise softmax alignments.

    Args:
        sim_matrix: (m x n) similarity matrix
        threshold: Minimum probability to create alignment

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    from scipy.special import softmax as scipy_softmax

    m, n = sim_matrix.shape
    alignment_set = set()

    # Row-wise (forward)
    row_probs = scipy_softmax(sim_matrix, axis=1)
    for i in range(m):
        for j in range(n):
            if row_probs[i, j] >= threshold:
                alignment_set.add((i, j))

    # Column-wise (reverse)
    col_probs = scipy_softmax(sim_matrix, axis=0)
    for i in range(m):
        for j in range(n):
            if col_probs[i, j] >= threshold:
                alignment_set.add((i, j))

    return sorted(alignment_set)


def softmax_argmax(sim_matrix: np.ndarray) -> Alignment:
    """
    Softmax + argmax: each source picks highest probability target.

    No threshold needed - just argmax on softmax probabilities.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    from scipy.special import softmax as scipy_softmax

    m, n = sim_matrix.shape
    probs = scipy_softmax(sim_matrix, axis=1)

    alignments = []
    for i in range(m):
        j = int(np.argmax(probs[i, :]))
        alignments.append((i, j))

    return alignments


def argmax_intersection(sim_matrix: np.ndarray) -> Alignment:
    """
    Pure intersection: only align if both directions agree.

    No thresholds - just mutual argmax (SimAlign ArgMax method).

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignments = []

    for i in range(m):
        j_best = int(np.argmax(sim_matrix[i, :]))
        i_best = int(np.argmax(sim_matrix[:, j_best]))
        if i == i_best:
            alignments.append((i, j_best))

    return alignments


def argmax_union(sim_matrix: np.ndarray) -> Alignment:
    """
    Pure union: all alignments from both directions.

    No thresholds - union of forward and reverse argmax.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Forward
    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        alignment_set.add((i, j))

    # Reverse
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    return sorted(alignment_set)


# ============== GROW-DIAG METHODS (Statistical MT Style) ==============


def grow_diag(sim_matrix: np.ndarray) -> Alignment:
    """
    Grow-diag: start from intersection, grow to diagonal neighbors.

    Traditional symmetrization from GIZA++/fast_align.
    1. Start with intersection (mutual argmax)
    2. Iteratively add alignments from union if they neighbor existing alignments

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    # Get forward and reverse argmax alignments
    fwd = {(i, int(np.argmax(sim_matrix[i, :]))) for i in range(m)}
    rev = {(int(np.argmax(sim_matrix[:, j])), j) for j in range(n)}

    # Start with intersection
    alignments = fwd & rev
    union = fwd | rev

    aligned_src = {i for i, j in alignments}
    aligned_tgt = {j for i, j in alignments}

    # Grow to neighbors (including diagonals)
    neighbors = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

    changed = True
    while changed:
        changed = False
        for i, j in list(union - alignments):
            # Check if any neighbor is already aligned
            for di, dj in neighbors:
                ni, nj = i + di, j + dj
                if (ni, nj) in alignments:
                    # Add if at least one of src/tgt is unaligned
                    if i not in aligned_src or j not in aligned_tgt:
                        alignments.add((i, j))
                        aligned_src.add(i)
                        aligned_tgt.add(j)
                        changed = True
                        break

    return sorted(alignments)


def grow_diag_final(sim_matrix: np.ndarray) -> Alignment:
    """
    Grow-diag-final: grow-diag + add remaining unaligned pairs from union.

    1. Run grow-diag
    2. Add any remaining (src, tgt) from union where src OR tgt is unaligned

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    # Get forward and reverse
    fwd = {(i, int(np.argmax(sim_matrix[i, :]))) for i in range(m)}
    rev = {(int(np.argmax(sim_matrix[:, j])), j) for j in range(n)}

    # Start with intersection
    alignments = fwd & rev
    union = fwd | rev

    aligned_src = {i for i, j in alignments}
    aligned_tgt = {j for i, j in alignments}

    # Grow phase
    neighbors = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

    changed = True
    while changed:
        changed = False
        for i, j in list(union - alignments):
            for di, dj in neighbors:
                ni, nj = i + di, j + dj
                if (ni, nj) in alignments:
                    if i not in aligned_src or j not in aligned_tgt:
                        alignments.add((i, j))
                        aligned_src.add(i)
                        aligned_tgt.add(j)
                        changed = True
                        break

    # Final phase: add remaining from union if either side unaligned
    for i, j in union:
        if i not in aligned_src or j not in aligned_tgt:
            alignments.add((i, j))
            aligned_src.add(i)
            aligned_tgt.add(j)

    return sorted(alignments)


def grow_diag_final_and(sim_matrix: np.ndarray) -> Alignment:
    """
    Grow-diag-final-and: most conservative, only add if BOTH sides unaligned.

    Standard symmetrization for SMT systems.
    1. Run grow-diag
    2. Add remaining only if BOTH src AND tgt are unaligned

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    fwd = {(i, int(np.argmax(sim_matrix[i, :]))) for i in range(m)}
    rev = {(int(np.argmax(sim_matrix[:, j])), j) for j in range(n)}

    alignments = fwd & rev
    union = fwd | rev

    aligned_src = {i for i, j in alignments}
    aligned_tgt = {j for i, j in alignments}

    # Grow phase
    neighbors = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

    changed = True
    while changed:
        changed = False
        for i, j in list(union - alignments):
            for di, dj in neighbors:
                ni, nj = i + di, j + dj
                if (ni, nj) in alignments:
                    if i not in aligned_src or j not in aligned_tgt:
                        alignments.add((i, j))
                        aligned_src.add(i)
                        aligned_tgt.add(j)
                        changed = True
                        break

    # Final-and: only add if BOTH are unaligned
    for i, j in union:
        if i not in aligned_src and j not in aligned_tgt:
            alignments.add((i, j))
            aligned_src.add(i)
            aligned_tgt.add(j)

    return sorted(alignments)


def grow_diag_rev_primary(sim_matrix: np.ndarray) -> Alignment:
    """
    Grow-diag variant using reverse as primary direction.

    Instead of intersection, start with reverse alignments,
    then grow using forward alignments as candidates.

    Args:
        sim_matrix: (m x n) similarity matrix

    Returns:
        List of (src_idx, tgt_idx) alignment pairs
    """
    m, n = sim_matrix.shape

    fwd = {(i, int(np.argmax(sim_matrix[i, :]))) for i in range(m)}
    rev = {(int(np.argmax(sim_matrix[:, j])), j) for j in range(n)}

    # Start with reverse (our best single direction)
    alignments = rev.copy()
    candidates = fwd - rev  # Forward alignments not in reverse

    aligned_src = {i for i, j in alignments}
    aligned_tgt = {j for i, j in alignments}

    # Grow phase: add forward alignments that neighbor reverse alignments
    neighbors = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

    changed = True
    while changed:
        changed = False
        for i, j in list(candidates):
            for di, dj in neighbors:
                ni, nj = i + di, j + dj
                if (ni, nj) in alignments:
                    if i not in aligned_src or j not in aligned_tgt:
                        alignments.add((i, j))
                        aligned_src.add(i)
                        aligned_tgt.add(j)
                        candidates.discard((i, j))
                        changed = True
                        break

    return sorted(alignments)


# Registry of all methods for easy iteration
METHODS = {
    # Original methods
    "forward_full": forward_full_coverage,
    "forward_cascade": forward_threshold_cascade,
    "forward_top_k": forward_top_k,
    "fwd_rev_union": forward_reverse_union,
    "current_fwd": current_fr_method,
    "current_rev": current_rev_method,
    "intersection": intersection_method,
    # Length-adaptive methods
    "len_switch": length_adaptive_switch,
    "len_optimal": length_adaptive_optimal,
    "len_primary_fallback": length_adaptive_primary_fallback,
    "len_ratio_threshold": length_ratio_threshold,
    "len_aware_union": length_aware_union,
    "len_weighted": length_adaptive_weighted,
    "len_bidirectional": length_adaptive_bidirectional,
    # Reverse with smart fallback methods
    "rev_smart_fb": rev_with_smart_fallback,
    "rev_cascade_fb": rev_with_fallback_cascade,
    "rev_full_fb": rev_full_fallback,
    # Threshold-based filtering methods
    "thresh_max": threshold_max_sim,
    "thresh_gap": threshold_gap,
    "thresh_diff": threshold_max_minus_mean,
    "thresh_combined": threshold_combined,
    "thresh_gap_rev": threshold_gap_with_rev,
    "thresh_gap_lenopt": threshold_gap_lenopt,
    "thresh_adaptive": threshold_adaptive,
    # Final recommended method
    "optimal": optimal_bidirectional,
    # SimAlign-style methods
    "itermax": itermax,
    "itermax_inter": itermax_intersection,
    # Softmax-based methods
    "softmax": softmax_extraction,
    "softmax_bidir": softmax_bidirectional,
    "softmax_argmax": softmax_argmax,
    # Pure argmax methods
    "argmax_inter": argmax_intersection,
    "argmax_union": argmax_union,
    # Grow-diag methods (statistical MT style)
    "grow_diag": grow_diag,
    "grow_diag_final": grow_diag_final,
    "grow_diag_final_and": grow_diag_final_and,
    "grow_diag_rev": grow_diag_rev_primary,
}


def run_method(name: str, sim_matrix: np.ndarray) -> Alignment:
    """Run a method by name."""
    if name not in METHODS:
        raise ValueError(f"Unknown method: {name}")
    return METHODS[name](sim_matrix)


def get_method_descriptions() -> dict:
    """Get descriptions of all methods."""
    return {
        # Original methods
        "forward_full": "Every source picks best target (no threshold)",
        "forward_cascade": "Progressive threshold lowering (0.85 -> 0.0)",
        "forward_top_k": "Source aligns to top-k similar targets (within delta)",
        "fwd_rev_union": "Union of forward (threshold) + reverse",
        "current_fwd": "Current SimAlign forward (threshold=0.85)",
        "current_rev": "Current SimAlign reverse (no threshold)",
        "intersection": "Intersection of fwd and rev (high precision)",
        # Length-adaptive methods
        "len_switch": "Switch fwd/rev based on src vs tgt length",
        "len_optimal": "src>tgt: pure rev | src<=tgt: rev+fallback (empirical best)",
        "len_primary_fallback": "Length-appropriate primary + fallback for coverage",
        "len_ratio_threshold": "Adjust fwd threshold based on length ratio",
        "len_aware_union": "Fwd (coverage) + rev (multi-word), always",
        "len_weighted": "Weight fwd/rev scores by length ratio",
        "len_bidirectional": "Intersection + length-primary + fill gaps",
        # Reverse with smart fallback methods
        "rev_smart_fb": "Reverse + fwd fallback only if sim >= 0.7",
        "rev_cascade_fb": "Reverse + cascading threshold fallback (0.85->0.65)",
        "rev_full_fb": "Reverse + full fwd fallback (100% coverage)",
        # Threshold-based filtering methods
        "thresh_max": "Only align if max_sim >= 0.85",
        "thresh_gap": "Only align if gap(best-2nd) >= 0.05",
        "thresh_diff": "Only align if (max-mean) >= 0.12",
        "thresh_combined": "Must pass: max>=0.80, gap>=0.03, diff>=0.10",
        "thresh_gap_rev": "Gap-filtered forward + reverse",
        "thresh_gap_lenopt": "Length-adaptive + gap filter (language-agnostic)",
        "thresh_adaptive": "Adaptive threshold from matrix median",
        # Final recommended method
        "optimal": "RECOMMENDED: reverse + conditional fallback (F1=0.948)",
        # SimAlign-style methods
        "itermax": "SimAlign IterMax: iterative with discount (n=2, α=0.9)",
        "itermax_inter": "IterMax but only keep mutual agreements",
        # Softmax-based methods
        "softmax": "Softmax + threshold (awesome-align style)",
        "softmax_bidir": "Bidirectional softmax (row + col)",
        "softmax_argmax": "Softmax then argmax (no threshold)",
        # Pure argmax methods
        "argmax_inter": "Pure intersection (mutual argmax, no threshold)",
        "argmax_union": "Pure union (fwd + rev argmax, no threshold)",
        # Grow-diag methods
        "grow_diag": "Grow-diag: intersection + grow to neighbors",
        "grow_diag_final": "Grow-diag-final: + add if either unaligned",
        "grow_diag_final_and": "Grow-diag-final-and: + add if both unaligned",
        "grow_diag_rev": "Grow-diag starting from reverse (not intersection)",
    }
