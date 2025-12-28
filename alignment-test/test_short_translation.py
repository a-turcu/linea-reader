"""
Test alignment with Fred Grim sentence
"""

from simalign import SentenceAligner

def test_grim_sentence():
    # Initialize the aligner
    print("Initializing SentenceAligner...")
    myaligner = SentenceAligner(model="setu4993/LaBSE", token_type="bpe", matching_methods="inter")

    src_sentence = ["Na", "een", "uiterst", "voorzichtige", "en", "nerveuze", "eerste",
                 "helft", "besloot", "de", "trainer", "uiteindelijk", "om",
                 "tactisch", "in", "te", "grijpen"]

    # Translation 2: More compact translation - tokenized to words
    trg_sentence1 = ["After", "a", "nervous", "first", "half", "the", "coach",
                    "finally", "changed", "tactics"]

    print("\n" + "="*80)
    print("SOURCE TEXT (Dutch):")
    print(" ".join(src_sentence))
    print(f"({len(src_sentence)} tokens)")
    print("="*80)

    # Test with Translation 1 (natural)
    print("\n" + "-"*80)
    print("TRANSLATION 1 (Natural/Fluent):")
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
            src_word = src_sentence[src_idx] if src_idx < len(src_sentence) else f"OUT_OF_BOUNDS({src_idx})"
            trg_word = trg_sentence1[trg_idx] if trg_idx < len(trg_sentence1) else f"OUT_OF_BOUNDS({trg_idx})"
            print(f"    [{src_idx:2d}] {src_word:15s} -> [{trg_idx:2d}] {trg_word}")

if __name__ == "__main__":
    test_grim_sentence()
