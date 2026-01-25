"""Quick coverage comparison between fwd_boost and optimal."""

import json
from pathlib import Path
from typing import Set, Tuple
import numpy as np

DATA_DIR = Path(__file__).parent / "data" / "multilang"
LANGUAGES = ["nl", "de", "it", "es", "fr"]


def load_matrices(lang: str):
    with open(DATA_DIR / f"{lang}_en_matrices.json", "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


def load_golden(lang: str):
    with open(DATA_DIR / f"{lang}_en.json", "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


def get_golden_set(alignments):
    golden = set()
    for src_idx, tgt_indices in alignments:
        for tgt_idx in tgt_indices:
            golden.add((src_idx, tgt_idx))
    return golden


def current_rev(sim_matrix):
    m, n = sim_matrix.shape
    return {(int(np.argmax(sim_matrix[:, j])), j) for j in range(n)}


def fwd_boost(sim_matrix, boost=0.02):
    m, n = sim_matrix.shape
    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += boost
    return current_rev(boosted)


def optimal(sim_matrix):
    m, n = sim_matrix.shape
    alignments = set()

    # Primary: reverse
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignments.add((i, j))

    # Fallback: only when source <= target
    if m <= n:
        covered_src = {i for i, j in alignments}
        for i in range(m):
            if i not in covered_src:
                j = int(np.argmax(sim_matrix[i, :]))
                alignments.add((i, j))

    return alignments


def compute_metrics(predicted, golden, n_src):
    tp = len(predicted & golden)
    fp = len(predicted - golden)
    fn = len(golden - predicted)

    covered_src = {i for i, j in predicted}
    coverage = len(covered_src) / n_src if n_src > 0 else 0

    precision = tp / (tp + fp) if (tp + fp) > 0 else 0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0

    return f1, precision, recall, coverage


def main():
    methods = {
        "current_rev": current_rev,
        "fwd_boost": fwd_boost,
        "optimal": optimal,
    }

    totals = {name: {"tp": 0, "fp": 0, "fn": 0, "n_src": 0, "covered_src": 0}
              for name in methods}

    for lang in LANGUAGES:
        sentences = load_matrices(lang)
        golden_data = load_golden(lang)

        for sent_idx, sent in enumerate(sentences):
            sim_matrix = np.array(sent["sim_matrix"])
            golden = get_golden_set(golden_data[sent_idx]["alignments"])
            n_src = sim_matrix.shape[0]

            for name, method in methods.items():
                predicted = method(sim_matrix)

                tp = len(predicted & golden)
                fp = len(predicted - golden)
                fn = len(golden - predicted)
                covered_src = len({i for i, j in predicted})

                totals[name]["tp"] += tp
                totals[name]["fp"] += fp
                totals[name]["fn"] += fn
                totals[name]["n_src"] += n_src
                totals[name]["covered_src"] += covered_src

    print("=" * 70)
    print("COVERAGE COMPARISON")
    print("=" * 70)
    print(f"\n{'Method':<15} {'F1':>8} {'Precision':>10} {'Recall':>8} {'Coverage':>10}")
    print("-" * 55)

    for name, t in totals.items():
        tp, fp, fn = t["tp"], t["fp"], t["fn"]
        precision = tp / (tp + fp) if (tp + fp) > 0 else 0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0
        coverage = t["covered_src"] / t["n_src"] if t["n_src"] > 0 else 0

        print(f"{name:<15} {f1:>8.4f} {precision:>10.4f} {recall:>8.4f} {coverage:>9.1%}")


if __name__ == "__main__":
    main()
