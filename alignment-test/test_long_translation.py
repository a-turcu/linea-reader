"""
Test script for word alignment using simalign with pre-tokenized sentences
Replicates the official simalign example format
"""

from simalign import SentenceAligner

def test_alignment_tokenized():
    # Initialize the aligner with mBERT model
    print("Initializing SentenceAligner...")
    myaligner = SentenceAligner(model="setu4993/LaBSE", token_type="bpe", matching_methods="fri")

    # Source text (Dutch) - tokenized to words
    src_sentence = ["Lang", "leek", "Ajax", "als", "een", "gewond", "dier", "richting",
                    "de", "Klassieker", "te", "strompelen", "waar", "een", "hongerig",
                    "Feyenoord", "op", "ze", "stond", "te", "wachten"]

    # Translation 1: Natural/fluent translation - tokenized to words
    trg_sentence1 = ["For", "a", "long", "time", "Ajax", "seemed", "to", "be", "stumbling",
                    "like", "a", "wounded", "animal", "towards", "the", "Classic", "where", "a",
                     "hungry", "Feyenoord", "was", "waiting", "for", "them"]

    # # Translation 2: Word-for-word/literal translation - tokenized to words
    # trg_sentence2 = ["Long", "seemed", "Ajax", "as", "a", "wounded", "animal", "towards",
    #                  "the", "Classic", "to", "stagger", "where", "a", "hungry",
    #                  "Feyenoord", "on", "them", "stood", "to", "wait"]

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

    #Test with Translation 2 (literal)
    print("\n" + "-"*80)
    print("TRANSLATION 2 (Word-for-word/Literal):")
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
            src_word = src_sentence[src_idx] if src_idx < len(src_sentence) else f"OUT_OF_BOUNDS({src_idx})"
            trg_word = trg_sentence2[trg_idx] if trg_idx < len(trg_sentence2) else f"OUT_OF_BOUNDS({trg_idx})"
            print(f"    [{src_idx:2d}] {src_word:15s} -> [{trg_idx:2d}] {trg_word}")

if __name__ == "__main__":
    test_alignment_tokenized()
