"""
Pre-compute similarity matrices for alignment method comparison.

Uses manually aligned sentence pairs and SimAlign's LaBSE model to compute
word-level similarity matrices between source and translation.

Usage:
    python compute_similarities.py                    # Dutch only (original)
    python compute_similarities.py --lang nl          # Dutch-English
    python compute_similarities.py --lang de          # German-English
    python compute_similarities.py --lang all         # All languages
    python compute_similarities.py --layer 6          # Use layer 6 embeddings
    python compute_similarities.py --layer 6 --lang all  # Layer 6, all languages
"""

import argparse
import json
import re
import sys
from pathlib import Path

# Add simalign to path
sys.path.insert(0, str(Path(__file__).parent.parent / "simalign"))
from simalign import SentenceAligner


# Supported languages for cross-language validation
SUPPORTED_LANGS = ["nl", "de", "it", "es", "fr"]


def tokenize(text: str) -> list[str]:
    """Tokenize text into words (matching server's approach)."""
    return re.findall(r"[\w'-]+", text)


def load_multilang_data(lang: str) -> list[dict]:
    """Load sentence pairs from multilang JSON file."""
    data_dir = Path(__file__).parent / "data" / "multilang"
    file_path = data_dir / f"{lang}_en.json"

    if not file_path.exists():
        raise FileNotFoundError(f"Language file not found: {file_path}")

    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    return data["sentences"]


def compute_similarity_matrices_for_lang(aligner: SentenceAligner, lang: str, layer: int = 8) -> dict:
    """
    Compute similarity matrices for a single language.

    Returns dict with language info and computed matrices.
    """
    print(f"\n{'='*60}")
    print(f"Processing {lang.upper()}-English")
    print(f"{'='*60}")

    sentences = load_multilang_data(lang)
    print(f"Loaded {len(sentences)} sentence pairs")

    results = {
        "lang": lang,
        "target_lang": "en",
        "layer": layer,
        "model": "sentence-transformers/LaBSE",
        "sentences": []
    }

    for sent in sentences:
        sent_id = sent["id"]
        src = sent["source"]
        tgt = sent["translation"]

        # Use pre-tokenized if available, otherwise tokenize
        src_tokens = sent.get("src_tokens") or tokenize(src)
        tgt_tokens = sent.get("tgt_tokens") or tokenize(tgt)

        print(f"\n[{sent_id}] {src[:50]}...")
        print(f"    -> {tgt[:50]}...")
        print(f"    Tokens: {len(src_tokens)} src, {len(tgt_tokens)} tgt")

        # Get alignments and similarity matrix from SimAlign
        aligns, sim_matrix = aligner.get_word_aligns_with_scores(src_tokens, tgt_tokens)

        # Store results
        results["sentences"].append({
            "id": sent_id,
            "source": src,
            "translation": tgt,
            "src_tokens": src_tokens,
            "tgt_tokens": tgt_tokens,
            "sim_matrix": sim_matrix.tolist(),
            "current_fwd": aligns.get("fwd", []),
            "current_rev": aligns.get("rev", [])
        })

    return results


def save_results(results: dict, lang: str, layer: int = None):
    """Save computed similarity matrices to file."""
    output_dir = Path(__file__).parent / "data" / "multilang"
    output_dir.mkdir(parents=True, exist_ok=True)

    # Include layer in filename if not default (6)
    if layer is not None and layer != 6:
        output_path = output_dir / f"{lang}_en_matrices_layer{layer}.json"
    else:
        output_path = output_dir / f"{lang}_en_matrices.json"

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)

    print(f"\nSaved similarity matrices to {output_path}")
    return output_path


def main():
    parser = argparse.ArgumentParser(
        description="Compute similarity matrices for alignment method comparison"
    )
    parser.add_argument(
        "--lang",
        type=str,
        default="nl",
        choices=SUPPORTED_LANGS + ["all"],
        help="Language to process (nl, de, it, es, fr, or 'all')"
    )
    parser.add_argument(
        "--layer",
        type=int,
        default=6,
        help="Which transformer layer to extract embeddings from (default: 6, more discriminative for alignment)"
    )
    args = parser.parse_args()

    # Determine which languages to process
    if args.lang == "all":
        langs = SUPPORTED_LANGS
    else:
        langs = [args.lang]

    print(f"Languages to process: {', '.join(langs)}")
    print(f"Using layer: {args.layer}")

    # Initialize SimAlign once (expensive operation)
    print(f"\nInitializing SimAlign (LaBSE model, layer {args.layer})...")
    aligner = SentenceAligner(
        model="sentence-transformers/LaBSE",
        token_type="bpe",
        matching_methods="fr",  # forward and reverse
        device="cpu",
        layer=args.layer
    )

    # Process each language
    output_files = []
    for lang in langs:
        try:
            results = compute_similarity_matrices_for_lang(aligner, lang, args.layer)
            output_path = save_results(results, lang, args.layer)
            output_files.append(output_path)
        except FileNotFoundError as e:
            print(f"\nWarning: {e}")
            continue

    # Summary
    print(f"\n{'='*60}")
    print("SUMMARY")
    print(f"{'='*60}")
    print(f"Processed {len(output_files)} language(s) using layer {args.layer}")
    for path in output_files:
        print(f"  - {path}")


if __name__ == "__main__":
    main()
