"""
Test the fwd_threshold feature for filtering low-confidence forward alignments.
"""

from simalign import SentenceAligner


def test_threshold(src_sentence, trg_sentence, name=""):
    """Test alignment with different threshold values."""
    print(f"\n{'='*80}")
    print(f"TEST: {name}")
    print('='*80)
    print(f"NL: {' '.join(src_sentence)}")
    print(f"EN: {' '.join(trg_sentence)}")

    # Test different threshold values
    # LaBSE produces high scores for Dutch-English, so we need higher thresholds
    thresholds = [0.0, 0.7, 0.75, 0.8, 0.85, 0.9]

    print(f"\n{'Threshold':<12} {'Fwd Alignments':<16} {'Rev Alignments':<16} {'Fwd Coverage'}")
    print('-'*70)

    for threshold in thresholds:
        aligner = SentenceAligner(
            model="setu4993/LaBSE",
            token_type="bpe",
            matching_methods="fr",
            fwd_threshold=threshold
        )

        alignments = aligner.get_word_aligns(src_sentence, trg_sentence)

        fwd_sources = {s for s, t in alignments.get('fwd', [])}
        rev_sources = {s for s, t in alignments.get('rev', [])}

        fwd_coverage = len(fwd_sources) / len(src_sentence) * 100

        print(f"{threshold:<12.1f} {len(alignments.get('fwd', [])):<16} "
              f"{len(alignments.get('rev', [])):<16} "
              f"{len(fwd_sources)}/{len(src_sentence)} ({fwd_coverage:.0f}%)")


def test_with_scores(src_sentence, trg_sentence, name=""):
    """Test get_word_aligns_with_scores to inspect similarity values."""
    print(f"\n{'='*80}")
    print(f"SIMILARITY SCORES: {name}")
    print('='*80)
    print(f"NL: {' '.join(src_sentence)}")
    print(f"EN: {' '.join(trg_sentence)}")

    aligner = SentenceAligner(
        model="setu4993/LaBSE",
        token_type="bpe",
        matching_methods="fr",
        fwd_threshold=0.0  # No threshold, to see all scores
    )

    alignments, sim_matrix = aligner.get_word_aligns_with_scores(src_sentence, trg_sentence)

    print(f"\nSimilarity Matrix (source x target):")
    print(f"{'':15s}", end="")
    for j, trg_word in enumerate(trg_sentence):
        print(f"{trg_word[:6]:>7s}", end="")
    print()
    print("-" * (15 + 7 * len(trg_sentence)))

    for i, src_word in enumerate(src_sentence):
        print(f"{src_word[:14]:<15s}", end="")
        for j in range(len(trg_sentence)):
            score = sim_matrix[i, j]
            print(f"{score:>7.3f}", end="")
        print()

    # Show fwd alignments with their scores
    print(f"\nForward alignments with scores:")
    fwd_lookup = {s: t for s, t in alignments.get('fwd', [])}
    for i, src_word in enumerate(src_sentence):
        if i in fwd_lookup:
            j = fwd_lookup[i]
            score = sim_matrix[i, j]
            marker = "*" if score >= 0.5 else "?"
            print(f"  [{i:2d}] {src_word:<15s} -> [{j:2d}] {trg_sentence[j]:<15s} ({score:.3f}) {marker}")
        else:
            print(f"  [{i:2d}] {src_word:<15s} -> [--] UNALIGNED")


def main():
    print("#"*80)
    print("# FORWARD THRESHOLD TESTING")
    print("#"*80)

    # Test 1: Compressed sentence (many low-quality fwd alignments expected)
    # src1 = ["Na", "een", "uiterst", "voorzichtige", "en", "nerveuze", "eerste",
    #         "helft", "besloot", "de", "trainer", "uiteindelijk", "om",
    #         "tactisch", "in", "te", "grijpen"]
    # trg1 = ["After", "a", "nervous", "first", "half", "the", "coach",
    #         "finally", "changed", "tactics"]

    # test_threshold(src1, trg1, "Compressed (17 src -> 10 trg)")
    # test_with_scores(src1, trg1, "Compressed (17 src -> 10 trg)")

    # Test 2: Long sentence (good alignments expected)
    src2 = ["Lang", "leek", "Ajax", "als", "een", "gewond", "dier", "richting",
            "de", "Klassieker", "te", "strompelen", "waar", "een", "hongerig",
            "Feyenoord", "op", "ze", "stond", "te", "wachten"]
    trg2 = ["For", "a", "long", "time", "Ajax", "seemed", "to", "be", "stumbling",
            "like", "a", "wounded", "animal", "towards", "the", "Classic", "where", "a",
            "hungry", "Feyenoord", "was", "waiting", "for", "them"]

    test_threshold(src2, trg2, "Long sentence (21 src -> 24 trg)")
    test_with_scores(src2, trg2, "Long sentence (21 src -> 24 trg)")

if __name__ == "__main__":
    main()
