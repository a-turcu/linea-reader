"""
Test alignment methods against golden (human-created) alignments.

Compares precision, recall, F1, and source coverage metrics.
"""

import json
from pathlib import Path
from typing import List, Tuple, Set
import numpy as np

from alignment_methods import METHODS, get_method_descriptions

Alignment = List[Tuple[int, int]]


def load_data():
    """Load pre-computed similarity matrices and golden alignments."""
    data_dir = Path(__file__).parent / "data"

    with open(data_dir / "similarity_matrices.json", "r", encoding="utf-8") as f:
        sim_data = json.load(f)

    with open(data_dir / "golden_alignments.json", "r", encoding="utf-8") as f:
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


def format_alignment(alignment: Alignment, src_tokens: list, tgt_tokens: list) -> str:
    """Format alignment for display."""
    lines = []
    for src_idx, tgt_idx in alignment:
        src_word = src_tokens[src_idx] if src_idx < len(src_tokens) else "?"
        tgt_word = tgt_tokens[tgt_idx] if tgt_idx < len(tgt_tokens) else "?"
        lines.append(f"  {src_idx}:{src_word} -> {tgt_idx}:{tgt_word}")
    return "\n".join(lines)


def main():
    print("=" * 80)
    print("ALIGNMENT METHOD COMPARISON")
    print("=" * 80)

    # Load data
    sim_data, golden_data = load_data()

    # Method descriptions
    descriptions = get_method_descriptions()

    # Aggregate metrics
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

    # Print summary table
    print("\n" + "=" * 80)
    print("SUMMARY: Average Metrics Across All Sentences")
    print("=" * 80)
    print()

    header = f"{'Method':<20} {'Prec':>8} {'Recall':>8} {'F1':>8} {'SrcCov':>8} {'GoldCov':>8}"
    print(header)
    print("-" * len(header))

    method_summaries = []
    for method_name in METHODS.keys():
        metrics_list = all_metrics[method_name]

        avg_precision = np.mean([m["precision"] for m in metrics_list])
        avg_recall = np.mean([m["recall"] for m in metrics_list])
        avg_f1 = np.mean([m["f1"] for m in metrics_list])
        avg_src_cov = np.mean([m["source_coverage"] for m in metrics_list])
        avg_gold_cov = np.mean([m["golden_coverage"] for m in metrics_list])

        method_summaries.append({
            "name": method_name,
            "precision": avg_precision,
            "recall": avg_recall,
            "f1": avg_f1,
            "src_cov": avg_src_cov,
            "gold_cov": avg_gold_cov,
        })

        print(f"{method_name:<20} {avg_precision:>8.3f} {avg_recall:>8.3f} {avg_f1:>8.3f} {avg_src_cov:>8.3f} {avg_gold_cov:>8.3f}")

    print()
    print("Legend:")
    print("  Prec = Precision (correct alignments / predicted alignments)")
    print("  Recall = Recall (correct alignments / golden alignments)")
    print("  F1 = Harmonic mean of precision and recall")
    print("  SrcCov = Source coverage (% source words with at least one alignment)")
    print("  GoldCov = Golden coverage (% source words that should have alignments)")

    # Find best methods
    print("\n" + "=" * 80)
    print("BEST METHODS")
    print("=" * 80)

    best_f1 = max(method_summaries, key=lambda x: x["f1"])
    print(f"\nBest F1 Score: {best_f1['name']} ({best_f1['f1']:.3f})")

    best_precision = max(method_summaries, key=lambda x: x["precision"])
    print(f"Best Precision: {best_precision['name']} ({best_precision['precision']:.3f})")

    best_recall = max(method_summaries, key=lambda x: x["recall"])
    print(f"Best Recall: {best_recall['name']} ({best_recall['recall']:.3f})")

    full_coverage = [m for m in method_summaries if m["src_cov"] >= 0.99]
    if full_coverage:
        best_full_cov = max(full_coverage, key=lambda x: x["f1"])
        print(f"Best F1 with 100% Coverage: {best_full_cov['name']} ({best_full_cov['f1']:.3f})")

    # Method descriptions
    print("\n" + "=" * 80)
    print("METHOD DESCRIPTIONS")
    print("=" * 80)
    for name, desc in descriptions.items():
        print(f"  {name}: {desc}")

    # Per-sentence details (optional verbose output)
    print("\n" + "=" * 80)
    print("PER-SENTENCE DETAILS")
    print("=" * 80)

    for sent_sim, sent_golden in zip(sim_data["sentences"], golden_data["sentences"]):
        sent_id = sent_sim["id"]
        src_tokens = sent_sim["src_tokens"]
        tgt_tokens = sent_sim["tgt_tokens"]
        sim_matrix = np.array(sent_sim["sim_matrix"])

        print(f"\n[{sent_id}] {sent_sim['source'][:60]}...")
        print(f"    -> {sent_sim['translation'][:60]}...")

        golden_pairs = golden_to_pairs(sent_golden["alignments"])
        num_src = len(src_tokens)

        method_results = run_all_methods(sim_matrix)

        for method_name, alignments in method_results.items():
            metrics = compute_metrics(alignments, golden_pairs, num_src)
            print(f"  {method_name:20s}: F1={metrics['f1']:.3f} P={metrics['precision']:.3f} R={metrics['recall']:.3f} Cov={metrics['source_coverage']:.0%}")


if __name__ == "__main__":
    main()
