"""Verify and document the new best method."""

import json
import spacy
import numpy as np
from pathlib import Path
from typing import Set, Tuple

DATA_DIR = Path(__file__).parent / "data" / "multilang"
LANGUAGES = ["nl", "de", "it", "es", "fr"]
FUNCTION_DEPS = {"aux", "auxpass", "mark", "case", "det", "cc", "prep"}

print("Loading spaCy models...")
models = {
    "nl": spacy.load("nl_core_news_sm"),
    "de": spacy.load("de_core_news_sm"),
    "it": spacy.load("it_core_news_sm"),
    "es": spacy.load("es_core_news_sm"),
    "fr": spacy.load("fr_core_news_sm"),
    "en": spacy.load("en_core_web_sm"),
}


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


def fwd_boost_plus_selective_dep(sim_matrix, src_features, tgt_features,
                                  fwd_boost_val=0.02, dep_boost=0.05, gap_threshold=0.04):
    """THE NEW BEST METHOD."""
    m, n = sim_matrix.shape

    # Step 1: Forward boost
    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += fwd_boost_val

    # Step 2: Find strong anchors (mutual forward-reverse agreement)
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

    # Step 3: Selective dependency propagation for uncertain function words
    for j in range(n):
        tgt_feat = tgt_features[j]
        head_idx = tgt_feat["head_idx"]

        if not tgt_feat["is_function"]:
            continue
        if head_idx < 0 or head_idx not in strong_anchors:
            continue

        # Only propagate if current alignment is uncertain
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


# Find all changes
print("\nFinding changes between baseline, fwd_boost, and new method...\n")

all_changes = []
nlp_en = models["en"]

total_baseline = {"tp": 0, "fp": 0, "fn": 0}
total_fwd_boost = {"tp": 0, "fp": 0, "fn": 0}
total_new = {"tp": 0, "fp": 0, "fn": 0}

for lang in LANGUAGES:
    nlp_src = models[lang]
    sentences = load_matrices(lang)
    golden_data = load_golden(lang)

    for sent_idx, sent in enumerate(sentences):
        sim_matrix = np.array(sent["sim_matrix"])
        golden = get_golden_set(golden_data[sent_idx]["alignments"])
        src_tokens = golden_data[sent_idx]["src_tokens"]
        tgt_tokens = golden_data[sent_idx]["tgt_tokens"]

        src_features = get_token_features(nlp_src, src_tokens)
        tgt_features = get_token_features(nlp_en, tgt_tokens)

        baseline = current_rev(sim_matrix)
        with_fwd = fwd_boost(sim_matrix, 0.02)
        with_new = fwd_boost_plus_selective_dep(sim_matrix, src_features, tgt_features, 0.02, 0.05, 0.04)

        # Count metrics
        for method, result, totals in [("baseline", baseline, total_baseline),
                                        ("fwd_boost", with_fwd, total_fwd_boost),
                                        ("new", with_new, total_new)]:
            totals["tp"] += len(result & golden)
            totals["fp"] += len(result - golden)
            totals["fn"] += len(golden - result)

        # Track changes from fwd_boost to new method
        only_fwd = with_fwd - with_new
        only_new = with_new - with_fwd

        for i, j in only_fwd:
            all_changes.append({
                "type": "REMOVED",
                "lang": lang,
                "sent_idx": sent_idx,
                "src": src_tokens[i],
                "tgt": tgt_tokens[j],
                "correct": (i, j) in golden,
            })

        for i, j in only_new:
            all_changes.append({
                "type": "ADDED",
                "lang": lang,
                "sent_idx": sent_idx,
                "src": src_tokens[i],
                "tgt": tgt_tokens[j],
                "correct": (i, j) in golden,
            })


def f1(t):
    tp, fp, fn = t["tp"], t["fp"], t["fn"]
    if tp == 0:
        return 0
    precision = tp / (tp + fp)
    recall = tp / (tp + fn)
    return 2 * precision * recall / (precision + recall)


print("=" * 70)
print("FINAL COMPARISON")
print("=" * 70)
print(f"\n{'Method':<25} {'F1':>10} {'TP':>6} {'FP':>6} {'FN':>6}")
print("-" * 55)
print(f"{'current_rev (baseline)':<25} {f1(total_baseline):>10.4f} {total_baseline['tp']:>6} {total_baseline['fp']:>6} {total_baseline['fn']:>6}")
print(f"{'fwd_boost':<25} {f1(total_fwd_boost):>10.4f} {total_fwd_boost['tp']:>6} {total_fwd_boost['fp']:>6} {total_fwd_boost['fn']:>6}")
print(f"{'fwd_boost + sel_dep':<25} {f1(total_new):>10.4f} {total_new['tp']:>6} {total_new['fp']:>6} {total_new['fn']:>6}")

# Changes from fwd_boost to new method
added = [c for c in all_changes if c["type"] == "ADDED"]
removed = [c for c in all_changes if c["type"] == "REMOVED"]

print(f"\n\nChanges from fwd_boost to new method:")
print(f"  Added: {len(added)} ({sum(1 for c in added if c['correct'])} correct, {sum(1 for c in added if not c['correct'])} wrong)")
print(f"  Removed: {len(removed)} ({sum(1 for c in removed if c['correct'])} correct, {sum(1 for c in removed if not c['correct'])} wrong)")

if added:
    print("\nADDED alignments:")
    for c in added:
        status = "CORRECT" if c["correct"] else "WRONG"
        print(f"  [{c['lang']}:{c['sent_idx']}] {c['src']} -> {c['tgt']} ({status})")

if removed:
    print("\nREMOVED alignments:")
    for c in removed:
        status = "was CORRECT" if c["correct"] else "was WRONG"
        print(f"  [{c['lang']}:{c['sent_idx']}] {c['src']} -> {c['tgt']} ({status})")
