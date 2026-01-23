"""
Test alignment methods against golden (human-created) alignments.

Compares precision, recall, F1, and source coverage metrics.

Usage:
    python test_alignment_methods.py                   # Dutch only (default)
    python test_alignment_methods.py --lang nl         # Dutch-English
    python test_alignment_methods.py --lang de         # German-English
    python test_alignment_methods.py --lang all        # All languages
    python test_alignment_methods.py --layer 6         # Test layer 6 embeddings
    python test_alignment_methods.py --layer 6 --lang all  # Layer 6, all languages
"""

import argparse
import json
from pathlib import Path
from typing import List, Tuple, Set
import numpy as np

from alignment_methods import METHODS, get_method_descriptions

Alignment = List[Tuple[int, int]]

# Supported languages for cross-language validation
SUPPORTED_LANGS = ["nl", "de", "it", "es", "fr"]


def load_data_multilang(lang: str, layer: int = 6):
    """Load pre-computed similarity matrices and golden alignments for a language."""
    data_dir = Path(__file__).parent / "data" / "multilang"

    # Load similarity matrices (layer-specific filename if not default)
    if layer != 6:
        sim_path = data_dir / f"{lang}_en_matrices_layer{layer}.json"
    else:
        sim_path = data_dir / f"{lang}_en_matrices.json"
    if not sim_path.exists():
        raise FileNotFoundError(f"Similarity matrices not found: {sim_path}\n"
                               f"Run: python compute_similarities.py --lang {lang} --layer {layer}")

    with open(sim_path, "r", encoding="utf-8") as f:
        sim_data = json.load(f)

    # Load golden alignments from the source JSON
    golden_path = data_dir / f"{lang}_en.json"
    if not golden_path.exists():
        raise FileNotFoundError(f"Golden alignments not found: {golden_path}")

    with open(golden_path, "r", encoding="utf-8") as f:
        golden_data = json.load(f)

    return sim_data, golden_data


def golden_to_pairs(golden_alignments: list) -> Set[Tuple[int, int]]:
    """
    Convert golden alignment format to set of (src, tgt) pairs.

    Golden format: [[src_idx, [tgt_idx, ...]], ...]
    Output: Set of (src_idx, tgt_idx) tuples
    """
    pairs = set()
    for src_idx, tgt_indices in golden_alignments:
        for tgt_idx in tgt_indices:
            pairs.add((src_idx, tgt_idx))
    return pairs


def compute_metrics(predicted: Alignment, golden: Set[Tuple[int, int]], num_src_words: int):
    """
    Compute precision, recall, F1, and source coverage.

    Args:
        predicted: List of (src_idx, tgt_idx) predicted alignments
        golden: Set of (src_idx, tgt_idx) golden alignments
        num_src_words: Total number of source words

    Returns:
        Dict with precision, recall, f1, source_coverage, golden_coverage
    """
    predicted_set = set(predicted)

    # Count correct predictions
    correct = len(predicted_set & golden)

    # Precision: what fraction of predicted alignments are correct
    precision = correct / len(predicted_set) if predicted_set else 0.0

    # Recall: what fraction of golden alignments were found
    recall = correct / len(golden) if golden else 0.0

    # F1: harmonic mean
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0

    # Source coverage: what fraction of source words have at least one alignment
    predicted_sources = {src for src, tgt in predicted_set}
    source_coverage = len(predicted_sources) / num_src_words if num_src_words > 0 else 0.0

    # Golden coverage: what fraction of source words should have alignments
    golden_sources = {src for src, tgt in golden}
    golden_coverage = len(golden_sources) / num_src_words if num_src_words > 0 else 0.0

    return {
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "source_coverage": source_coverage,
        "golden_coverage": golden_coverage,
        "num_predicted": len(predicted_set),
        "num_golden": len(golden),
        "num_correct": correct,
    }


def run_all_methods(sim_matrix: np.ndarray) -> dict:
    """Run all alignment methods on a similarity matrix."""
    results = {}
    for name, method in METHODS.items():
        results[name] = method(sim_matrix)
    return results


def evaluate_language(lang: str, verbose: bool = False, layer: int = 6) -> dict:
    """
    Evaluate all alignment methods for a single language.

    Returns dict with per-method aggregated metrics.
    """
    print(f"\n{'='*80}")
    layer_info = f" (Layer {layer})" if layer != 6 else ""
    print(f"{lang.upper()}-ENGLISH EVALUATION{layer_info}")
    print(f"{'='*80}")

    try:
        sim_data, golden_data = load_data_multilang(lang, layer)
    except FileNotFoundError as e:
        print(f"Error: {e}")
        return None

    # Aggregate metrics per method
    all_metrics = {name: [] for name in METHODS.keys()}

    # Process each sentence
    for sent_sim, sent_golden in zip(sim_data["sentences"], golden_data["sentences"]):
        sent_id = sent_sim["id"]
        src_tokens = sent_sim["src_tokens"]
        tgt_tokens = sent_sim["tgt_tokens"]
        sim_matrix = np.array(sent_sim["sim_matrix"])

        golden_pairs = golden_to_pairs(sent_golden["alignments"])
        num_src = len(src_tokens)

        # Run all methods
        method_results = run_all_methods(sim_matrix)

        # Compute metrics for each method
        for method_name, alignments in method_results.items():
            metrics = compute_metrics(alignments, golden_pairs, num_src)
            all_metrics[method_name].append(metrics)

        if verbose:
            print(f"\n[{sent_id}] {sent_sim['source'][:50]}...")
            for method_name, alignments in method_results.items():
                metrics = compute_metrics(alignments, golden_pairs, num_src)
                print(f"  {method_name:20s}: F1={metrics['f1']:.3f} P={metrics['precision']:.3f} R={metrics['recall']:.3f}")

    # Compute per-method averages
    method_summaries = {}
    for method_name in METHODS.keys():
        metrics_list = all_metrics[method_name]
        method_summaries[method_name] = {
            "precision": np.mean([m["precision"] for m in metrics_list]),
            "recall": np.mean([m["recall"] for m in metrics_list]),
            "f1": np.mean([m["f1"] for m in metrics_list]),
            "src_cov": np.mean([m["source_coverage"] for m in metrics_list]),
            "gold_cov": np.mean([m["golden_coverage"] for m in metrics_list]),
        }

    return {
        "lang": lang,
        "num_sentences": len(sim_data["sentences"]),
        "methods": method_summaries
    }


def print_language_summary(result: dict):
    """Print summary table for a single language."""
    print(f"\n{result['lang'].upper()}-English ({result['num_sentences']} sentences)")
    print("-" * 70)

    header = f"{'Method':<25} {'Prec':>8} {'Recall':>8} {'F1':>8} {'SrcCov':>8}"
    print(header)
    print("-" * 70)

    for method_name, metrics in result["methods"].items():
        print(f"{method_name:<25} {metrics['precision']:>8.3f} {metrics['recall']:>8.3f} "
              f"{metrics['f1']:>8.3f} {metrics['src_cov']:>8.3f}")


def print_aggregate_summary(all_results: list):
    """Print aggregate summary across all languages."""
    print(f"\n{'='*80}")
    print("AGGREGATE SUMMARY (All Languages)")
    print(f"{'='*80}")

    # Aggregate metrics across languages
    method_names = list(METHODS.keys())
    aggregate = {name: {"precision": [], "recall": [], "f1": [], "src_cov": []}
                 for name in method_names}

    for result in all_results:
        for method_name, metrics in result["methods"].items():
            aggregate[method_name]["precision"].append(metrics["precision"])
            aggregate[method_name]["recall"].append(metrics["recall"])
            aggregate[method_name]["f1"].append(metrics["f1"])
            aggregate[method_name]["src_cov"].append(metrics["src_cov"])

    # Print aggregate table
    header = f"{'Method':<25} {'Avg Prec':>10} {'Avg Recall':>12} {'Avg F1':>10} {'Avg Cov':>10}"
    print(header)
    print("-" * 80)

    best_f1_method = None
    best_f1_score = 0

    for method_name in method_names:
        avg_prec = np.mean(aggregate[method_name]["precision"])
        avg_recall = np.mean(aggregate[method_name]["recall"])
        avg_f1 = np.mean(aggregate[method_name]["f1"])
        avg_cov = np.mean(aggregate[method_name]["src_cov"])

        print(f"{method_name:<25} {avg_prec:>10.3f} {avg_recall:>12.3f} "
              f"{avg_f1:>10.3f} {avg_cov:>10.3f}")

        if avg_f1 > best_f1_score:
            best_f1_score = avg_f1
            best_f1_method = method_name

    print()
    print(f"Best overall F1: {best_f1_method} ({best_f1_score:.3f})")

    # Print per-language F1 for best method
    print(f"\nPer-language F1 for {best_f1_method}:")
    for result in all_results:
        f1 = result["methods"][best_f1_method]["f1"]
        status = "PASS" if f1 >= 0.90 else "FAIL"
        print(f"  {result['lang'].upper()}-English: F1={f1:.3f} [{status}]")


def main():
    parser = argparse.ArgumentParser(
        description="Test alignment methods against golden alignments"
    )
    parser.add_argument(
        "--lang",
        type=str,
        default="nl",
        choices=SUPPORTED_LANGS + ["all"],
        help="Language to evaluate (nl, de, it, es, fr, or 'all')"
    )
    parser.add_argument(
        "--layer",
        type=int,
        default=6,
        help="Which transformer layer was used for embeddings (default: 6)"
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Show per-sentence details"
    )
    args = parser.parse_args()

    print("=" * 80)
    layer_info = f" (Layer {args.layer})" if args.layer != 6 else ""
    print(f"ALIGNMENT METHOD COMPARISON{layer_info}")
    print("=" * 80)

    # Determine which languages to process
    if args.lang == "all":
        langs = SUPPORTED_LANGS
    else:
        langs = [args.lang]

    # Evaluate each language
    all_results = []
    for lang in langs:
        result = evaluate_language(lang, verbose=args.verbose, layer=args.layer)
        if result:
            all_results.append(result)
            print_language_summary(result)

    # Print aggregate summary if multiple languages
    if len(all_results) > 1:
        print_aggregate_summary(all_results)

    # Print method descriptions
    print(f"\n{'='*80}")
    print("METHOD DESCRIPTIONS")
    print(f"{'='*80}")
    descriptions = get_method_descriptions()
    for name, desc in descriptions.items():
        print(f"  {name}: {desc}")

    # Success criteria check
    if args.lang == "all" and all_results:
        print(f"\n{'='*80}")
        print("SUCCESS CRITERIA CHECK")
        print(f"{'='*80}")

        all_pass = True
        for result in all_results:
            f1 = result["methods"]["optimal"]["f1"]
            if f1 < 0.90:
                print(f"  FAIL: {result['lang'].upper()}-English F1={f1:.3f} < 0.90")
                all_pass = False
            else:
                print(f"  PASS: {result['lang'].upper()}-English F1={f1:.3f} >= 0.90")

        print()
        if all_pass:
            print("All languages PASS the F1 >= 0.90 threshold!")
        else:
            print("Some languages FAIL the F1 >= 0.90 threshold.")


if __name__ == "__main__":
    main()
