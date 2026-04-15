"""
Evaluate the proposed gap-based alignment gate against the standard
score-threshold gate, using the gold alignment dataset.

Baseline gate:   keep fwd(i,j) iff sim[i,j] >= 0.85
Proposed gates:  keep fwd(i,j) iff  (shape condition holds)

For each gate we compute precision/recall/F1 against gold alignments, both
overall and restricted to source tokens inside a labeled expression (idiom).

Gold dataset: experiments/expression-detection/results/dataset-gold-translated.json
"""

import warnings
warnings.filterwarnings('ignore')

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import numpy as np
from simalign import SentenceAligner

np.set_printoptions(precision=3, suppress=True, linewidth=140)

GOLD_PATH = Path(
    '/home/alex/projects/reader/.worktrees/defaults/experiments/'
    'expression-detection/results/dataset-gold-translated.json'
)

print('Loading LaBSE (layer 6)...', flush=True)
ALIGNER = SentenceAligner(
    model='sentence-transformers/LaBSE',
    token_type='bpe',
    matching_methods='fr',
    layer=6,
    fwd_threshold=0.0,   # we apply our own gate
)
print('Loaded.', flush=True)


# ============================================================================
# Gates: each is a function(sim_matrix) -> set of (src_idx, tgt_idx) pairs
# ============================================================================

def gate_score_threshold(sim: np.ndarray, score: float) -> set:
    """Baseline: fwd argmax kept iff max score >= threshold. Plus unthresholded
    reverse (each target picks its best source). Matches simalign 'fr' with
    fwd_threshold=score."""
    pairs = set()
    m, n = sim.shape
    # fwd
    fwd_idx = sim.argmax(axis=1)
    for i in range(m):
        j = int(fwd_idx[i])
        if sim[i, j] >= score:
            pairs.add((i, j))
    # rev (always on, no threshold in baseline)
    rev_idx = sim.argmax(axis=0)
    for j in range(n):
        i = int(rev_idx[j])
        pairs.add((i, j))
    return pairs


def gate_gap_only(sim: np.ndarray, gap: float) -> set:
    """Proposed: fwd argmax kept iff (max - 2nd_max) >= gap. Same rev."""
    pairs = set()
    m, n = sim.shape
    fwd_idx = sim.argmax(axis=1)
    for i in range(m):
        j = int(fwd_idx[i])
        row = sim[i]
        if n >= 2:
            sorted_row = np.sort(row)[::-1]
            row_gap = float(sorted_row[0] - sorted_row[1])
        else:
            row_gap = 1.0
        if row_gap >= gap:
            pairs.add((i, j))
    rev_idx = sim.argmax(axis=0)
    for j in range(n):
        i = int(rev_idx[j])
        pairs.add((i, j))
    return pairs


def gate_gap_and_floor(sim: np.ndarray, gap: float, floor: float) -> set:
    """Keep fwd(i,j) iff gap >= G AND max >= floor. Keeps shape AND a minimum
    absolute similarity — rejects flat-but-high-max cases if any."""
    pairs = set()
    m, n = sim.shape
    fwd_idx = sim.argmax(axis=1)
    for i in range(m):
        j = int(fwd_idx[i])
        row = sim[i]
        if n < 2:
            row_gap = 1.0
        else:
            sorted_row = np.sort(row)[::-1]
            row_gap = float(sorted_row[0] - sorted_row[1])
        if row_gap >= gap and sim[i, j] >= floor:
            pairs.add((i, j))
    rev_idx = sim.argmax(axis=0)
    for j in range(n):
        i = int(rev_idx[j])
        pairs.add((i, j))
    return pairs


def gate_combined(sim: np.ndarray, high_score: float, low_score: float, gap: float) -> set:
    """Keep fwd(i,j) iff max >= high_score OR (max >= low_score AND gap >= G)."""
    pairs = set()
    m, n = sim.shape
    fwd_idx = sim.argmax(axis=1)
    for i in range(m):
        j = int(fwd_idx[i])
        row = sim[i]
        if n < 2:
            row_gap = 1.0
        else:
            sorted_row = np.sort(row)[::-1]
            row_gap = float(sorted_row[0] - sorted_row[1])
        max_s = float(sim[i, j])
        if max_s >= high_score or (max_s >= low_score and row_gap >= gap):
            pairs.add((i, j))
    rev_idx = sim.argmax(axis=0)
    for j in range(n):
        i = int(rev_idx[j])
        pairs.add((i, j))
    return pairs


# ============================================================================
# Evaluation
# ============================================================================

@dataclass
class EvalResult:
    tp: int = 0
    fp: int = 0
    fn: int = 0

    def precision(self) -> float:
        return self.tp / (self.tp + self.fp) if (self.tp + self.fp) > 0 else 0.0

    def recall(self) -> float:
        return self.tp / (self.tp + self.fn) if (self.tp + self.fn) > 0 else 0.0

    def f1(self) -> float:
        p, r = self.precision(), self.recall()
        return 2 * p * r / (p + r) if (p + r) > 0 else 0.0

    def add(self, other: 'EvalResult'):
        self.tp += other.tp; self.fp += other.fp; self.fn += other.fn


def evaluate_entry(
    entry: dict,
    sim: np.ndarray,
    gate: Callable[[np.ndarray], set],
) -> tuple[EvalResult, EvalResult]:
    """Return (overall, idiom-only) results for this entry."""
    gold = {tuple(p) for p in entry['alignments']}
    pred = gate(sim)

    idiom_src_idx = set()
    for expr in entry.get('expressions', []):
        for i in expr.get('indices', []):
            idiom_src_idx.add(i)

    overall = EvalResult()
    overall.tp = len(gold & pred)
    overall.fp = len(pred - gold)
    overall.fn = len(gold - pred)

    idiom = EvalResult()
    if idiom_src_idx:
        gold_idiom = {p for p in gold if p[0] in idiom_src_idx}
        pred_idiom = {p for p in pred if p[0] in idiom_src_idx}
        idiom.tp = len(gold_idiom & pred_idiom)
        idiom.fp = len(pred_idiom - gold_idiom)
        idiom.fn = len(gold_idiom - pred_idiom)

    return overall, idiom


def run_gate_over_dataset(
    data: list, sims: list, gate: Callable[[np.ndarray], set], gate_name: str,
) -> dict:
    """Return aggregate results per language + overall."""
    per_lang = {}
    overall = EvalResult()
    idiom_overall = EvalResult()
    for entry, sim in zip(data, sims):
        lang = entry.get('lang', '?')
        ov, idi = evaluate_entry(entry, sim, gate)
        per_lang.setdefault(lang, EvalResult()).add(ov)
        per_lang.setdefault(f'{lang}-idiom', EvalResult()).add(idi)
        overall.add(ov)
        idiom_overall.add(idi)
    return {
        'gate': gate_name,
        'overall': overall,
        'idiom_overall': idiom_overall,
        'per_lang': per_lang,
    }


def print_table(results: list):
    print(f'\n{"Gate":<40} {"P":>7} {"R":>7} {"F1":>7}   {"idiom P":>9} {"idiom R":>9} {"idiom F1":>9}')
    print('-' * 100)
    for r in results:
        ov, idi = r['overall'], r['idiom_overall']
        print(
            f'{r["gate"]:<40} '
            f'{ov.precision():7.3f} {ov.recall():7.3f} {ov.f1():7.3f}   '
            f'{idi.precision():9.3f} {idi.recall():9.3f} {idi.f1():9.3f}'
        )


def print_per_lang(result: dict):
    print(f'\nPer-language breakdown — {result["gate"]}')
    langs = sorted({k for k in result['per_lang'] if not k.endswith('-idiom')})
    print(f'  {"lang":<6} {"P":>7} {"R":>7} {"F1":>7}   {"idiom P":>9} {"idiom R":>9} {"idiom F1":>9}')
    for lang in langs:
        ov = result['per_lang'][lang]
        idi = result['per_lang'].get(f'{lang}-idiom', EvalResult())
        print(
            f'  {lang:<6} {ov.precision():7.3f} {ov.recall():7.3f} {ov.f1():7.3f}   '
            f'{idi.precision():9.3f} {idi.recall():9.3f} {idi.f1():9.3f}'
        )


# ============================================================================

def main():
    with GOLD_PATH.open() as f:
        data = json.load(f)

    print(f'Loaded {len(data)} gold entries.')
    print('Computing similarity matrices (one LaBSE pass per sentence)...', flush=True)
    sims = []
    for i, entry in enumerate(data):
        src_tokens = entry['tokens']
        tgt_tokens = entry['translationTokens']
        if not src_tokens or not tgt_tokens:
            sims.append(np.zeros((max(1, len(src_tokens)), max(1, len(tgt_tokens)))))
            continue
        _, sim = ALIGNER.get_word_aligns_with_scores(src_tokens, tgt_tokens)
        sims.append(sim)
        if (i + 1) % 25 == 0:
            print(f'  {i + 1}/{len(data)}', flush=True)
    print(f'  done ({len(sims)} matrices).', flush=True)

    # Sweep gap thresholds + compare baselines
    def fwd_only_score(s, th):
        """fwd argmax only, no reverse."""
        pairs = set()
        idx = s.argmax(axis=1)
        for i in range(s.shape[0]):
            j = int(idx[i])
            if s[i, j] >= th:
                pairs.add((i, j))
        return pairs

    def fwd_only_gap(s, g):
        """fwd argmax only, no reverse, gap gate."""
        pairs = set()
        idx = s.argmax(axis=1)
        for i in range(s.shape[0]):
            row = s[i]
            if s.shape[1] < 2:
                row_gap = 1.0
            else:
                sr = np.sort(row)[::-1]
                row_gap = float(sr[0] - sr[1])
            if row_gap >= g:
                pairs.add((i, int(idx[i])))
        return pairs

    def itermax_gate(s, th=0.0):
        """SimAlign's itermax matching."""
        m, n = s.shape
        if min(m, n) <= 2:
            fwd = np.eye(n)[s.argmax(axis=1)]
            bwd = np.eye(m)[s.argmax(axis=0)].T
            inter = fwd * bwd
            return {(i, j) for i in range(m) for j in range(n) if inter[i, j] > 0 and s[i, j] >= th}
        alpha = 0.9
        fwd = np.eye(n)[s.argmax(axis=1)]
        bwd = np.eye(m)[s.argmax(axis=0)].T
        inter = fwd * bwd
        for _ in range(2):
            mx = (1 - np.tile(inter.sum(1)[:, None], (1, n)).clip(0, 1))
            my = (1 - np.tile(inter.sum(0)[None, :], (m, 1)).clip(0, 1))
            mask = ((alpha * mx) + (alpha * my)).clip(0, 1)
            mzeros = 1 - (1 - mx) * (1 - my)
            if mx.sum() < 1 or my.sum() < 1:
                mask *= 0; mzeros *= 0
            new_sim = s * mask
            f2 = np.eye(n)[new_sim.argmax(axis=1)] * mzeros
            b2 = (np.eye(m)[new_sim.argmax(axis=0)].T) * mzeros
            new_inter = f2 * b2
            inter = inter + new_inter
        return {(i, j) for i in range(m) for j in range(n) if inter[i, j] > 0 and s[i, j] >= th}

    gates = [
        ('baseline fwd+rev: score >= 0.85',        lambda s: gate_score_threshold(s, 0.85)),
        ('fwd+rev score >= 0.80',                  lambda s: gate_score_threshold(s, 0.80)),
        ('fwd+rev score >= 0.75',                  lambda s: gate_score_threshold(s, 0.75)),
        ('fwd+rev gap >= 0.03',                    lambda s: gate_gap_only(s, 0.03)),
        ('fwd+rev gap >= 0.04',                    lambda s: gate_gap_only(s, 0.04)),
        ('fwd+rev gap >= 0.05',                    lambda s: gate_gap_only(s, 0.05)),
        ('fwd+rev combined 0.85 | (0.65 + gap 0.04)', lambda s: gate_combined(s, 0.85, 0.65, 0.04)),
        ('fwd+rev combined 0.80 | (0.65 + gap 0.03)', lambda s: gate_combined(s, 0.80, 0.65, 0.03)),
        ('fwd-only score >= 0.85',                 lambda s: fwd_only_score(s, 0.85)),
        ('fwd-only score >= 0.80',                 lambda s: fwd_only_score(s, 0.80)),
        ('fwd-only score >= 0.75',                 lambda s: fwd_only_score(s, 0.75)),
        ('fwd-only gap >= 0.03',                   lambda s: fwd_only_gap(s, 0.03)),
        ('fwd-only gap >= 0.04',                   lambda s: fwd_only_gap(s, 0.04)),
        ('fwd-only gap >= 0.05',                   lambda s: fwd_only_gap(s, 0.05)),
        ('itermax (no threshold)',                 lambda s: itermax_gate(s, 0.0)),
        ('itermax + score >= 0.70',                lambda s: itermax_gate(s, 0.70)),
        ('itermax + score >= 0.75',                lambda s: itermax_gate(s, 0.75)),
    ]

    results = [run_gate_over_dataset(data, sims, g, name) for name, g in gates]
    print_table(results)

    # Show per-language for baseline + best combined
    print_per_lang(results[0])  # current prod baseline
    # Find best overall F1 and best idiom F1
    best_overall = max(results, key=lambda r: r['overall'].f1())
    best_idiom = max(results, key=lambda r: r['idiom_overall'].f1())
    print(f"\nBest overall F1: {best_overall['gate']} → {best_overall['overall'].f1():.3f}")
    print(f"Best idiom F1:   {best_idiom['gate']} → {best_idiom['idiom_overall'].f1():.3f}")
    print_per_lang(best_overall)
    if best_idiom['gate'] != best_overall['gate']:
        print_per_lang(best_idiom)


if __name__ == '__main__':
    main()
