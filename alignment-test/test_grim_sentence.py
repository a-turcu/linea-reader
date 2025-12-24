"""
Test alignment with Fred Grim sentence
"""

from simalign import SentenceAligner

def test_grim_sentence():
    # Initialize the aligner
    print("Initializing SentenceAligner with mBERT model...")
    myaligner = SentenceAligner(model="bert", token_type="bpe", matching_methods="mai")

    # Source text (Dutch) - tokenized to words
    src_sentence = ["Onder", "interim-trainer", "Fred", "Grim", "werden", "de", "laatste",
                    "drie", "wedstrijden", "gewonnen", "en", "ziet", "het", "spel", "er",
                    "weer", "iets", "beter", "uit", "."]

    # Translation 1: Natural/thought-for-thought translation
    trg_sentence1 = ["Under", "interim", "coach", "Fred", "Grim", ",", "the", "last", "three",
                     "matches", "were", "won", "and", "the", "game", "looks", "a", "bit",
                     "better", "again", "."]

    # Translation 2: Word-for-word/literal translation
    trg_sentence2 = ["Under", "interim-trainer", "Fred", "Grim", "were", "the", "last",
                     "three", "matches", "won", "and", "sees", "the", "game", "there",
                     "again", "something", "better", "out", "."]

    print("\n" + "="*80)
    print("SOURCE TEXT (Dutch):")
    print(" ".join(src_sentence))
    print(f"({len(src_sentence)} tokens)")
    print("="*80)

    # Test with Translation 1 (natural)
    print("\n" + "-"*80)
    print("TRANSLATION 1 (Thought-for-thought):")
    print(" ".join(trg_sentence1))
    print(f"({len(trg_sentence1)} tokens)")
    print("-"*80)

    print("\nAligning source with Translation 1...")
    alignments1 = myaligner.get_word_aligns(src_sentence, trg_sentence1)

    print("\nAlignment results for Translation 1:")
    for matching_method in alignments1:
        print(f"\n{matching_method}:", alignments1[matching_method])

        # Print human-readable alignment
        print(f"\n  Human-readable {matching_method} alignment:")
        for src_idx, trg_idx in alignments1[matching_method]:
            if src_idx < len(src_sentence) and trg_idx < len(trg_sentence1):
                print(f"    [{src_idx:2d}] {src_sentence[src_idx]:20s} -> [{trg_idx:2d}] {trg_sentence1[trg_idx]}")

    # Test with Translation 2 (literal)
    print("\n" + "-"*80)
    print("TRANSLATION 2 (Word-for-word):")
    print(" ".join(trg_sentence2))
    print(f"({len(trg_sentence2)} tokens)")
    print("-"*80)

    print("\nAligning source with Translation 2...")
    alignments2 = myaligner.get_word_aligns(src_sentence, trg_sentence2)

    print("\nAlignment results for Translation 2:")
    for matching_method in alignments2:
        print(f"\n{matching_method}:", alignments2[matching_method])

        # Print human-readable alignment
        print(f"\n  Human-readable {matching_method} alignment:")
        for src_idx, trg_idx in alignments2[matching_method]:
            if src_idx < len(src_sentence) and trg_idx < len(trg_sentence2):
                print(f"    [{src_idx:2d}] {src_sentence[src_idx]:20s} -> [{trg_idx:2d}] {trg_sentence2[trg_idx]}")

    # Compare alignment quality
    print("\n" + "="*80)
    print("COMPARISON:")
    print(f"\nSource has {len(src_sentence)} tokens")
    print(f"Translation 1 has {len(trg_sentence1)} tokens")
    print(f"Translation 2 has {len(trg_sentence2)} tokens")

    for method in alignments1.keys():
        print(f"\nMethod: {method}")
        print(f"  Translation 1: {len(alignments1[method])} alignments")
        print(f"  Translation 2: {len(alignments2[method])} alignments")

    # Check alignment density
    print(f"\nAlignment coverage:")
    for method in alignments1.keys():
        coverage1 = len(alignments1[method]) / len(src_sentence) * 100
        coverage2 = len(alignments2[method]) / len(src_sentence) * 100
        print(f"  {method}:")
        print(f"    Translation 1: {coverage1:.1f}% of source tokens aligned")
        print(f"    Translation 2: {coverage2:.1f}% of source tokens aligned")

    print("="*80)

    # Analyze alignment patterns for Translation 2 (should be mostly sequential)
    print("\n" + "="*80)
    print("ALIGNMENT PATTERN ANALYSIS:")
    print("="*80)

    for method in alignments2.keys():
        print(f"\n{method} method (Translation 2 - Literal):")
        sequential = sum(1 for src, trg in alignments2[method] if src == trg)
        total = len(alignments2[method])
        if total > 0:
            sequential_pct = sequential / total * 100
            print(f"  Sequential alignments (src_idx == trg_idx): {sequential}/{total} ({sequential_pct:.1f}%)")

            # Show non-sequential alignments
            non_sequential = [(src, trg) for src, trg in alignments2[method] if src != trg]
            if non_sequential:
                print(f"  Non-sequential alignments:")
                for src_idx, trg_idx in non_sequential:
                    diff = trg_idx - src_idx
                    print(f"    [{src_idx:2d}] {src_sentence[src_idx]:20s} -> [{trg_idx:2d}] {trg_sentence2[trg_idx]:20s} (offset: {diff:+d})")
            else:
                print(f"  ✓ All alignments are sequential!")

if __name__ == "__main__":
    test_grim_sentence()
