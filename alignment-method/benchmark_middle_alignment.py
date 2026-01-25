"""
Benchmark alignment quality for middle-ground translations.

Compares F1 scores across:
- Original T4T translations (baseline)
- M1: Structure-Preserving translations
- M2: Word-Count Matching translations
- M3: Combined Constraints translations

Tests with alignment methods:
- current_rev (simple baseline)
- fwd_boost+sel_dep (current best)
- optimal (highest coverage)
"""

import json
import time
import spacy
import numpy as np
from pathlib import Path
from typing import Set

DATA_DIR = Path(__file__).parent / "data" / "multilang"
LANGUAGES = ["nl", "de", "it", "es", "fr"]
VARIANTS = ["M1", "M2", "M3"]
FUNCTION_DEPS = {"aux", "auxpass", "mark", "case", "det", "cc", "prep"}

print("Loading spaCy models...")
start = time.time()
models = {
    "nl": spacy.load("nl_core_news_sm"),
    "de": spacy.load("de_core_news_sm"),
    "it": spacy.load("it_core_news_sm"),
    "es": spacy.load("es_core_news_sm"),
    "fr": spacy.load("fr_core_news_sm"),
    "en": spacy.load("en_core_web_sm"),
}
print(f"Models loaded in {time.time() - start:.2f}s\n")


def get_token_features(nlp, tokens):
    """Extract spaCy features for tokens."""
    text = " ".join(tokens)
    doc = nlp(text)
    features = []
    doc_idx = 0
    for i, token in enumerate(tokens):
        if doc_idx < len(doc):
            spacy_token = doc[doc_idx]
            head_idx = -1
            if spacy_token.head != spacy_token:
                for j, t in enumerate(tokens):
                    if t == spacy_token.head.text or t.lower() == spacy_token.head.text.lower():
                        head_idx = j
                        break
            features.append({
                "pos": spacy_token.pos_,
                "dep": spacy_token.dep_,
                "head_idx": head_idx,
                "is_function": spacy_token.dep_ in FUNCTION_DEPS,
            })
            doc_idx += 1
        else:
            features.append({"pos": "X", "dep": "unknown", "head_idx": -1, "is_function": False})
    return features


# Alignment methods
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
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignments.add((i, j))
    if m <= n:
        covered_src = {i for i, j in alignments}
        for i in range(m):
            if i not in covered_src:
                j = int(np.argmax(sim_matrix[i, :]))
                alignments.add((i, j))
    return alignments


def fwd_boost_selective_dep(sim_matrix, src_features, tgt_features,
                             fwd_boost_val=0.02, dep_boost=0.05, gap_threshold=0.04):
    m, n = sim_matrix.shape

    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += fwd_boost_val

    rev_aligns = current_rev(boosted)
    tgt_to_src = {j: i for i, j in rev_aligns}

    strong_anchors = {}
    for i in range(m):
        j = fwd_best[i]
        if tgt_to_src.get(j) == i:
            col = boosted[:, j]
            sorted_vals = np.sort(col)[::-1]
            gap = sorted_vals[0] - sorted_vals[1] if len(sorted_vals) > 1 else 1.0
            if gap >= 0.08:
                strong_anchors[j] = i

    for j in range(n):
        tgt_feat = tgt_features[j]
        head_idx = tgt_feat["head_idx"]

        if not tgt_feat["is_function"]:
            continue
        if head_idx < 0 or head_idx not in strong_anchors:
            continue

        col = boosted[:, j]
        sorted_vals = np.sort(col)[::-1]
        current_gap = sorted_vals[0] - sorted_vals[1] if len(sorted_vals) > 1 else 1.0

        if current_gap < gap_threshold:
            anchor_src = strong_anchors[head_idx]
            boosted[anchor_src, j] += dep_boost

    return current_rev(boosted)


def load_t4t_matrices(lang: str) -> list[dict]:
    """Load T4T similarity matrices (baseline)."""
    file_path = DATA_DIR / f"{lang}_en_matrices.json"
    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


def load_middle_matrices(variant: str, lang: str) -> list[dict]:
    """Load middle translation matrices."""
    file_path = DATA_DIR / f"middle_{variant}_{lang}_en_matrices.json"
    if not file_path.exists():
        return None
    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


def load_golden(lang: str) -> list[dict]:
    """Load golden alignments."""
    file_path = DATA_DIR / f"{lang}_en.json"
    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


def get_golden_set(alignments) -> Set[tuple]:
    """Convert alignment format to set of (src, tgt) pairs."""
    return {(src_idx, tgt_idx) for src_idx, tgt_indices in alignments for tgt_idx in tgt_indices}


def compute_metrics(predicted: Set[tuple], golden: Set[tuple]) -> dict:
    """Compute precision, recall, F1."""
    tp = len(predicted & golden)
    fp = len(predicted - golden)
    fn = len(golden - predicted)

    precision = tp / (tp + fp) if (tp + fp) > 0 else 0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0

    return {"precision": precision, "recall": recall, "f1": f1, "tp": tp, "fp": fp, "fn": fn}


def benchmark_translation_type(name: str, sentences: list[dict], golden_data: list[dict], lang: str, use_embedded_golden: bool = False) -> dict:
    """Benchmark a translation type with all alignment methods.

    Args:
        name: Translation type name
        sentences: List of sentence dicts with sim_matrix
        golden_data: List of golden alignment dicts (for T4T) or None (for middle)
        lang: Source language
        use_embedded_golden: If True, use golden_alignments from sentences (for middle translations)
    """
    nlp_src = models[lang]
    nlp_en = models["en"]

    # Pre-compute features
    data = []
    for i, sent in enumerate(sentences):
        sim_matrix = np.array(sent["sim_matrix"])
        src_tokens = sent["src_tokens"]
        tgt_tokens = sent["tgt_tokens"]

        # Get golden alignments - from embedded field for middle, from golden_data for T4T
        if use_embedded_golden:
            golden = sent.get("golden_alignments", [])
        else:
            golden = golden_data[i]["alignments"]
        golden_set = get_golden_set(golden)

        data.append({
            "sim_matrix": sim_matrix,
            "golden": golden_set,
            "src_tokens": src_tokens,
            "tgt_tokens": tgt_tokens,
            "src_features": get_token_features(nlp_src, src_tokens),
            "tgt_features": get_token_features(nlp_en, tgt_tokens),
        })

    # Alignment methods
    methods = {
        "current_rev": lambda d: current_rev(d["sim_matrix"]),
        "fwd_boost+sel_dep": lambda d: fwd_boost_selective_dep(
            d["sim_matrix"], d["src_features"], d["tgt_features"], 0.02, 0.05, 0.04
        ),
        "optimal": lambda d: optimal(d["sim_matrix"]),
    }

    results = {}
    for method_name, method_fn in methods.items():
        total_tp, total_fp, total_fn = 0, 0, 0

        for d in data:
            predicted = method_fn(d)
            metrics = compute_metrics(predicted, d["golden"])
            total_tp += metrics["tp"]
            total_fp += metrics["fp"]
            total_fn += metrics["fn"]

        precision = total_tp / (total_tp + total_fp) if (total_tp + total_fp) > 0 else 0
        recall = total_tp / (total_tp + total_fn) if (total_tp + total_fn) > 0 else 0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0

        results[method_name] = {"precision": precision, "recall": recall, "f1": f1}

    return results


def benchmark():
    """Run full benchmark comparing T4T vs middle translations."""
    print("=" * 90)
    print("MIDDLE TRANSLATION ALIGNMENT BENCHMARK")
    print("=" * 90)

    # Collect results per language
    all_results = {}

    for lang in LANGUAGES:
        print(f"\nProcessing {lang.upper()}-English...")

        golden_data = load_golden(lang)

        # T4T baseline
        t4t_matrices = load_t4t_matrices(lang)
        all_results[f"T4T_{lang}"] = benchmark_translation_type("T4T", t4t_matrices, golden_data, lang)

        # Middle variants - use embedded golden alignments
        for variant in VARIANTS:
            middle_matrices = load_middle_matrices(variant, lang)
            if middle_matrices:
                all_results[f"{variant}_{lang}"] = benchmark_translation_type(
                    variant, middle_matrices, None, lang, use_embedded_golden=True
                )
            else:
                print(f"  Skipping {variant} (no data)")

    # Aggregate across languages
    print("\n" + "=" * 90)
    print("AGGREGATED RESULTS (all languages)")
    print("=" * 90)

    # Aggregate by translation type
    trans_types = ["T4T"] + VARIANTS
    agg_results = {}

    for trans_type in trans_types:
        method_totals = {}

        for lang in LANGUAGES:
            key = f"{trans_type}_{lang}"
            if key not in all_results:
                continue

            for method, metrics in all_results[key].items():
                if method not in method_totals:
                    method_totals[method] = {"f1_sum": 0, "count": 0}
                method_totals[method]["f1_sum"] += metrics["f1"]
                method_totals[method]["count"] += 1

        agg_results[trans_type] = {
            method: totals["f1_sum"] / totals["count"] if totals["count"] > 0 else 0
            for method, totals in method_totals.items()
        }

    # Print comparison table
    print(f"\n{'Translation':<15} {'current_rev':>12} {'fwd_boost+sel_dep':>18} {'optimal':>12}")
    print("-" * 60)

    baseline_f1 = agg_results.get("T4T", {}).get("fwd_boost+sel_dep", 0)

    for trans_type in trans_types:
        if trans_type not in agg_results:
            continue

        r = agg_results[trans_type]
        rev = r.get("current_rev", 0)
        fwd = r.get("fwd_boost+sel_dep", 0)
        opt = r.get("optimal", 0)

        diff = fwd - baseline_f1 if trans_type != "T4T" else 0
        diff_str = f"({diff:+.4f})" if trans_type != "T4T" else "(baseline)"

        print(f"{trans_type:<15} {rev:>12.4f} {fwd:>12.4f} {diff_str:>6} {opt:>12.4f}")

    # Per-language breakdown
    print("\n" + "=" * 90)
    print("PER-LANGUAGE BREAKDOWN (fwd_boost+sel_dep method)")
    print("=" * 90)

    print(f"\n{'Language':<10} {'T4T':>10}", end="")
    for v in VARIANTS:
        print(f" {v:>10}", end="")
    print()
    print("-" * 50)

    for lang in LANGUAGES:
        t4t_f1 = all_results.get(f"T4T_{lang}", {}).get("fwd_boost+sel_dep", {})
        if isinstance(t4t_f1, dict):
            t4t_f1 = t4t_f1.get("f1", 0)

        print(f"{lang.upper():<10} {t4t_f1:>10.4f}", end="")

        for variant in VARIANTS:
            var_f1 = all_results.get(f"{variant}_{lang}", {}).get("fwd_boost+sel_dep", {})
            if isinstance(var_f1, dict):
                var_f1 = var_f1.get("f1", 0)
            if var_f1:
                diff = var_f1 - t4t_f1
                print(f" {var_f1:>6.4f}{diff:+.2f}".replace("+0.0", "  +0"), end="")
            else:
                print("        N/A", end="")
        print()

    # Word count analysis
    print("\n" + "=" * 90)
    print("WORD COUNT ANALYSIS")
    print("=" * 90)

    for lang in LANGUAGES:
        golden = load_golden(lang)
        t4t_matrices = load_t4t_matrices(lang)

        src_counts = [len(s["src_tokens"]) for s in golden]
        t4t_counts = [len(s["tgt_tokens"]) for s in t4t_matrices]

        print(f"\n{lang.upper()}:")
        print(f"  Source avg: {np.mean(src_counts):.1f} words")
        print(f"  T4T avg:    {np.mean(t4t_counts):.1f} words (diff: {np.mean(t4t_counts) - np.mean(src_counts):+.1f})")

        for variant in VARIANTS:
            middle_matrices = load_middle_matrices(variant, lang)
            if middle_matrices:
                mid_counts = [len(s["tgt_tokens"]) for s in middle_matrices]
                diff = np.mean(mid_counts) - np.mean(src_counts)
                print(f"  {variant} avg:    {np.mean(mid_counts):.1f} words (diff: {diff:+.1f})")


if __name__ == "__main__":
    benchmark()
