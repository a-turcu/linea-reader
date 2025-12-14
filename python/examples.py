#!/usr/bin/env python3
"""
Examples demonstrating different test cases for the aligner.

Usage:
    uv run examples.py
"""

from aligner import InterlinearAligner


def run_examples():
    """Run a series of test examples."""

    print("=" * 60)
    print("Interlinear Alignment Examples")
    print("=" * 60)

    # Initialize aligner
    aligner = InterlinearAligner(src_lang='nl', tgt_lang='en')

    # Test cases from CLAUDE.md
    examples = [
        "Ik eet brood",  # Simple subject-verb-object
        "Ik kom morgen terug",  # Compound verb
        "Ik heb geen idee",  # Multi-word expression
        "Ik wil een boterham eten.",  # Original example
        "De kat slaapt op de bank.",  # Simple sentence with preposition
        "Hij heeft het boek gisteren gelezen.",  # More complex verb tense
    ]

    for i, example in enumerate(examples, 1):
        print(f"\n{'=' * 60}")
        print(f"Example {i}/{len(examples)}")
        print(f"{'=' * 60}")

        result = aligner.create_interlinear(example)
        aligner.print_interlinear(result)

        if i < len(examples):
            input("\nPress Enter for next example...")


if __name__ == "__main__":
    run_examples()
