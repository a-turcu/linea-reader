"""
Hybrid alignment using rev + threshold-filtered fwd fallback.

Strategy:
- Primary: rev (reverse) - each target picks best source, high quality
- Fallback: fwd (forward) with similarity threshold - only adds alignments above threshold

The fwd_threshold parameter filters out low-confidence forced alignments.
"""

from simalign import SentenceAligner


def hybrid_align_with_scores(aligner, src_sentence, trg_sentence):
    """
    Hybrid alignment: rev as base, threshold-filtered fwd as fallback.

    Uses get_word_aligns_with_scores to also return similarity information.

    Returns:
        result: list of tuples (src_idx, trg_idx, method, score)
        unaligned: set of source indices that couldn't be aligned
        sim_matrix: word-level similarity matrix for inspection
    """
    alignments, sim_matrix = aligner.get_word_aligns_with_scores(src_sentence, trg_sentence)

    # Start with rev alignments (better quality)
    rev_aligns = alignments.get('rev', [])
    fwd_aligns = alignments.get('fwd', [])

    # Track which source words are aligned by rev
    aligned_sources = {src_idx for src_idx, _ in rev_aligns}

    # Build result with method tracking and scores
    result = []
    for src, trg in rev_aligns:
        score = sim_matrix[src, trg]
        result.append((src, trg, 'rev', score))

    # Add fwd fallback for unaligned source words (already filtered by threshold)
    for src_idx, trg_idx in fwd_aligns:
        if src_idx not in aligned_sources:
            score = sim_matrix[src_idx, trg_idx]
            result.append((src_idx, trg_idx, 'fwd', score))
            aligned_sources.add(src_idx)

    # Sort by source index for readability
    result.sort(key=lambda x: x[0])

    # Track still-unaligned source words
    all_source_indices = set(range(len(src_sentence)))
    unaligned = all_source_indices - aligned_sources

    return result, unaligned, sim_matrix


def print_hybrid_result(src_sentence, trg_sentence, hybrid_result, unaligned, threshold):
    """Print the hybrid alignment result with scores."""
    print("\n" + "="*80)
    print(f"HYBRID ALIGNMENT: rev + fwd (threshold={threshold})")
    print("="*80)

    rev_count = sum(1 for _, _, m, _ in hybrid_result if m == 'rev')
    fwd_count = sum(1 for _, _, m, _ in hybrid_result if m == 'fwd')

    print(f"\nTotal alignments: {len(hybrid_result)}")
    print(f"  - From rev:        {rev_count}")
    print(f"  - From fwd:        {fwd_count}")
    print(f"  - Still unaligned: {len(unaligned)}")

    coverage = (len(src_sentence) - len(unaligned)) / len(src_sentence) * 100
    print(f"\nSource word coverage: {coverage:.0f}%")

    print("\n" + "-"*80)
    print(f"{'Idx':<4} {'Source':<15} {'Targets (method, score)':<50}")
    print("-"*80)

    # Create a lookup that supports multiple alignments per source
    alignment_lookup = {}
    for src, trg, method, score in hybrid_result:
        if src not in alignment_lookup:
            alignment_lookup[src] = []
        alignment_lookup[src].append((trg, method, score))

    for i, src_word in enumerate(src_sentence):
        if i in alignment_lookup:
            targets = alignment_lookup[i]
            # Sort by target index for readability
            targets.sort(key=lambda x: x[0])
            target_strs = []
            for trg_idx, method, score in targets:
                marker = "*" if method == 'rev' else "+"
                target_strs.append(f"{marker}{trg_sentence[trg_idx]}({score:.2f})")
            print(f"[{i:2d}] {src_word:<15} {', '.join(target_strs)}")
        else:
            print(f"[{i:2d}] {src_word:<15} UNALIGNED")

    if unaligned:
        print(f"\n[!] {len(unaligned)} words below threshold - left unaligned")


def print_similarity_matrix(src_sentence, trg_sentence, sim_matrix, top_n=3):
    """Print similarity matrix with top matches for each source word."""
    print("\n" + "="*80)
    print("SIMILARITY ANALYSIS (top 3 matches per source word)")
    print("="*80)

    for i, src_word in enumerate(src_sentence):
        # Get top N target matches
        scores = [(j, sim_matrix[i, j]) for j in range(len(trg_sentence))]
        scores.sort(key=lambda x: -x[1])
        top_matches = scores[:top_n]

        matches_str = ", ".join([f"{trg_sentence[j]}({s:.2f})" for j, s in top_matches])
        print(f"[{i:2d}] {src_word:<15} -> {matches_str}")


def test_with_threshold(src_sentence, trg_sentence, name, thresholds=[0.0, 0.8, 0.85, 0.9]):
    """Test hybrid alignment with different threshold values."""
    print("\n" + "#"*80)
    print(f"# {name}")
    print("#"*80)

    print(f"\nSOURCE: {' '.join(src_sentence)}")
    print(f"TARGET: {' '.join(trg_sentence)}")
    print(f"\nSource: {len(src_sentence)} words, Target: {len(trg_sentence)} words")

    # Compare different thresholds
    print("\n" + "="*80)
    print("THRESHOLD COMPARISON")
    print("="*80)
    print(f"\n{'Threshold':<12} {'Rev':<6} {'Fwd':<6} {'Unaligned':<12} {'Coverage'}")
    print("-"*60)

    for threshold in thresholds:
        aligner = SentenceAligner(
            model="setu4993/LaBSE",
            token_type="bpe",
            matching_methods="fr",
            fwd_threshold=threshold
        )

        result, unaligned, _ = hybrid_align_with_scores(aligner, src_sentence, trg_sentence)

        rev_count = sum(1 for _, _, m, _ in result if m == 'rev')
        fwd_count = sum(1 for _, _, m, _ in result if m == 'fwd')
        coverage = (len(src_sentence) - len(unaligned)) / len(src_sentence) * 100

        print(f"{threshold:<12.2f} {rev_count:<6} {fwd_count:<6} {len(unaligned):<12} {coverage:.0f}%")

    # Show detailed results for a specific threshold (0.85 is a good balance)
    chosen_threshold = 0.85
    aligner = SentenceAligner(
        model="sentence-transformers/LaBSE",
        token_type="bpe",
        matching_methods="fr",
        fwd_threshold=chosen_threshold
    )

    result, unaligned, sim_matrix = hybrid_align_with_scores(aligner, src_sentence, trg_sentence)
    print_hybrid_result(src_sentence, trg_sentence, result, unaligned, chosen_threshold)

    # Show similarity analysis for unaligned words
    if unaligned:
        print("\n" + "-"*80)
        print("ANALYSIS: Why these words were left unaligned")
        print("-"*80)
        for idx in sorted(unaligned):
            scores = [(j, sim_matrix[idx, j]) for j in range(len(trg_sentence))]
            scores.sort(key=lambda x: -x[1])
            best_j, best_score = scores[0]
            print(f"  [{idx:2d}] {src_sentence[idx]:<15} best match: {trg_sentence[best_j]} ({best_score:.3f}) < {chosen_threshold}")


def test_long_sentence():
    """Test with the long Dutch sentence about Ajax."""
    src = ["Lang", "leek", "Ajax", "als", "een", "gewond", "dier", "richting",
           "de", "Klassieker", "te", "strompelen", "waar", "een", "hongerig",
           "Feyenoord", "op", "ze", "stond", "te", "wachten"]

    trg = ["For", "a", "long", "time", "Ajax", "seemed", "to", "be", "stumbling",
           "like", "a", "wounded", "animal", "towards", "the", "Classic", "where", "a",
           "hungry", "Feyenoord", "was", "waiting", "for", "them"]

    test_with_threshold(src, trg, "Long sentence (21 src -> 24 trg)")


def test_short_sentence():
    """Test with the compressed sentence (more words lost in translation)."""
    src = ["Na", "een", "uiterst", "voorzichtige", "en", "nerveuze", "eerste",
           "helft", "besloot", "de", "trainer", "uiteindelijk", "om",
           "tactisch", "in", "te", "grijpen"]

    trg = ["After", "a", "nervous", "first", "half", "the", "coach",
           "finally", "changed", "tactics"]

    test_with_threshold(src, trg, "Compressed sentence (17 src -> 10 trg)")


def test_edge_case(aligner, name, src_sentence, trg_sentence, description=""):
    """Test a single edge case with concise output."""
    print("\n" + "-"*80)
    print(f"EDGE CASE: {name}")
    if description:
        print(f"Challenge: {description}")
    print("-"*80)

    print(f"NL: {' '.join(src_sentence)}")
    print(f"EN: {' '.join(trg_sentence)}")

    result, unaligned, sim_matrix = hybrid_align_with_scores(aligner, src_sentence, trg_sentence)

    rev_count = sum(1 for _, _, m, _ in result if m == 'rev')
    fwd_count = sum(1 for _, _, m, _ in result if m == 'fwd')

    print(f"\nCoverage: {len(src_sentence) - len(unaligned)}/{len(src_sentence)} "
          f"({rev_count} rev, {fwd_count} fwd, {len(unaligned)} unaligned)")

    # Build lookup
    alignment_lookup = {}
    for src, trg, method, score in result:
        if src not in alignment_lookup:
            alignment_lookup[src] = []
        alignment_lookup[src].append((trg, method, score))

    print()
    for i, src_word in enumerate(src_sentence):
        if i in alignment_lookup:
            targets = alignment_lookup[i]
            target_strs = []
            for trg_idx, method, score in targets:
                indicator = "*" if method == 'rev' else "+"
                target_strs.append(f"{indicator}{trg_sentence[trg_idx]}({score:.2f})")
            print(f"  {src_word:<18} -> {', '.join(target_strs)}")
        else:
            # Show best match that was rejected
            scores = [(j, sim_matrix[i, j]) for j in range(len(trg_sentence))]
            scores.sort(key=lambda x: -x[1])
            best_j, best_score = scores[0]
            print(f"  {src_word:<18} -> [UNALIGNED] (best: {trg_sentence[best_j]} @ {best_score:.2f})")


def test_edge_cases():
    """Test various Dutch-English alignment edge cases."""
    print("\n" + "#"*80)
    print("# EDGE CASES: Dutch to English (threshold=0.85)")
    print("#"*80)

    # Use a shared aligner for efficiency
    aligner = SentenceAligner(
        model="setu4993/LaBSE",
        token_type="bpe",
        matching_methods="fr",
        fwd_threshold=0.85
    )

    # Edge Case 1: Separable verbs
    test_edge_case(
        aligner,
        "Separable Verb",
        ["Ik", "bel", "je", "morgen", "op"],
        ["I", "will", "call", "you", "tomorrow"],
        "Dutch separable verb 'opbellen' split into 'bel...op'"
    )

    # Edge Case 2: Modal + infinitive
    test_edge_case(
        aligner,
        "Modal + Double Infinitive",
        ["Ik", "wil", "gaan", "zwemmen"],
        ["I", "want", "to", "go", "swimming"],
        "Dutch stacks infinitives without 'to'"
    )

    # Edge Case 3: Perfect tense with past participle
    test_edge_case(
        aligner,
        "Perfect Tense",
        ["Ik", "heb", "het", "boek", "gelezen"],
        ["I", "have", "read", "the", "book"],
        "Word order differs: Dutch puts participle at end"
    )

    # Edge Case 4: Inverted word order
    test_edge_case(
        aligner,
        "Inverted Word Order",
        ["Gisteren", "heb", "ik", "een", "boek", "gelezen"],
        ["Yesterday", "I", "read", "a", "book"],
        "Dutch inverts subject-verb after adverb; English drops 'have'"
    )

    # Edge Case 5: Missing article in Dutch
    test_edge_case(
        aligner,
        "Missing Article",
        ["Ik", "ben", "arts"],
        ["I", "am", "a", "doctor"],
        "Dutch omits article before professions"
    )

    # Edge Case 6: Reflexive verb
    test_edge_case(
        aligner,
        "Reflexive Verb",
        ["Ik", "was", "me", "elke", "ochtend"],
        ["I", "wash", "myself", "every", "morning"],
        "Reflexive pronoun 'me' -> 'myself'"
    )

    # Edge Case 7: Compound word
    test_edge_case(
        aligner,
        "Compound Word",
        ["Het", "ziekenhuis", "is", "groot"],
        ["The", "hospital", "is", "big"],
        "'ziekenhuis' (sick-house) = single English word"
    )

    # Edge Case 8: Te + infinitive
    test_edge_case(
        aligner,
        "Te + Infinitive",
        ["Het", "is", "leuk", "om", "te", "leren"],
        ["It", "is", "fun", "to", "learn"],
        "'om te' construction maps to 'to'"
    )


if __name__ == "__main__":
    test_long_sentence()
    test_short_sentence()
    test_edge_cases()
