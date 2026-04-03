"""
Unit tests for the learner-weighted alignment evaluation framework.

Usage:
    cd server
    uv run python ../experiments/simalign/test_evaluate_alignments.py
"""

import sys
from pathlib import Path

# Add parent to path so we can import the module
sys.path.insert(0, str(Path(__file__).parent))

from evaluate_alignments import compute_harm_score, ERROR_WEIGHTS


def test_harm_score_all_correct():
    """All alignments correct -> harm score = 0."""
    classifications = [
        {"pairs": [{"src": 0, "tgt": 0, "class": "CORRECT"},
                    {"src": 1, "tgt": 1, "class": "CORRECT"}],
         "missing": []}
    ]
    result = compute_harm_score(classifications)
    assert result["harm_score"] == 0.0
    assert result["correct"] == 2
    assert result["total_pairs"] == 2
    assert result["accuracy"] == 1.0
    print("  PASS: all correct -> harm_score = 0")


def test_harm_score_single_content_fp():
    """One content-word FP among 10 correct -> harm_score = 10/11."""
    pairs = [{"src": i, "tgt": i, "class": "CORRECT"} for i in range(10)]
    pairs.append({"src": 10, "tgt": 10, "class": "CONTENT_FP"})
    classifications = [{"pairs": pairs, "missing": []}]
    result = compute_harm_score(classifications)
    expected = ERROR_WEIGHTS["CONTENT_FP"] / 11  # 10/11 ≈ 0.909
    assert abs(result["harm_score"] - round(expected, 4)) < 0.001
    assert result["error_counts"]["CONTENT_FP"] == 1
    print(f"  PASS: 1 CONTENT_FP in 11 pairs -> harm_score = {result['harm_score']}")


def test_harm_score_with_missing():
    """Missing alignments (FN) contribute to harm but don't increase total_pairs."""
    classifications = [
        {"pairs": [{"src": 0, "tgt": 0, "class": "CORRECT"}],
         "missing": [{"token": "eten", "idx": 2, "side": "src", "class": "CONTENT_FN"}]}
    ]
    result = compute_harm_score(classifications)
    # harm = (3 * 1) / 1 = 3.0 (CONTENT_FN weight=3, 1 total pair)
    assert result["harm_score"] == 3.0
    assert result["error_counts"]["CONTENT_FN"] == 1
    assert result["total_pairs"] == 1
    print(f"  PASS: 1 CONTENT_FN missing -> harm_score = {result['harm_score']}")


def test_harm_score_zero_pairs():
    """Zero alignment pairs -> harm_score = 0 (no division by zero)."""
    classifications = [{"pairs": [], "missing": []}]
    result = compute_harm_score(classifications)
    assert result["harm_score"] == 0.0
    assert result["total_pairs"] == 0
    print("  PASS: zero pairs -> harm_score = 0 (no crash)")


def test_harm_score_mixed_errors():
    """Mix of error types produces correct weighted sum."""
    classifications = [{
        "pairs": [
            {"src": 0, "tgt": 0, "class": "CORRECT"},
            {"src": 1, "tgt": 1, "class": "CONTENT_FP"},
            {"src": 2, "tgt": 2, "class": "FUNCTION_FP"},
            {"src": 3, "tgt": 3, "class": "CORRECT"},
        ],
        "missing": [
            {"token": "huis", "idx": 4, "side": "src", "class": "CONTENT_FN"},
        ]
    }]
    result = compute_harm_score(classifications)
    # weighted_sum = 10*1 + 2*1 + 3*1 = 15
    # harm = 15 / 4 (total pairs) = 3.75
    assert result["weighted_sum"] == 15
    assert result["harm_score"] == 3.75
    assert result["correct"] == 2
    assert result["accuracy"] == 0.5
    print(f"  PASS: mixed errors -> harm_score = {result['harm_score']}, weighted_sum = {result['weighted_sum']}")


def test_harm_score_multiple_sentences():
    """Aggregation across multiple sentences."""
    classifications = [
        {"pairs": [{"src": 0, "tgt": 0, "class": "CORRECT"},
                    {"src": 1, "tgt": 1, "class": "CORRECT"}],
         "missing": []},
        {"pairs": [{"src": 0, "tgt": 0, "class": "CONTENT_FP"}],
         "missing": []},
    ]
    result = compute_harm_score(classifications)
    # 2 correct + 1 CONTENT_FP = 3 total pairs, weighted_sum = 10
    assert result["total_pairs"] == 3
    assert result["correct"] == 2
    assert result["weighted_sum"] == 10
    expected = round(10 / 3, 4)
    assert abs(result["harm_score"] - expected) < 0.001
    print(f"  PASS: 2 sentences aggregated -> harm_score = {result['harm_score']}")


def test_harm_score_unknown_class_treated_as_correct():
    """Unknown classification class doesn't crash, treated as neither correct nor error."""
    classifications = [{
        "pairs": [{"src": 0, "tgt": 0, "class": "UNKNOWN_TYPE"}],
        "missing": []
    }]
    result = compute_harm_score(classifications)
    assert result["total_pairs"] == 1
    assert result["correct"] == 0  # Not CORRECT
    assert result["harm_score"] == 0.0  # Not in ERROR_WEIGHTS either
    print("  PASS: unknown class -> no crash, 0 harm")


if __name__ == "__main__":
    print("Running evaluate_alignments unit tests...\n")
    test_harm_score_all_correct()
    test_harm_score_single_content_fp()
    test_harm_score_with_missing()
    test_harm_score_zero_pairs()
    test_harm_score_mixed_errors()
    test_harm_score_multiple_sentences()
    test_harm_score_unknown_class_treated_as_correct()
    print(f"\nAll tests passed!")
