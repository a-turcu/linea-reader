"""
Pre-compute similarity matrices for alignment method comparison.

Uses manually aligned sentence pairs and SimAlign's LaBSE model to compute
word-level similarity matrices between source and translation.
"""

import json
import re
import sys
from pathlib import Path

# Add simalign to path
sys.path.insert(0, str(Path(__file__).parent.parent / "simalign"))
from simalign import SentenceAligner


# Manually aligned sentence pairs (source Dutch, translation English)
# These are the first 10 sentences from "Het Diner" by Herman Koch
SENTENCE_PAIRS = [
    # Paragraph 1
    (
        "We gingen eten in het restaurant.",
        "We went to eat at the restaurant."
    ),
    (
        "Ik ga niet zeggen welk restaurant, want dan zit het er de volgende keer waarschijnlijk vol met mensen die komen kijken of wij er ook weer zitten.",
        "I'm not going to say which restaurant, because then it will probably be full of people who come to see if we're there again."
    ),
    (
        "Serge had gereserveerd.",
        "Serge had made a reservation."
    ),
    (
        "Dat doet hij altijd, reserveren.",
        "That's what he always does, make a reservation."
    ),
    (
        "Het restaurant is er zo een van het soort waar je drie maanden van tevoren moet bellen, of zes, of acht, ik ben inmiddels de tel kwijt.",
        "The restaurant is one of those where you have to call three months in advance, or six, or eight, I've lost count."
    ),
    (
        "Zelf wil ik nooit drie maanden van tevoren weten waar ik op een bepaalde avond ga eten, maar kennelijk zijn er mensen die daar totaal geen moeite mee hebben.",
        "I would never want to know three months in advance where I'll be eating on a particular evening, but apparently there are people who have no problem with that."
    ),
    # Paragraph 2
    (
        "Serge reserveert nooit drie maanden van tevoren.",
        "Serge never makes a reservation three months in advance."
    ),
    (
        "Serge reserveert op de dag zelf, dat vindt hij een sport, zegt hij.",
        "Serge makes a reservation on the same day, he thinks that's a challenge, he says."
    ),
    (
        "Er zijn restaurants die altijd een tafeltje vrijhouden voor mensen als Serge Lohman, en dit restaurant is er een van.",
        "There are restaurants that always keep a table free for people like Serge Lohman, and this restaurant is one of them."
    ),
    (
        "Een van de vele moet ik eigenlijk zeggen.",
        "One of many, I should say."
    ),
]


def tokenize(text: str) -> list[str]:
    """Tokenize text into words (matching server's approach)."""
    return re.findall(r"[\w'-]+", text)


def compute_similarity_matrices():
    """
    Compute and store similarity matrices for all sentence pairs.
    """
    print(f"Using {len(SENTENCE_PAIRS)} manually aligned sentence pairs")

    print("\nInitializing SimAlign (LaBSE model)...")
    aligner = SentenceAligner(
        model="sentence-transformers/LaBSE",
        token_type="bpe",
        matching_methods="fr",  # forward and reverse
        device="cpu"
    )

    results = {"sentences": []}

    print("\nComputing similarity matrices...")
    for i, (src, tgt) in enumerate(SENTENCE_PAIRS):
        src_tokens = tokenize(src)
        tgt_tokens = tokenize(tgt)

        print(f"\n[{i}] Source: {src[:60]}...")
        print(f"    Target: {tgt[:60]}...")
        print(f"    Tokens: {len(src_tokens)} src, {len(tgt_tokens)} tgt")

        # Get alignments and similarity matrix from SimAlign
        aligns, sim_matrix = aligner.get_word_aligns_with_scores(src_tokens, tgt_tokens)

        # Store results
        results["sentences"].append({
            "id": i,
            "source": src,
            "translation": tgt,
            "src_tokens": src_tokens,
            "tgt_tokens": tgt_tokens,
            "sim_matrix": sim_matrix.tolist(),
            "current_fwd": aligns.get("fwd", []),
            "current_rev": aligns.get("rev", [])
        })

    # Save to file
    output_path = Path(__file__).parent / "data" / "similarity_matrices.json"
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)

    print(f"\n\nSaved similarity matrices to {output_path}")
    print(f"Total sentences: {len(results['sentences'])}")


if __name__ == "__main__":
    compute_similarity_matrices()
