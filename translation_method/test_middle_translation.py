"""
Middle-Ground Translation Experiment

Tests three translation variants that balance quality and alignability:
- M1: Structure-Preserving (keep content word order)
- M2: Word-Count Matching (same word count ±1)
- M3: Combined (both structure and count constraints)

Uses Groq Llama 3.3-70B to generate translations.
Loads test sentences from alignment-method/data/multilang/{lang}_en.json.
"""

import os
import sys
import json
import time
from pathlib import Path
from dotenv import load_dotenv
from groq import Groq

# Fix Windows console encoding
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8')

# Load environment variables from server/.env
load_dotenv(Path(__file__).parent.parent / "server" / ".env")

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# Data directory
DATA_DIR = Path(__file__).parent.parent / "alignment-method" / "data" / "multilang"
OUTPUT_DIR = Path(__file__).parent / "middle_translations"

# Language configurations
LANGUAGES = {
    "nl": "Dutch",
    "de": "German",
    "it": "Italian",
    "es": "Spanish",
    "fr": "French",
}

# Prompt variants
PROMPTS = {
    "M1": {
        "name": "Structure-Preserving",
        "system": """You are a translator. Translate each sentence keeping the main content words (nouns, verbs, adjectives) in the same relative order as the source.

Rules:
- Keep nouns, verbs, and adjectives in same position as source
- Function words (the, a, to, is) can move as needed for grammar
- Result must be grammatical English
- Do NOT add idioms, paraphrases, or explanations

Output format: One translation per line, numbered.
1. [translation]
2. [translation]
...""",
        "example": 'Example (Dutch → English):\n"Ik eet brood" → "I eat bread" (not "I\'m having some bread")',
    },
    "M2": {
        "name": "Word-Count Matching",
        "system": """Translate each sentence using the SAME number of words as the source (±1 word).

Rules:
- Translation must have same word count as input (±1)
- Must be grammatical English
- Prioritize literal meaning over idiomatic expressions
- Do NOT add extra words or combine concepts

Output format: One translation per line, numbered.
1. [translation]
2. [translation]
...""",
        "example": 'Example:\n"Ik eet brood" (3 words) → "I eat bread" (3 words)\n"Hij gaat naar huis" (4 words) → "He goes to home" (4 words)',
    },
    "M3": {
        "name": "Combined Constraints",
        "system": """Translate keeping both:
1. Same relative order of content words (nouns, verbs, adjectives)
2. Same number of words as source (±1)

Rules:
- Content words stay in order
- Word count must match (±1)
- Must be grammatical English
- Function words can adjust for grammar

Output format: One translation per line, numbered.
1. [translation]
2. [translation]
...""",
        "example": 'Example:\n"De man eet brood" (4 words) → "The man eats bread" (4 words, same order)',
    },
}


def load_golden_data(lang: str) -> list[dict]:
    """Load golden sentence data for a language."""
    file_path = DATA_DIR / f"{lang}_en.json"
    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data["sentences"]


def build_user_message(sentences: list[str], lang_name: str, example: str) -> str:
    """Build user message with sentences to translate."""
    sentences_text = "\n".join(f"{i+1}. {s}" for i, s in enumerate(sentences))
    return f"""{example}

Translate the following {lang_name} sentences to English:

{sentences_text}

Return ONLY numbered translations, one per line."""


def translate_middle(
    sentences: list[str],
    variant: str,
    lang: str,
) -> tuple[list[str], float]:
    """
    Generate middle-ground translations using Groq.

    Returns:
        Tuple of (translations list, api_time_seconds)
    """
    if not groq_client:
        raise RuntimeError("Groq client not initialized. Check GROQ_API_KEY.")

    prompt_config = PROMPTS[variant]
    lang_name = LANGUAGES[lang]

    user_message = build_user_message(sentences, lang_name, prompt_config["example"])

    print(f"  Calling Llama 3.3-70B ({variant}: {prompt_config['name']})...")
    start_time = time.time()

    completion = groq_client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[
            {"role": "system", "content": prompt_config["system"]},
            {"role": "user", "content": user_message}
        ],
        max_completion_tokens=4096,
        temperature=0.1,
        stream=False
    )

    elapsed = time.time() - start_time

    content = completion.choices[0].message.content
    if not content:
        raise RuntimeError("Empty response from model")

    # Parse numbered response
    translations = parse_numbered_response(content, len(sentences))

    return translations, elapsed


def parse_numbered_response(content: str, expected_count: int) -> list[str]:
    """Parse numbered translation response."""
    lines = content.strip().split("\n")
    translations = []

    for line in lines:
        line = line.strip()
        if not line:
            continue

        # Match "1. translation" or "1) translation" patterns
        import re
        match = re.match(r'^(\d+)[.)\s]+(.+)$', line)
        if match:
            translations.append(match.group(2).strip())

    if len(translations) != expected_count:
        print(f"  WARNING: Expected {expected_count} translations, got {len(translations)}")
        print(f"  Raw response:\n{content[:500]}...")

    return translations


def tokenize(text: str) -> list[str]:
    """Simple word tokenization."""
    import re
    return re.findall(r"[\w'-]+", text)


def run_experiment(variant: str, lang: str) -> dict:
    """Run translation experiment for one variant and language."""
    print(f"\n{'='*60}")
    print(f"Variant: {variant} ({PROMPTS[variant]['name']})")
    print(f"Language: {lang.upper()} → EN")
    print(f"{'='*60}")

    # Load golden data
    golden_data = load_golden_data(lang)
    sentences = [s["source"] for s in golden_data]
    print(f"Loaded {len(sentences)} sentences")

    # Generate translations
    translations, api_time = translate_middle(sentences, variant, lang)
    print(f"  API time: {api_time:.2f}s")

    # Build output data
    results = []
    for i, (sent, trans) in enumerate(zip(golden_data, translations)):
        results.append({
            "id": sent["id"],
            "source": sent["source"],
            "src_tokens": sent["src_tokens"],
            "original_t4t": sent["translation"],
            "middle_translation": trans,
            "middle_tokens": tokenize(trans),
            "golden_alignments": sent["alignments"],
        })

    output = {
        "metadata": {
            "variant": variant,
            "variant_name": PROMPTS[variant]["name"],
            "lang": lang,
            "target_lang": "en",
            "model": "llama-3.3-70b-versatile",
            "api_time_seconds": round(api_time, 2),
            "sentence_count": len(sentences),
        },
        "sentences": results,
    }

    # Show sample
    print("\n  Sample translations:")
    for i in range(min(3, len(results))):
        r = results[i]
        print(f"    [{i}] {r['source'][:40]}...")
        print(f"        T4T: {r['original_t4t'][:40]}...")
        print(f"        {variant}: {r['middle_translation'][:40]}...")

    return output


def save_results(results: dict, variant: str, lang: str):
    """Save translation results to JSON."""
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    output_path = OUTPUT_DIR / f"middle_{variant}_{lang}_en.json"

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)

    print(f"  Saved to: {output_path}")
    return output_path


def main():
    """Run middle translation experiments."""
    import argparse

    parser = argparse.ArgumentParser(description="Generate middle-ground translations")
    parser.add_argument(
        "--variant",
        type=str,
        default="all",
        choices=["M1", "M2", "M3", "all"],
        help="Translation variant to test"
    )
    parser.add_argument(
        "--lang",
        type=str,
        default="all",
        choices=list(LANGUAGES.keys()) + ["all"],
        help="Source language"
    )
    args = parser.parse_args()

    # Determine variants and languages to process
    variants = ["M1", "M2", "M3"] if args.variant == "all" else [args.variant]
    langs = list(LANGUAGES.keys()) if args.lang == "all" else [args.lang]

    print("=" * 70)
    print("MIDDLE-GROUND TRANSLATION EXPERIMENT")
    print("=" * 70)
    print(f"Variants: {', '.join(variants)}")
    print(f"Languages: {', '.join(l.upper() for l in langs)}")

    output_files = []

    for variant in variants:
        for lang in langs:
            try:
                results = run_experiment(variant, lang)
                output_path = save_results(results, variant, lang)
                output_files.append(output_path)
            except Exception as e:
                print(f"  ERROR: {e}")
                continue

    # Summary
    print("\n" + "=" * 70)
    print("SUMMARY")
    print("=" * 70)
    print(f"Generated {len(output_files)} translation files:")
    for path in output_files:
        print(f"  - {path.name}")


if __name__ == "__main__":
    main()
