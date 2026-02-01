"""
LLM-based Combined Translation with Triplet Output

Uses GPT-OSS-120B (low reasoning) from Groq to generate both:
- Thought-for-thought (t4t): Natural, fluent translation
- Word-for-word (w4w): Literal translation preserving source word order

Preprocessing uses spaCy dependency parser for sentence splitting.
"""

import os
import sys
import json
import time
from dotenv import load_dotenv
import spacy
from groq import Groq

# Fix Windows console encoding for Unicode output
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8')

# Load environment variables from server/.env
load_dotenv(os.path.join(os.path.dirname(__file__), '..', 'server', '.env'))

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# Combined prompt for both t4t and w4w translations
TRIPLET_SYSTEM_PROMPT = """You are an expert translator for language learning. Given a list of sentences, provide both translation types for each:

1. **t4t (thought-for-thought)**: Natural, fluent, idiomatic translation
2. **w4w (word-for-word)**: Literal translation preserving the EXACT source word order

CRITICAL RULES:
- Preserve original punctuation in both translations when possible
- For w4w: Keep EXACT word order from the source, translate each word literally even if it sounds unnatural
- For t4t: Produce natural, idiomatic English that a native speaker would use
- Return ONLY valid JSON, no markdown formatting, no code blocks
- The number of output triplets MUST match the number of input sentences exactly

Output format (JSON only, no markdown):
{
  "translations": [
    {
      "original": "exact original sentence",
      "t4t": "natural fluent translation",
      "w4w": "literal word-for-word translation"
    }
  ]
}"""

TRIPLET_USER_TEMPLATE = """Translate the following {SOURCE_LANGUAGE} sentences to {TARGET_LANGUAGE}.
Provide both t4t (natural) and w4w (literal word-for-word) translations for each.

Sentences:
{SENTENCES}

Return JSON only."""


def load_spacy_model(lang: str = "nl"):
    """Load spaCy model for the given language."""
    model_map = {
        "nl": "nl_core_news_sm",
        "it": "it_core_news_sm",
        "en": "en_core_web_sm",
        "de": "de_core_news_sm",
        "fr": "fr_core_news_sm",
        "es": "es_core_news_sm",
    }
    model_name = model_map.get(lang, "en_core_web_sm")
    try:
        return spacy.load(model_name)
    except OSError:
        print(f"Model {model_name} not found. Install with: python -m spacy download {model_name}")
        raise


def spacy_split_sentences(text: str, nlp) -> list[str]:
    """
    Split text into sentences using spaCy's dependency parser.

    Args:
        text: Input text to split
        nlp: Loaded spaCy model

    Returns:
        List of sentences
    """
    # Process the text
    doc = nlp(text)

    # Extract sentences, preserving original text
    sentences = [sent.text.strip() for sent in doc.sents if sent.text.strip()]

    return sentences


# Model configurations
MODELS = {
    "gpt-oss-120b": {
        "id": "openai/gpt-oss-120b",
        "reasoning_effort": "low",
        "max_tokens": 8192,
    },
    "llama-3.3-70b": {
        "id": "llama-3.3-70b-versatile",
        "reasoning_effort": None,  # No reasoning params
        "max_tokens": 8192,
    },
}


def translate_triplets(
    sentences: list[str],
    model_key: str = "gpt-oss-120b",
    source_lang: str = "Dutch",
    target_lang: str = "English"
) -> dict:
    """
    Translate sentences using specified Groq model.
    Returns triplets with original, t4t, and w4w for each sentence.

    Args:
        sentences: List of sentences to translate
        model_key: Key for model config (gpt-oss-120b or llama-3.3-70b)
        source_lang: Source language name
        target_lang: Target language name

    Returns:
        Dictionary with translations array
    """
    if not groq_client:
        raise RuntimeError("Groq client not initialized. Check GROQ_API_KEY.")

    model_config = MODELS[model_key]

    # Format sentences as numbered list for clarity
    sentences_text = "\n".join(f"{i+1}. {s}" for i, s in enumerate(sentences))

    user_message = (TRIPLET_USER_TEMPLATE
        .replace("{SOURCE_LANGUAGE}", source_lang)
        .replace("{TARGET_LANGUAGE}", target_lang)
        .replace("{SENTENCES}", sentences_text))

    print(f"Calling {model_key} with {len(sentences)} sentences...")
    start_time = time.time()

    # Build API call params
    api_params = {
        "model": model_config["id"],
        "messages": [
            {"role": "system", "content": TRIPLET_SYSTEM_PROMPT},
            {"role": "user", "content": user_message}
        ],
        "max_completion_tokens": model_config["max_tokens"],
        "temperature": 0.1,
        "stream": False
    }

    # Add reasoning_effort only if model supports it
    if model_config["reasoning_effort"] is not None:
        api_params["reasoning_effort"] = model_config["reasoning_effort"]

    completion = groq_client.chat.completions.create(**api_params)

    elapsed = time.time() - start_time
    print(f"API call completed in {elapsed:.2f}s")

    content = completion.choices[0].message.content
    if not content:
        raise RuntimeError("Empty response from model")

    # Clean up response - remove markdown code blocks if present
    content = content.strip()
    if content.startswith("```json"):
        content = content[7:]
    if content.startswith("```"):
        content = content[3:]
    if content.endswith("```"):
        content = content[:-3]
    content = content.strip()

    # Parse JSON response
    try:
        result = json.loads(content)
    except json.JSONDecodeError as e:
        print(f"JSON parse error: {e}")
        print(f"Raw response:\n{content[:500]}...")
        raise

    return result, elapsed


def run_model(
    model_key: str,
    sentences: list[str],
    input_file: str,
    output_file: str
):
    """Run translation for a specific model and save results."""
    model_config = MODELS[model_key]

    print("=" * 70)
    print(f"TRANSLATION: {model_key}")
    print("=" * 70)

    result, api_time = translate_triplets(sentences, model_key, "Dutch", "English")
    print()

    # Validate result
    translations = result.get("translations", [])
    print(f"Received {len(translations)} triplets")

    if len(translations) != len(sentences):
        print(f"WARNING: Sentence count mismatch! Expected {len(sentences)}, got {len(translations)}")
    print()

    # Build output data
    output_data = {
        "metadata": {
            "input_file": input_file,
            "source_language": "Dutch",
            "target_language": "English",
            "model": model_config["id"],
            "reasoning_effort": model_config["reasoning_effort"],
            "sentence_count": len(sentences),
            "triplet_count": len(translations),
            "api_time_seconds": round(api_time, 2)
        },
        "translations": translations
    }

    # Save to JSON
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(output_data, f, indent=2, ensure_ascii=False)

    print(f"Results saved to: {output_file}")
    print()

    # Print sample triplets
    print("SAMPLE TRIPLETS (first 3)")
    print("-" * 40)
    for i, triplet in enumerate(translations[:3]):
        print(f"\n--- Sentence {i+1} ---")
        print(f"Original: {triplet.get('original', 'N/A')[:100]}...")
        print(f"T4T:      {triplet.get('t4t', 'N/A')[:100]}...")
        print(f"W4W:      {triplet.get('w4w', 'N/A')[:100]}...")

    print()
    return api_time, len(translations)


def main():
    """Main execution: process input file and generate triplet translations."""
    input_file = "input_no_titles.txt"

    # Read input
    print("=" * 70)
    print("LLM TRIPLET TRANSLATION TEST")
    print("=" * 70)
    print()

    with open(input_file, 'r', encoding='utf-8') as f:
        text = f.read()

    print(f"Input file: {input_file}")
    print(f"Text length: {len(text)} characters")
    print()

    # Load spaCy model
    print("Loading spaCy Dutch model...")
    nlp = load_spacy_model("nl")
    print("spaCy model loaded.")
    print()

    # Split into sentences using spaCy
    print("Splitting text into sentences with spaCy dependency parser...")
    sentences = spacy_split_sentences(text, nlp)
    print(f"Found {len(sentences)} sentences")
    print()

    # Run both models
    results = {}

    # Model 1: GPT-OSS-120B
    time1, count1 = run_model(
        "gpt-oss-120b",
        sentences,
        input_file,
        "triplet_results_gpt_oss_120b.json"
    )
    results["gpt-oss-120b"] = {"time": time1, "count": count1}

    # Model 2: Llama-3.3-70B
    time2, count2 = run_model(
        "llama-3.3-70b",
        sentences,
        input_file,
        "triplet_results_llama_70b.json"
    )
    results["llama-3.3-70b"] = {"time": time2, "count": count2}

    # Final summary
    print("=" * 70)
    print("FINAL SUMMARY")
    print("=" * 70)
    print(f"Total sentences: {len(sentences)}")
    print()
    for model_key, data in results.items():
        print(f"{model_key}:")
        print(f"  - Triplets: {data['count']}")
        print(f"  - Time:     {data['time']:.2f}s")
    print()
    print("Output files:")
    print("  - triplet_results_gpt_oss_120b.json")
    print("  - triplet_results_llama_70b.json")


if __name__ == "__main__":
    main()
