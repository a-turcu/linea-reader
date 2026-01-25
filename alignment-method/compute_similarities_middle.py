"""
Compute similarity matrices for middle-ground translations.

Uses SimAlign's LaBSE model to compute word-level similarity matrices
between source sentences and middle translations (M1, M2, M3 variants).

Usage:
    python compute_similarities_middle.py                    # M1, Dutch only
    python compute_similarities_middle.py --variant M1       # M1 variant
    python compute_similarities_middle.py --variant all      # All variants
    python compute_similarities_middle.py --lang all         # All languages
    python compute_similarities_middle.py --variant all --lang all  # Everything
"""

import argparse
import json
import re
import sys
from pathlib import Path

# Add simalign to path
sys.path.insert(0, str(Path(__file__).parent.parent / "simalign"))
from simalign import SentenceAligner


# Directories
TRANSLATION_DIR = Path(__file__).parent.parent / "translation_method" / "middle_translations"
OUTPUT_DIR = Path(__file__).parent / "data" / "multilang"

# Supported configurations
VARIANTS = ["M1", "M2", "M3"]
LANGUAGES = ["nl", "de", "it", "es", "fr"]


def tokenize(text: str) -> list[str]:
    """Tokenize text into words."""
    return re.findall(r"[\w'-]+", text)


def load_middle_translations(variant: str, lang: str) -> dict:
    """Load middle translation results."""
    file_path = TRANSLATION_DIR / f"middle_{variant}_{lang}_en.json"

    if not file_path.exists():
        raise FileNotFoundError(f"Translation file not found: {file_path}")

    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f)


def compute_matrices_for_variant(aligner: SentenceAligner, variant: str, lang: str, layer: int = 6) -> dict:
    """
    Compute similarity matrices for a single variant and language.

    Returns dict with computed matrices.
    """
    print(f"\n{'='*60}")
    print(f"Processing {variant} - {lang.upper()}-English")
    print(f"{'='*60}")

    # Load translations (which now contain golden_alignments)
    translation_data = load_middle_translations(variant, lang)
    sentences = translation_data["sentences"]
    print(f"Loaded {len(sentences)} translated sentences")

    results = {
        "variant": variant,
        "variant_name": translation_data["metadata"]["variant_name"],
        "lang": lang,
        "target_lang": "en",
        "layer": layer,
        "model": "sentence-transformers/LaBSE",
        "sentences": []
    }

    for sent in sentences:
        sent_id = sent["id"]
        src = sent["source"]
        tgt = sent["middle_translation"]

        # Use pre-tokenized if available
        src_tokens = sent.get("src_tokens") or tokenize(src)
        tgt_tokens = sent.get("middle_tokens") or tokenize(tgt)

        print(f"\n[{sent_id}] {src[:50]}...")
        print(f"    -> {tgt[:50]}...")
        print(f"    Tokens: {len(src_tokens)} src, {len(tgt_tokens)} tgt")

        # Get alignments and similarity matrix from SimAlign
        aligns, sim_matrix = aligner.get_word_aligns_with_scores(src_tokens, tgt_tokens)

        # Get golden alignments from the middle translation file (not T4T file)
        golden_aligns = sent.get("golden_alignments", [])

        # Store results
        results["sentences"].append({
            "id": sent_id,
            "source": src,
            "original_t4t": sent["original_t4t"],
            "middle_translation": tgt,
            "src_tokens": src_tokens,
            "tgt_tokens": tgt_tokens,
            "sim_matrix": sim_matrix.tolist(),
            "current_fwd": aligns.get("fwd", []),
            "current_rev": aligns.get("rev", []),
            "golden_alignments": golden_aligns,
        })

    return results


def save_results(results: dict, variant: str, lang: str, layer: int = None):
    """Save computed similarity matrices to file."""
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    # Include layer in filename if not default (6)
    if layer is not None and layer != 6:
        output_path = OUTPUT_DIR / f"middle_{variant}_{lang}_en_matrices_layer{layer}.json"
    else:
        output_path = OUTPUT_DIR / f"middle_{variant}_{lang}_en_matrices.json"

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)

    print(f"\nSaved similarity matrices to {output_path}")
    return output_path


def main():
    parser = argparse.ArgumentParser(
        description="Compute similarity matrices for middle translations"
    )
    parser.add_argument(
        "--variant",
        type=str,
        default="M1",
        choices=VARIANTS + ["all"],
        help="Translation variant (M1, M2, M3, or 'all')"
    )
    parser.add_argument(
        "--lang",
        type=str,
        default="nl",
        choices=LANGUAGES + ["all"],
        help="Language to process (nl, de, it, es, fr, or 'all')"
    )
    parser.add_argument(
        "--layer",
        type=int,
        default=6,
        help="Transformer layer for embeddings (default: 6)"
    )
    args = parser.parse_args()

    # Determine what to process
    variants = VARIANTS if args.variant == "all" else [args.variant]
    langs = LANGUAGES if args.lang == "all" else [args.lang]

    print(f"Variants to process: {', '.join(variants)}")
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

    # Process each variant and language
    output_files = []
    for variant in variants:
        for lang in langs:
            try:
                results = compute_matrices_for_variant(aligner, variant, lang, args.layer)
                output_path = save_results(results, variant, lang, args.layer)
                output_files.append(output_path)
            except FileNotFoundError as e:
                print(f"\nSkipping: {e}")
                continue

    # Summary
    print(f"\n{'='*60}")
    print("SUMMARY")
    print(f"{'='*60}")
    print(f"Processed {len(output_files)} file(s) using layer {args.layer}")
    for path in output_files:
        print(f"  - {path.name}")


if __name__ == "__main__":
    main()
