"""
Benchmark coverage and latency for alignment methods.
"""

import json
import time
import spacy
import numpy as np
from pathlib import Path
from typing import Set, Tuple

DATA_DIR = Path(__file__).parent / "data" / "multilang"
LANGUAGES = ["nl", "de", "it", "es", "fr"]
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

    # Step 1: Forward boost
    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += fwd_boost_val

    # Step 2: Find strong anchors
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

    # Step 3: Selective dep propagation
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


def load_matrices(lang):
    with open(DATA_DIR / f"{lang}_en_matrices.json", "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


def load_golden(lang):
    with open(DATA_DIR / f"{lang}_en.json", "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


def get_golden_set(alignments):
    return {(src_idx, tgt_idx) for src_idx, tgt_indices in alignments for tgt_idx in tgt_indices}


def benchmark():
    """Run full benchmark with coverage and latency."""

    # Collect all test data
    all_data = []
    for lang in LANGUAGES:
        sentences = load_matrices(lang)
        golden_data = load_golden(lang)
        for sent_idx, sent in enumerate(sentences):
            all_data.append({
                "lang": lang,
                "sim_matrix": np.array(sent["sim_matrix"]),
                "golden": get_golden_set(golden_data[sent_idx]["alignments"]),
                "src_tokens": golden_data[sent_idx]["src_tokens"],
                "tgt_tokens": golden_data[sent_idx]["tgt_tokens"],
            })

    print(f"Total sentences: {len(all_data)}")
    print(f"Total source words: {sum(len(d['src_tokens']) for d in all_data)}")
    print(f"Total target words: {sum(len(d['tgt_tokens']) for d in all_data)}")

    # Pre-compute spaCy features (measure separately)
    print("\nPre-computing spaCy features...")
    spacy_start = time.time()
    nlp_en = models["en"]
    for d in all_data:
        nlp_src = models[d["lang"]]
        d["src_features"] = get_token_features(nlp_src, d["src_tokens"])
        d["tgt_features"] = get_token_features(nlp_en, d["tgt_tokens"])
    spacy_time = time.time() - spacy_start
    print(f"spaCy feature extraction: {spacy_time:.3f}s total, {spacy_time/len(all_data)*1000:.2f}ms per sentence")

    # Methods to benchmark
    methods = {
        "current_rev": lambda d: current_rev(d["sim_matrix"]),
        "fwd_boost": lambda d: fwd_boost(d["sim_matrix"], 0.02),
        "optimal": lambda d: optimal(d["sim_matrix"]),
        "fwd_boost+sel_dep": lambda d: fwd_boost_selective_dep(
            d["sim_matrix"], d["src_features"], d["tgt_features"], 0.02, 0.05, 0.04
        ),
    }

    results = {}

    for method_name, method_fn in methods.items():
        print(f"\nBenchmarking {method_name}...")

        # Warmup
        for d in all_data[:5]:
            _ = method_fn(d)

        # Measure latency
        n_runs = 3
        times = []
        for _ in range(n_runs):
            start = time.time()
            for d in all_data:
                _ = method_fn(d)
            times.append(time.time() - start)

        avg_time = np.mean(times)
        per_sentence_ms = avg_time / len(all_data) * 1000

        # Measure accuracy and coverage
        total_tp, total_fp, total_fn = 0, 0, 0
        total_src_words = 0
        total_covered_src = 0

        for d in all_data:
            aligns = method_fn(d)
            golden = d["golden"]
            n_src = len(d["src_tokens"])

            total_tp += len(aligns & golden)
            total_fp += len(aligns - golden)
            total_fn += len(golden - aligns)

            covered_src = len({i for i, j in aligns})
            total_src_words += n_src
            total_covered_src += covered_src

        precision = total_tp / (total_tp + total_fp) if (total_tp + total_fp) > 0 else 0
        recall = total_tp / (total_tp + total_fn) if (total_tp + total_fn) > 0 else 0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0
        coverage = total_covered_src / total_src_words

        results[method_name] = {
            "f1": f1,
            "precision": precision,
            "recall": recall,
            "coverage": coverage,
            "latency_ms": per_sentence_ms,
            "tp": total_tp,
            "fp": total_fp,
            "fn": total_fn,
        }

    # Print results
    print("\n" + "=" * 85)
    print("BENCHMARK RESULTS")
    print("=" * 85)
    print(f"\n{'Method':<20} {'F1':>8} {'Prec':>8} {'Recall':>8} {'Coverage':>10} {'Latency':>12}")
    print("-" * 85)

    for name, r in results.items():
        print(f"{name:<20} {r['f1']:>8.4f} {r['precision']:>8.4f} {r['recall']:>8.4f} {r['coverage']:>9.1%} {r['latency_ms']:>10.3f}ms")

    print("\n" + "-" * 85)
    print("Notes:")
    print(f"  - spaCy feature extraction adds {spacy_time/len(all_data)*1000:.2f}ms per sentence (one-time cost)")
    print(f"  - Latency measured over {n_runs} runs, {len(all_data)} sentences each")
    print(f"  - Coverage = % of source words that have at least one alignment")

    # Comparison table
    print("\n" + "=" * 85)
    print("SUMMARY COMPARISON")
    print("=" * 85)

    baseline = results["current_rev"]
    print(f"\n{'Method':<20} {'F1 vs base':>12} {'Coverage':>10} {'Latency vs base':>15}")
    print("-" * 60)

    for name, r in results.items():
        f1_diff = r["f1"] - baseline["f1"]
        latency_ratio = r["latency_ms"] / baseline["latency_ms"]
        print(f"{name:<20} {f1_diff:>+11.4f} {r['coverage']:>9.1%} {latency_ratio:>14.2f}x")


if __name__ == "__main__":
    benchmark()
