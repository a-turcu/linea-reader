"""
Full-similarity-matrix analysis — run LaBSE locally and inspect the raw
similarity distribution for each source word.

Question: when a Dutch content word is "unaligned" in our pipeline, what does
its similarity distribution to every English word actually look like?

  - Is it a peaked distribution where argmax picks something sensible but the
    score happens to fall below fwd_threshold=0.85?
  - Or is it a nearly-flat distribution where every target is ~equally
    mediocre (meaning LaBSE genuinely has no semantic counterpart)?

The answer decides whether threshold-tuning can help at all.
"""

import warnings
warnings.filterwarnings('ignore')

import numpy as np
from simalign import SentenceAligner


np.set_printoptions(precision=2, suppress=True, linewidth=200)

ALIGNER = SentenceAligner(
    model='sentence-transformers/LaBSE',
    token_type='bpe',
    matching_methods='f',
    layer=6,           # production uses layer 6
    fwd_threshold=0.0, # disable threshold, we want the raw matrix
)


def tokenize(text: str):
    """Match the webapp's Unicode tokenizer — extract word-like runs."""
    import re
    return re.findall(r"[\w'-]+", text, flags=re.UNICODE)


CASES = [
    {
        'label': 'literal idiom — baseline perfect',
        'src': 'Toen Jan de koe bij de horens vatte werd alles duidelijk.',
        'tgt': 'When Jan took the bull by the horns, everything became clear.',
        'idiom_src_words': {'de', 'koe', 'bij', 'horens', 'vatte'},
    },
    {
        'label': 'figurative — content words unaligned in baseline',
        'src': 'Hij wilde meteen met de deur in huis vallen.',
        'tgt': 'He wanted to get straight to the point.',
        'idiom_src_words': {'met', 'deur', 'in', 'huis', 'vallen'},
    },
    {
        'label': 'figurative — content words unaligned in baseline',
        'src': 'Hij moest door de zure appel heen bijten.',
        'tgt': 'He had to bite the bullet.',
        'idiom_src_words': {'door', 'zure', 'appel', 'heen', 'bijten'},
    },
    {
        'label': 'plain sentence control',
        'src': 'De man liep naar het grote bruine huis aan de rivier.',
        'tgt': 'The man walked towards the large brown house by the river.',
        'idiom_src_words': set(),
    },
]


def analyze_row(sim_row, src_tok, tgt_tokens):
    """Per source word: return the row stats we care about."""
    sorted_idx = np.argsort(-sim_row)
    top3 = [(int(j), tgt_tokens[j], float(sim_row[j])) for j in sorted_idx[:3]]
    max_s = float(sim_row.max())
    min_s = float(sim_row.min())
    mean_s = float(sim_row.mean())
    std_s = float(sim_row.std())
    # gap between best and 2nd best
    gap = float(sim_row[sorted_idx[0]] - sim_row[sorted_idx[1]]) if len(sorted_idx) > 1 else 0.0
    # z-score of max vs rest
    rest = np.delete(sim_row, sorted_idx[0])
    z_max = (max_s - rest.mean()) / (rest.std() + 1e-9)
    return {
        'src': src_tok, 'top3': top3, 'max': max_s, 'min': min_s,
        'mean': mean_s, 'std': std_s, 'gap': gap, 'z_max': z_max,
    }


def run(case):
    print('\n' + '═' * 90)
    print(case['label'])
    print(f"SRC: {case['src']}")
    print(f"TGT: {case['tgt']}")
    src_tokens = tokenize(case['src'])
    tgt_tokens = tokenize(case['tgt'])

    _, sim = ALIGNER.get_word_aligns_with_scores(src_tokens, tgt_tokens)

    # Header for the matrix
    col_header = '         ' + ' '.join(f'{t[:6]:>7}' for t in tgt_tokens)
    print('\nFull similarity matrix:')
    print(col_header)
    for i, row in enumerate(sim):
        prefix = f'{src_tokens[i][:8]:>8}'
        row_str = ' '.join(f'{v:7.3f}' for v in row)
        marker = '  ←idiom' if src_tokens[i].lower() in case['idiom_src_words'] else ''
        print(f'{prefix} {row_str}{marker}')

    # Per-row summary
    print('\nPer source word — top-3 targets, max, 2nd-max gap, z-score of max vs rest:')
    print(f'  {"src":<10} {"max":>5} {"gap":>5} {"z_max":>6}  top-3')
    print(f'  {"-"*10} {"-"*5} {"-"*5} {"-"*6}  {"-"*45}')

    peaked_aligned, peaked_unaligned, flat_aligned, flat_unaligned = [], [], [], []

    for i, row in enumerate(sim):
        a = analyze_row(row, src_tokens[i], tgt_tokens)
        top3_str = '  '.join(f'{t[1][:7]}={t[2]:.2f}' for t in a['top3'])
        is_idiom = src_tokens[i].lower() in case['idiom_src_words']
        marker = '★' if is_idiom else ' '
        print(f'  {marker}{a["src"][:9]:<9} {a["max"]:.2f}  {a["gap"]:.3f} {a["z_max"]:+6.2f}  {top3_str}')

        # Categorize: peaked = gap > 0.03 or z_max > 1.5
        is_peaked = a['gap'] > 0.03 or a['z_max'] > 1.5
        if is_peaked and is_idiom:
            peaked_unaligned.append(a) if a['max'] < 0.85 else peaked_aligned.append(a)

    # Summary stats across the row
    print('\nDistribution stats per row (std dev is the key "flatness" indicator):')
    print(f'  {"src":<10} {"mean":>6} {"std":>6} {"range":>7}')
    for i, row in enumerate(sim):
        a = analyze_row(row, src_tokens[i], tgt_tokens)
        marker = '★' if src_tokens[i].lower() in case['idiom_src_words'] else ' '
        print(f'  {marker}{a["src"][:9]:<9} {a["mean"]:.3f}  {a["std"]:.3f}  {a["max"] - a["min"]:.3f}')


def main():
    print('=' * 90)
    print('Similarity distribution analysis — raw LaBSE matrices, layer 6')
    print('=' * 90)
    print('★ marks source tokens inside an idiom in the carrier sentence.')
    print('Production threshold is fwd_threshold=0.85 — everything below is unaligned.')
    for case in CASES:
        run(case)
    print('\n' + '=' * 90)


if __name__ == '__main__':
    main()
