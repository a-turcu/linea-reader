#!/usr/bin/env python3
"""
Easy test script for interlinear alignment.

Usage:
    uv run test_aligner.py "Dutch text here"
    uv run test_aligner.py  # Interactive mode
"""

import sys
from aligner import InterlinearAligner


def main():
    """Run interactive or command-line alignment test."""

    print("=" * 60)
    print("Interlinear Alignment Test")
    print("Using Google Translate + SimAlign neural alignment")
    print("=" * 60)

    # Initialize aligner
    aligner = InterlinearAligner(src_lang='nl', tgt_lang='en', alignment_method='itermax')

    # Check if text provided as argument
    if len(sys.argv) > 1:
        # Use command-line argument
        text = ' '.join(sys.argv[1:])
        result = aligner.create_interlinear(text)
        aligner.print_interlinear(result)
    else:
        # Interactive mode
        print("\nInteractive mode - enter Dutch text (or 'quit' to exit)")
        print("-" * 60)

        while True:
            try:
                text = input("\nDutch text: ").strip()

                if text.lower() in ['quit', 'exit', 'q']:
                    print("Goodbye!")
                    break

                if not text:
                    print("Please enter some text.")
                    continue

                result = aligner.create_interlinear(text)
                aligner.print_interlinear(result)

            except KeyboardInterrupt:
                print("\n\nGoodbye!")
                break
            except Exception as e:
                print(f"\nError: {e}")
                print("Please try again.")


if __name__ == "__main__":
    main()
