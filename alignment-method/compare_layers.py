"""
Compare different LaBSE layers for word alignment quality.

Runs compute_similarities.py and test_alignment_methods.py for multiple layers,
then outputs comparison results to a JSON file and prints summary.

Usage:
    python compare_layers.py                    # Compare layers 6 and 8 on Dutch
    python compare_layers.py --lang all         # All languages
    python compare_layers.py --layers 1 3 6 8 12  # Custom layer selection
"""

import argparse
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import List
import numpy as np

# Add parent to path for imports
sys.path.insert(0, str(Path(__file__).parent.parent / "simalign"))

from alignment_methods import METHODS


SUPPORTED_LANGS = ["nl", "de", "it", "es", "fr"]
DEFAULT_LAYERS = [6, 8]  # Layer 6 (now default, more discriminative) vs 8 (old SimAlign default)


def run_compute_similarities(lang: str, layer: int) -> bool:
    """Run compute_similarities.py for a specific layer."""
    cmd = [
        sys.executable,
        str(Path(__file__).parent / "compute_similarities.py"),
        "--lang", lang,
        "--layer", str(layer)
    ]
    print(f"  Running: {' '.join(cmd)}")
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"  Error: {result.stderr}")
        return False
    return True


def load_results(lang: str, layer: int) -> dict:
    """Load similarity matrices for a language/layer combination."""
    data_dir = Path(__file__).parent / "data" / "multilang"

    if layer != 8:
        sim_path = data_dir / f"{lang}_en_matrices_layer{layer}.json"
    else:
        sim_path = data_dir / f"{lang}_en_matrices.json"

    if not sim_path.exists():
        return None

    with open(sim_path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_golden(lang: str) -> dict:
    """Load golden alignments for a language."""
    data_dir = Path(__file__).parent / "data" / "multilang"
    golden_path = data_dir / f"{lang}_en.json"

    with open(golden_path, "r", encoding="utf-8") as f:
        return json.load(f)


def golden_to_pairs(golden_alignments: list) -> set:
    """Convert golden alignment format to set of (src, tgt) pairs."""
    pairs = set()
    for src_idx, tgt_indices in golden_alignments:
        for tgt_idx in tgt_indices:
            pairs.add((src_idx, tgt_idx))
    return pairs


def compute_metrics(predicted: list, golden: set, num_src_words: int) -> dict:
    """Compute precision, recall, F1, and source coverage."""
    predicted_set = set(map(tuple, predicted))
    correct = len(predicted_set & golden)

    precision = correct / len(predicted_set) if predicted_set else 0.0
    recall = correct / len(golden) if golden else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0

    predicted_sources = {src for src, tgt in predicted_set}
    source_coverage = len(predicted_sources) / num_src_words if num_src_words > 0 else 0.0

    return {
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "source_coverage": source_coverage,
    }


def evaluate_layer(lang: str, layer: int) -> dict:
    """Evaluate all alignment methods for a language/layer combination."""
    sim_data = load_results(lang, layer)
    if sim_data is None:
        return None

    golden_data = load_golden(lang)

    # Aggregate metrics per method
    all_metrics = {name: [] for name in METHODS.keys()}

    for sent_sim, sent_golden in zip(sim_data["sentences"], golden_data["sentences"]):
        sim_matrix = np.array(sent_sim["sim_matrix"])
        golden_pairs = golden_to_pairs(sent_golden["alignments"])
        num_src = len(sent_sim["src_tokens"])

        # Run all methods
        for method_name, method_func in METHODS.items():
            alignments = method_func(sim_matrix)
            metrics = compute_metrics(alignments, golden_pairs, num_src)
            all_metrics[method_name].append(metrics)

    # Compute averages
    method_summaries = {}
    for method_name in METHODS.keys():
        metrics_list = all_metrics[method_name]
        method_summaries[method_name] = {
            "precision": float(np.mean([m["precision"] for m in metrics_list])),
            "recall": float(np.mean([m["recall"] for m in metrics_list])),
            "f1": float(np.mean([m["f1"] for m in metrics_list])),
            "src_cov": float(np.mean([m["source_coverage"] for m in metrics_list])),
        }

    return {
        "lang": lang,
        "layer": layer,
        "num_sentences": len(sim_data["sentences"]),
        "methods": method_summaries
    }


def main():
    parser = argparse.ArgumentParser(
        description="Compare different LaBSE layers for word alignment"
    )
    parser.add_argument(
        "--lang",
        type=str,
        default="nl",
        choices=SUPPORTED_LANGS + ["all"],
        help="Language to evaluate (nl, de, it, es, fr, or 'all')"
    )
    parser.add_argument(
        "--layers",
        type=int,
        nargs="+",
        default=DEFAULT_LAYERS,
        help="Layers to compare (default: 6 8)"
    )
    parser.add_argument(
        "--skip-compute",
        action="store_true",
        help="Skip computing similarities (use existing matrix files)"
    )
    args = parser.parse_args()

    # Determine languages
    if args.lang == "all":
        langs = SUPPORTED_LANGS
    else:
        langs = [args.lang]

    layers = sorted(args.layers)

    print("=" * 80)
    print("LAYER COMPARISON FOR WORD ALIGNMENT")
    print("=" * 80)
    print(f"Languages: {', '.join(langs)}")
    print(f"Layers: {', '.join(map(str, layers))}")
    print()

    # Step 1: Compute similarities for each layer (if not skipping)
    if not args.skip_compute:
        print("STEP 1: Computing similarity matrices")
        print("-" * 40)
        for layer in layers:
            print(f"\nLayer {layer}:")
            for lang in langs:
                print(f"  {lang.upper()}-English...")
                if not run_compute_similarities(lang, layer):
                    print(f"    Failed!")

    # Step 2: Evaluate each layer
    print("\nSTEP 2: Evaluating alignment quality")
    print("-" * 40)

    all_results = []
    for layer in layers:
        for lang in langs:
            result = evaluate_layer(lang, layer)
            if result:
                all_results.append(result)

    # Step 3: Print comparison tables
    print("\n" + "=" * 80)
    print("RESULTS COMPARISON")
    print("=" * 80)

    # Group by language
    for lang in langs:
        lang_results = [r for r in all_results if r["lang"] == lang]
        if not lang_results:
            continue

        print(f"\n{lang.upper()}-English")
        print("-" * 70)

        # Print header with layers
        header = f"{'Method':<20}"
        for layer in layers:
            header += f" | Layer {layer} F1"
        header += " | Best"
        print(header)
        print("-" * 70)

        # For each method
        for method_name in METHODS.keys():
            row = f"{method_name:<20}"
            f1_scores = []
            for layer in layers:
                result = next((r for r in lang_results if r["layer"] == layer), None)
                if result:
                    f1 = result["methods"][method_name]["f1"]
                    f1_scores.append((layer, f1))
                    row += f" | {f1:>9.3f}"
                else:
                    row += f" | {'N/A':>9}"

            # Find best layer
            if f1_scores:
                best_layer, best_f1 = max(f1_scores, key=lambda x: x[1])
                diff = best_f1 - min(s[1] for s in f1_scores)
                row += f" | L{best_layer} (+{diff:.3f})"
            print(row)

    # Step 4: Aggregate summary
    if len(langs) > 1:
        print("\n" + "=" * 80)
        print("AGGREGATE SUMMARY (All Languages)")
        print("=" * 80)

        # Aggregate by layer and method
        layer_method_f1 = {layer: {m: [] for m in METHODS.keys()} for layer in layers}

        for result in all_results:
            layer = result["layer"]
            for method_name, metrics in result["methods"].items():
                layer_method_f1[layer][method_name].append(metrics["f1"])

        # Print aggregate table
        header = f"{'Method':<20}"
        for layer in layers:
            header += f" | Layer {layer} F1"
        header += " | Winner"
        print(header)
        print("-" * 70)

        for method_name in METHODS.keys():
            row = f"{method_name:<20}"
            avg_f1s = []
            for layer in layers:
                scores = layer_method_f1[layer][method_name]
                if scores:
                    avg = np.mean(scores)
                    avg_f1s.append((layer, avg))
                    row += f" | {avg:>9.3f}"
                else:
                    row += f" | {'N/A':>9}"

            if avg_f1s:
                best_layer, best_f1 = max(avg_f1s, key=lambda x: x[1])
                worst_f1 = min(s[1] for s in avg_f1s)
                diff = best_f1 - worst_f1
                row += f" | L{best_layer} (+{diff:.3f})"
            print(row)

    # Step 5: Save results to JSON
    output_dir = Path(__file__).parent / "results"
    output_dir.mkdir(exist_ok=True)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    output_path = output_dir / f"layer_comparison_{timestamp}.json"

    output_data = {
        "timestamp": timestamp,
        "languages": langs,
        "layers": layers,
        "results": all_results,
        "summary": {}
    }

    # Add aggregate summary
    for layer in layers:
        layer_results = [r for r in all_results if r["layer"] == layer]
        if layer_results:
            output_data["summary"][f"layer_{layer}"] = {
                method_name: float(np.mean([r["methods"][method_name]["f1"] for r in layer_results]))
                for method_name in METHODS.keys()
            }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(output_data, f, indent=2)

    print(f"\nResults saved to: {output_path}")

    # Final recommendation
    print("\n" + "=" * 80)
    print("RECOMMENDATION")
    print("=" * 80)

    # Find best overall layer for "optimal" method
    optimal_scores = []
    for layer in layers:
        layer_results = [r for r in all_results if r["layer"] == layer]
        if layer_results:
            avg_f1 = np.mean([r["methods"]["optimal"]["f1"] for r in layer_results])
            optimal_scores.append((layer, avg_f1))

    if optimal_scores:
        best_layer, best_f1 = max(optimal_scores, key=lambda x: x[1])
        print(f"Best layer for 'optimal' method: Layer {best_layer} (avg F1={best_f1:.3f})")

        for layer, f1 in sorted(optimal_scores, key=lambda x: -x[1]):
            status = "BEST" if layer == best_layer else ""
            print(f"  Layer {layer}: F1={f1:.3f} {status}")


if __name__ == "__main__":
    main()
