"""
Test script for word alignment using simalign
Tests alignment between Dutch source text and two different English translations
"""

from simalign import SentenceAligner

def test_alignment():
    # Initialize the aligner with mBERT model
    print("Initializing SentenceAligner with mBERT model...")
    myaligner = SentenceAligner(model="bert", token_type="bpe", matching_methods="mai")

    # Source text (Dutch)
    source = "Lang leek Ajax als een gewond dier richting de Klassieker te strompelen, waar een hongerig Feyenoord op ze stond te wachten."

    # Translation 1: Natural/fluent translation
    translation1 = "For a long time Ajax looked like a wounded animal staggering towards the Classic, while a hungry Feyenoord was waiting for them."

    # Translation 2: Word-for-word/literal translation
    translation2 = "Long seemed Ajax as a wounded animal towards the Classic to stagger, where a hungry Feyenoord on them stood to wait."

    print("\n" + "="*80)
    print("SOURCE TEXT (Dutch):")
    print(source)
    print("="*80)

    # Test with Translation 1 (natural)
    print("\n" + "-"*80)
    print("TRANSLATION 1 (Natural/Fluent):")
    print(translation1)
    print("-"*80)

    print("\nAligning source with Translation 1...")
    alignments1 = myaligner.get_word_aligns(source, translation1)

    print("\nAlignment results for Translation 1:")
    for method, alignment in alignments1.items():
        print(f"\n{method} alignments:")
        print(f"  {alignment}")

        # Print human-readable alignment
        src_tokens = source.split()
        tgt_tokens = translation1.split()
        print(f"\n  Human-readable alignment:")
        for src_idx, tgt_idx in alignment:
            if src_idx < len(src_tokens) and tgt_idx < len(tgt_tokens):
                print(f"    {src_tokens[src_idx]:20s} -> {tgt_tokens[tgt_idx]}")

    # Test with Translation 2 (literal)
    print("\n" + "-"*80)
    print("TRANSLATION 2 (Word-for-word/Literal):")
    print(translation2)
    print("-"*80)

    print("\nAligning source with Translation 2...")
    alignments2 = myaligner.get_word_aligns(source, translation2)

    print("\nAlignment results for Translation 2:")
    for method, alignment in alignments2.items():
        print(f"\n{method} alignments:")
        print(f"  {alignment}")

        # Print human-readable alignment
        src_tokens = source.split()
        tgt_tokens = translation2.split()
        print(f"\n  Human-readable alignment:")
        for src_idx, tgt_idx in alignment:
            if src_idx < len(src_tokens) and tgt_idx < len(tgt_tokens):
                print(f"    {src_tokens[src_idx]:20s} -> {tgt_tokens[tgt_idx]}")

    # Compare alignment quality
    print("\n" + "="*80)
    print("COMPARISON:")
    for method in alignments1.keys():
        print(f"Translation 1 ({method}) has {len(alignments1[method])} word alignments")
        print(f"Translation 2 ({method}) has {len(alignments2[method])} word alignments")
    print("="*80)

if __name__ == "__main__":
    test_alignment()
