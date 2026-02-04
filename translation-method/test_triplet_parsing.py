"""
Test script to debug triplet translation parsing.
"""

import os
import sys
import re
from dotenv import load_dotenv
import spacy
from groq import Groq

# Load environment variables from server/.env
load_dotenv(os.path.join(os.path.dirname(__file__), '..', 'server', '.env'))

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

TRIPLET_SYSTEM_PROMPT = """You are an expert translator for language learning. Given numbered sentences, provide both translation types for each.

Translation types:
- T (thought-for-thought): Natural, fluent, idiomatic translation
- W (word-for-word): Literal translation preserving EXACT source word order

RULES:
- Preserve original punctuation in both translations
- For W: Keep EXACT word order from source, translate each word literally even if unnatural
- For T: Produce natural, idiomatic English
- Output MUST have same number of entries as input sentences
- Use the EXACT format shown below, no JSON, no markdown

Output format (use this exact structure):
1.
T: [natural translation]
W: [word-for-word translation]

2.
T: [natural translation]
W: [word-for-word translation]"""

TRIPLET_USER_TEMPLATE = """Translate these {SOURCE_LANGUAGE} sentences to {TARGET_LANGUAGE}:

{SENTENCES}

Provide T and W for each sentence using the numbered format."""


def load_spacy_model(lang: str = "nl"):
    model_map = {
        "nl": "nl_core_news_sm",
        "it": "it_core_news_sm",
        "en": "en_core_web_sm",
    }
    model_name = model_map.get(lang, "en_core_web_sm")
    return spacy.load(model_name)


def split_sentences(text: str, nlp) -> list[str]:
    paragraphs = [p.strip() for p in text.split('\n\n') if p.strip()]
    sentences = []
    for para in paragraphs:
        doc = nlp(para)
        para_sentences = [sent.text.strip() for sent in doc.sents if sent.text.strip()]
        sentences.extend(para_sentences)
    return sentences


def parse_triplet_response(content: str, expected_count: int) -> list[dict]:
    """Parse the numbered triplet format from LLM response."""
    triplets = {}

    # Pattern to match numbered blocks with T: and W: format
    # Using [^\n]* to ensure we don't cross line boundaries
    block_pattern = re.compile(
        r'^(\d+)[.):]\s*\n'
        r'T:\s*([^\n]*)\n'
        r'W:\s*([^\n]*)',
        re.MULTILINE
    )

    matches = block_pattern.findall(content)
    print(f"\n[DEBUG] Primary pattern found {len(matches)} matches")

    if matches:
        for match in matches:
            idx = int(match[0]) - 1
            t4t = match[1].strip()
            w4w = match[2].strip()
            triplets[idx] = {"t4t": t4t, "w4w": w4w}
    else:
        # Fallback parsing
        print("[DEBUG] Using fallback parsing...")
        blocks = re.split(r'\n(?=\d+[.):]\s)', content)

        for block in blocks:
            block = block.strip()
            if not block:
                continue

            num_match = re.match(r'^(\d+)[.):]\s*', block)
            if not num_match:
                continue

            idx = int(num_match.group(1)) - 1

            t_match = re.search(r'^T:\s*(.+?)(?:\n|$)', block, re.MULTILINE)
            t4t = t_match.group(1).strip() if t_match else ""

            w_match = re.search(r'^W:\s*(.+?)(?:\n|$)', block, re.MULTILINE)
            w4w = w_match.group(1).strip() if w_match else ""

            if t4t or w4w:
                triplets[idx] = {"t4t": t4t, "w4w": w4w}

    # Check which indices are missing
    missing = [i+1 for i in range(expected_count) if i not in triplets]
    if missing:
        print(f"[DEBUG] Missing indices: {missing}")

    # Convert to list
    result = []
    for i in range(expected_count):
        if i in triplets:
            result.append(triplets[i])
        else:
            result.append({"t4t": "", "w4w": ""})

    return result


def translate_triplets(sentences: list[str]) -> str:
    """Call Groq and return raw response."""
    sentences_text = "\n".join(f"{i+1}. {s}" for i, s in enumerate(sentences))

    user_message = (TRIPLET_USER_TEMPLATE
        .replace("{SOURCE_LANGUAGE}", "Dutch")
        .replace("{TARGET_LANGUAGE}", "English")
        .replace("{SENTENCES}", sentences_text))

    print(f"Calling Llama 3.3-70B with {len(sentences)} sentences...")

    completion = groq_client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[
            {"role": "system", "content": TRIPLET_SYSTEM_PROMPT},
            {"role": "user", "content": user_message}
        ],
        max_completion_tokens=8192,
        temperature=0.1,
        stream=False
    )

    return completion.choices[0].message.content


def main():
    input_file = os.path.join(os.path.dirname(__file__), "input_no_titles.txt")

    with open(input_file, 'r', encoding='utf-8') as f:
        text = f.read()

    print(f"Input file: {input_file}")
    print(f"Text length: {len(text)} characters")

    # Load spaCy and split
    print("\nLoading spaCy Dutch model...")
    nlp = load_spacy_model("nl")

    sentences = split_sentences(text, nlp)
    print(f"Found {len(sentences)} sentences")

    # Get LLM response
    print("\n" + "="*70)
    raw_response = translate_triplets(sentences)
    print("="*70)

    # Save raw response for inspection
    response_file = os.path.join(os.path.dirname(__file__), "raw_response.txt")
    with open(response_file, 'w', encoding='utf-8') as f:
        f.write(raw_response)
    print(f"\nRaw response saved to: {response_file}")

    # Show first part of response
    print("\n" + "="*70)
    print("RAW RESPONSE (first 2000 chars):")
    print("="*70)
    print(raw_response[:2000])
    print("\n...")

    # Parse and check
    print("\n" + "="*70)
    print("PARSING RESULTS:")
    print("="*70)
    triplets = parse_triplet_response(raw_response, len(sentences))

    # Show some results
    print(f"\nParsed {len(triplets)} triplets")

    successful = sum(1 for t in triplets if t["t4t"] and t["w4w"])
    print(f"Successful parses: {successful}/{len(sentences)}")

    # Show a few examples
    print("\n" + "-"*40)
    print("SAMPLE TRIPLETS (first 5 with content):")
    shown = 0
    for i, triplet in enumerate(triplets):
        if triplet["t4t"] and shown < 5:
            print(f"\n{i+1}.")
            print(f"  Original: {sentences[i][:80]}...")
            print(f"  t4t: {triplet['t4t'][:80]}...")
            print(f"  w4w: {triplet['w4w'][:80]}...")
            shown += 1


if __name__ == "__main__":
    main()
