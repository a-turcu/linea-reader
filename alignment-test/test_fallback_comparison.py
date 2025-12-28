"""
Compare different fallback strategies for rev alignment.

Matching Methods Explained:
============================

1. INTER (Intersection) - Most Conservative
   - Only keeps alignments where BOTH forward AND backward agree
   - Source word A picks target B, AND target B picks source A
   - High precision, low recall
   - ~50-70% coverage

2. FWD (Forward) - Source-driven
   - Each source word picks its BEST target (highest similarity)
   - Every source word gets exactly one alignment
   - 100% source coverage, but quality varies
   - Problem: Forces alignment even when similarity is low

3. REV (Reverse) - Target-driven
   - Each target word picks its BEST source (highest similarity)
   - Multiple source words can map to same target
   - Good quality but incomplete source coverage
   - ~60-90% coverage depending on compression

4. ITERMAX - Balanced Expansion
   - Starts with inter (high confidence alignments)
   - Iteratively adds alignments using entropy-based scoring
   - Only adds if uncertainty is low (high confidence)
   - ~80-95% coverage with maintained quality
   - Best of both worlds: coverage + quality

5. MWMF (Max Weight Matching) - Optimization
   - Bipartite graph matching algorithm
   - Creates one-to-one alignments maximizing total similarity
   - Each word aligns to AT MOST one word (or none)
   - Won't force bad alignments like fwd does
   - ~60-90% coverage

Fallback Strategy Options:
===========================

Option A: rev + fwd (current)
  - Pro: 100% coverage guaranteed
  - Con: fwd is "too aggressive" - forces poor quality alignments

Option B: rev + itermax
  - Pro: itermax only adds high-confidence alignments
  - Pro: Better quality than fwd fallback
  - Con: May still leave some words unaligned (~5-10%)

Option C: rev + mwmf
  - Pro: mwmf avoids forcing bad alignments
  - Pro: Creates clean one-to-one mappings
  - Con: More conservative, may leave more unaligned

Option D: rev + itermax + fwd (three-tier)
  - Pro: Best quality with complete coverage
  - Pro: Can mark alignments by confidence (rev > itermax > fwd)
  - Con: More complex
"""

from simalign import SentenceAligner


def compare_fallback_strategies(aligner, src_sentence, trg_sentence, name=""):
    """Compare different fallback strategies for rev alignment."""

    if name:
        print(f"\n{'='*80}")
        print(f"TEST: {name}")
        print('='*80)

    print(f"NL: {' '.join(src_sentence)}")
    print(f"EN: {' '.join(trg_sentence)}")

    # Get all alignment methods
    alignments = aligner.get_word_aligns(src_sentence, trg_sentence)

    # Show coverage for each method
    print(f"\n{'Method':<12} {'Alignments':<12} {'Src Coverage':<15} {'Quality'}")
    print('-'*80)

    for method_name in ['inter', 'rev', 'fwd', 'itermax', 'mwmf']:
        if method_name not in alignments:
            continue
        aligned_sources = {s for s, t in alignments[method_name]}
        coverage = len(aligned_sources) / len(src_sentence) * 100

        quality = ""
        if method_name == 'inter':
            quality = "Highest (but sparse)"
        elif method_name == 'rev':
            quality = "High"
        elif method_name == 'fwd':
            quality = "Variable (forces all)"
        elif method_name == 'itermax':
            quality = "High (selective expansion)"
        elif method_name == 'mwmf':
            quality = "High (optimized 1:1)"

        print(f"{method_name:<12} {len(alignments[method_name]):<12} "
              f"{len(aligned_sources)}/{len(src_sentence)} ({coverage:>5.1f}%)  {quality}")

    # Test different fallback strategies
    print(f"\n{'Strategy':<30} {'Coverage':<12} {'Rev':<6} {'Fallback 1':<12} {'Fallback 2':<12}")
    print('-'*80)

    strategies = {
        'rev only': ['rev'],
        'rev + fwd': ['rev', 'fwd'],
        'rev + itermax': ['rev', 'itermax'],
        'rev + mwmf': ['rev', 'mwmf'],
        'rev + itermax + fwd': ['rev', 'itermax', 'fwd'],
    }

    for strategy_name, methods in strategies.items():
        aligned_sources = set()
        counts = [0] * len(methods)

        for i, method in enumerate(methods):
            if method in alignments:
                for src, trg in alignments[method]:
                    if src not in aligned_sources:
                        aligned_sources.add(src)
                        counts[i] += 1

        coverage = len(aligned_sources) / len(src_sentence) * 100

        count_strs = [f"{counts[i]}" if i < len(counts) else "" for i in range(3)]
        print(f"{strategy_name:<30} {len(aligned_sources)}/{len(src_sentence)} ({coverage:>5.1f}%)  "
              f"{count_strs[0]:<6} {count_strs[1] if len(count_strs) > 1 else '':<12} "
              f"{count_strs[2] if len(count_strs) > 2 else '':<12}")

    # Show which words would need fallback
    rev_sources = {s for s, t in alignments.get('rev', [])}
    unaligned = set(range(len(src_sentence))) - rev_sources

    if unaligned:
        print(f"\nWords unaligned by rev (need fallback):")
        for idx in sorted(unaligned):
            print(f"  [{idx:2d}] {src_sentence[idx]}")

            # Show what each fallback would pick
            for method in ['fwd', 'itermax', 'mwmf']:
                if method in alignments:
                    method_lookup = {s: t for s, t in alignments[method]}
                    if idx in method_lookup:
                        trg_idx = method_lookup[idx]
                        print(f"       {method:8s} -> [{trg_idx:2d}] {trg_sentence[trg_idx]}")


def main():
    print("#"*80)
    print("# FALLBACK STRATEGY COMPARISON")
    print("#"*80)

    # Initialize aligner with all methods
    aligner = SentenceAligner(model="setu4993/LaBSE", token_type="bpe",
                              matching_methods="ifrm")

    # Test 1: Long sentence (works well with rev)
    compare_fallback_strategies(
        aligner,
        ["Lang", "leek", "Ajax", "als", "een", "gewond", "dier", "richting",
         "de", "Klassieker", "te", "strompelen", "waar", "een", "hongerig",
         "Feyenoord", "op", "ze", "stond", "te", "wachten"],
        ["For", "a", "long", "time", "Ajax", "seemed", "to", "be", "stumbling",
         "like", "a", "wounded", "animal", "towards", "the", "Classic", "where", "a",
         "hungry", "Feyenoord", "was", "waiting", "for", "them"],
        "Long sentence (Ajax/Feyenoord)"
    )

    # Test 2: Compressed sentence (many words need fallback)
    compare_fallback_strategies(
        aligner,
        ["Na", "een", "uiterst", "voorzichtige", "en", "nerveuze", "eerste",
         "helft", "besloot", "de", "trainer", "uiteindelijk", "om",
         "tactisch", "in", "te", "grijpen"],
        ["After", "a", "nervous", "first", "half", "the", "coach",
         "finally", "changed", "tactics"],
        "Compressed sentence (coach/tactics)"
    )

    # Test 3: Separable verb
    compare_fallback_strategies(
        aligner,
        ["Ik", "bel", "je", "morgen", "op"],
        ["I", "will", "call", "you", "tomorrow"],
        "Separable verb (opbellen)"
    )

    # Test 4: Inverted word order
    compare_fallback_strategies(
        aligner,
        ["Gisteren", "heb", "ik", "een", "boek", "gelezen"],
        ["Yesterday", "I", "read", "a", "book"],
        "Inverted word order"
    )


if __name__ == "__main__":
    main()
