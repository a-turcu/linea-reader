"""
Test script to replicate Chrome extension translation functionality
Tests both Azure (thought-for-thought) and Groq (word-for-word) translations
"""

import httpx
import re
import time
import asyncio
from typing import List, Dict, Tuple
import json


# Server configuration
SERVER_URL = "http://localhost:8000"

# Translation prompts (from extension/prompts/wordOnlyTranslationPrompt.js)
WORD_ONLY_SYSTEM_PROMPT = """You are an expert translator specializing in literal word-for-word translations for language learning.

Your task is to provide a LITERAL word-for-word translation that maintains the exact word order of the source sentence.

IMPORTANT RULES:
1. Translate each source word directly into its target language equivalent
2. Keep the EXACT same word order as the original sentence
3. Do NOT reorder words to make grammatically correct target language
4. Do NOT use idiomatic expressions - translate literally
5. The result should sound unnatural in the target language but show the structure of the source language
6. PRESERVE ALL quotation marks, punctuation, and paragraph structure exactly as in the original

Respond ONLY with the translated text, no JSON formatting, no additional commentary or explanation."""

WORD_ONLY_USER_TEMPLATE = """Translate the following {SOURCE_LANGUAGE} text to {TARGET_LANGUAGE} word-for-word:

{TEXT_TO_TRANSLATE}"""


def split_into_sentences(text: str) -> List[str]:
    r"""
    Split text into sentences using the SAME logic as the Chrome extension
    From extension/content/content-simalign.js line 137:
    const splitRegex = /[.!?]+\s+(?=["'"'\u201C\u201D(]*[A-Z\u00C0-\u00DC])/g;

    Args:
        text: Input text to split

    Returns:
        List of sentences with newlines removed
    """
    # Remove newlines and normalize whitespace (extension operates on textContent)
    text = re.sub(r'\n+', ' ', text.strip())
    text = re.sub(r'\s+', ' ', text)

    # Extension's regex pattern:
    # [.!?]+ = one or more sentence-ending punctuation
    # \s+ = one or more whitespace
    # (?=...) = positive lookahead (doesn't consume)
    #   ["'"'\u201C\u201D(]* = zero or more quotes/parens before capital
    #   [A-Z\u00C0-\u00DC] = uppercase ASCII or accented uppercase

    # Find split points using the same pattern
    split_pattern = r'[.!?]+\s+(?=["\'"\u201C\u201D(]*[A-Z\u00C0-\u00DC])'
    split_points = []

    for match in re.finditer(split_pattern, text):
        # Store the end position of the match (after punctuation + whitespace)
        split_points.append(match.end())

    # Build sentences from split points (same as extension lines 144-168)
    sentences = []
    last_end = 0

    for point in split_points:
        sentence_text = text[last_end:point].strip()
        if sentence_text:
            sentences.append(text[last_end:point])
        last_end = point

    # Add remaining text as final sentence
    if last_end < len(text):
        remaining = text[last_end:].strip()
        if remaining:
            sentences.append(text[last_end:])

    # If no sentences found, return whole text
    if not sentences and text.strip():
        sentences.append(text)

    # Strip whitespace from each sentence
    sentences = [s.strip() for s in sentences if s.strip()]

    return sentences


def tokenize(sentence: str) -> List[str]:
    """
    Tokenize sentence into words (replicates extension/utils/tokenizer.js)

    Args:
        sentence: Sentence to tokenize

    Returns:
        List of word tokens
    """
    if not sentence:
        return []

    # Match words with letters, numbers, hyphens, and apostrophes
    # \w in Python includes letters, digits, and underscore
    # We use a similar pattern to the JS version
    tokens = re.findall(r"[\w'-]+", sentence, re.UNICODE)

    return tokens


async def translate_azure(
    client: httpx.AsyncClient,
    text: str,
    source_lang: str = "nl",
    target_lang: str = "en"
) -> str:
    """
    Translate using Azure API (thought-for-thought translation)

    Args:
        client: HTTP client
        text: Text to translate
        source_lang: Source language code (e.g., 'nl')
        target_lang: Target language code (e.g., 'en')

    Returns:
        Translated text
    """
    response = await client.post(
        f"{SERVER_URL}/translate/azure",
        json={
            "text": text,
            "source_lang": source_lang,
            "target_lang": target_lang
        },
        timeout=30.0
    )
    response.raise_for_status()
    data = response.json()
    return data["translated"]


async def translate_groq(
    client: httpx.AsyncClient,
    text: str,
    source_lang: str = "Dutch",
    target_lang: str = "English"
) -> str:
    """
    Translate using Groq LLM (word-for-word translation)

    Args:
        client: HTTP client
        text: Text to translate
        source_lang: Source language name (e.g., 'Dutch')
        target_lang: Target language name (e.g., 'English')

    Returns:
        Word-for-word translated text
    """
    user_message = (WORD_ONLY_USER_TEMPLATE
        .replace("{SOURCE_LANGUAGE}", source_lang)
        .replace("{TARGET_LANGUAGE}", target_lang)
        .replace("{TEXT_TO_TRANSLATE}", text))

    response = await client.post(
        f"{SERVER_URL}/translate/groq",
        json={
            "text": text,
            "source_lang": source_lang,
            "target_lang": target_lang,
            "system_prompt": WORD_ONLY_SYSTEM_PROMPT,
            "user_template": WORD_ONLY_USER_TEMPLATE,
            "response_format": "text"  # Use plain text format for long translations
        },
        timeout=60.0
    )
    response.raise_for_status()
    data = response.json()
    return data["word_for_word"]


async def get_alignments(
    client: httpx.AsyncClient,
    src_words: List[str],
    trg_words: List[str]
) -> Dict:
    """
    Get word alignments from SimAlign server

    Args:
        client: HTTP client
        src_words: Source language tokens
        trg_words: Target language tokens

    Returns:
        Alignment data (fwd, rev, sim_matrix)
    """
    response = await client.post(
        f"{SERVER_URL}/align",
        json={
            "src_words": src_words,
            "trg_words": trg_words
        },
        timeout=30.0
    )
    response.raise_for_status()
    return response.json()


async def translate_sentence(
    client: httpx.AsyncClient,
    sentence: str,
    source_lang_code: str = "nl",
    source_lang_name: str = "Dutch"
) -> Tuple[Dict, float, float]:
    """
    Translate a single sentence using both Azure and Groq

    Args:
        client: HTTP client
        sentence: Sentence to translate
        source_lang_code: Language code for Azure (e.g., 'nl')
        source_lang_name: Language name for Groq (e.g., 'Dutch')

    Returns:
        Tuple of (translation_data, azure_time, groq_time)
    """
    # Time Azure translation
    azure_start = time.time()
    azure_translation = await translate_azure(client, sentence, source_lang_code, "en")
    azure_time = time.time() - azure_start

    # Time Groq translation
    groq_start = time.time()
    groq_translation = await translate_groq(client, sentence, source_lang_name, "English")
    groq_time = time.time() - groq_start

    return {
        "original": sentence,
        "azure_translation": azure_translation,
        "groq_translation": groq_translation
    }, azure_time, groq_time


async def translate_full_text(
    input_file: str,
    output_file: str,
    source_lang_code: str = "nl",
    source_lang_name: str = "Dutch"
):
    """
    Translate entire text file at once using both Azure and Groq

    Args:
        input_file: Path to input text file
        output_file: Path to output JSON file
        source_lang_code: Language code for Azure
        source_lang_name: Language name for Groq
    """
    # Read input file
    with open(input_file, 'r', encoding='utf-8') as f:
        text = f.read()

    print(f"Read input file: {input_file}")
    print(f"Text length: {len(text)} characters")
    print()

    # Count sentences in original
    original_sentences = split_into_sentences(text)
    print(f"Original text contains {len(original_sentences)} sentences")
    print()

    async with httpx.AsyncClient() as client:
        try:
            print("Translating with Azure API...")
            azure_start = time.time()
            azure_translation = await translate_azure(client, text, source_lang_code, "en")
            azure_time = time.time() - azure_start
            print(f"Azure translation completed in {azure_time:.2f}s")
            print()

            print("Translating with Groq LLM...")
            groq_start = time.time()
            groq_translation = await translate_groq(client, text, source_lang_name, "English")
            groq_time = time.time() - groq_start
            print(f"Groq translation completed in {groq_time:.2f}s")
            print()

            # Count sentences in translations
            azure_sentences = split_into_sentences(azure_translation)
            groq_sentences = split_into_sentences(groq_translation)

            # Create triplets matched by index
            max_sentences = max(len(original_sentences), len(azure_sentences), len(groq_sentences))
            triplets = []

            for i in range(max_sentences):
                triplet = {
                    "index": i,
                    "original": original_sentences[i] if i < len(original_sentences) else None,
                    "azure": azure_sentences[i] if i < len(azure_sentences) else None,
                    "groq": groq_sentences[i] if i < len(groq_sentences) else None
                }
                triplets.append(triplet)

            # Save results
            output_data = {
                "metadata": {
                    "input_file": input_file,
                    "source_language_code": source_lang_code,
                    "source_language_name": source_lang_name,
                    "original_text_length": len(text),
                    "original_sentence_count": len(original_sentences),
                    "azure_translation_length": len(azure_translation),
                    "azure_sentence_count": len(azure_sentences),
                    "groq_translation_length": len(groq_translation),
                    "groq_sentence_count": len(groq_sentences),
                    "azure_translation_time": round(azure_time, 2),
                    "groq_translation_time": round(groq_time, 2),
                    "total_time": round(azure_time + groq_time, 2)
                },
                "triplets": triplets,
                "full_texts": {
                    "original": text,
                    "azure_translation": azure_translation,
                    "groq_translation": groq_translation
                }
            }

            with open(output_file, 'w', encoding='utf-8') as f:
                json.dump(output_data, f, indent=2, ensure_ascii=False)

            print("=" * 70)
            print("SUMMARY")
            print("=" * 70)
            print(f"Original sentences: {len(original_sentences)}")
            print(f"Azure translation sentences: {len(azure_sentences)}")
            print(f"Groq translation sentences: {len(groq_sentences)}")
            print()
            print(f"Azure translation time: {azure_time:.2f}s")
            print(f"Groq translation time:  {groq_time:.2f}s")
            print(f"Total time: {azure_time + groq_time:.2f}s")
            print()
            print(f"Results saved to: {output_file}")

        except Exception as e:
            print(f"ERROR: {e}")
            raise


async def test_pipe_separator(
    input_file: str,
    output_file: str,
    source_lang_code: str = "nl",
    source_lang_name: str = "Dutch"
):
    """
    Test if using "|" as sentence separator works with Azure and Groq
    Also tests alignment processing like the extension does

    Args:
        input_file: Path to input text file
        output_file: Path to output JSON file
        source_lang_code: Language code for Azure
        source_lang_name: Language name for Groq
    """
    # Read input file
    with open(input_file, 'r', encoding='utf-8') as f:
        text = f.read()

    print(f"Read input file: {input_file}")
    print(f"Text length: {len(text)} characters")
    print()

    # Split into sentences
    sentences = split_into_sentences(text)
    print(f"Split into {len(sentences)} sentences")
    print()

    # Join with pipe separator
    joined_text = " | ".join(sentences)
    print(f"Joined text with ' | ' separator")
    print(f"Joined text length: {len(joined_text)} characters")
    print(f"Number of ' | ' separators: {joined_text.count(' | ')}")
    print()

    async with httpx.AsyncClient() as client:
        try:
            # Test Azure
            print("Testing Azure API with pipe separators...")
            azure_start = time.time()
            azure_translation = await translate_azure(client, joined_text, source_lang_code, "en")
            azure_time = time.time() - azure_start
            print(f"Azure translation completed in {azure_time:.2f}s")

            azure_pipe_count = azure_translation.count(" | ")
            azure_has_pipes = azure_pipe_count > 0
            print(f"Azure translation contains {azure_pipe_count} ' | ' separators")
            print(f"Azure preserves pipes: {azure_has_pipes}")
            print()

            # Test Groq
            print("Testing Groq LLM with pipe separators...")
            groq_start = time.time()
            groq_translation = await translate_groq(client, joined_text, source_lang_name, "English")
            groq_time = time.time() - groq_start
            print(f"Groq translation completed in {groq_time:.2f}s")

            groq_pipe_count = groq_translation.count(" | ")
            groq_has_pipes = groq_pipe_count > 0
            print(f"Groq translation contains {groq_pipe_count} ' | ' separators")
            print(f"Groq preserves pipes: {groq_has_pipes}")
            print()

            # Try to split on pipes
            azure_sentences = azure_translation.split(" | ") if azure_has_pipes else [azure_translation]
            groq_sentences = groq_translation.split(" | ") if groq_has_pipes else [groq_translation]

            print("=" * 70)
            print("SENTENCE SPLITTING RESULTS")
            print("=" * 70)
            print(f"Original sentences: {len(sentences)}")
            print(f"Original pipes: {len(sentences) - 1}")
            print()
            print(f"Azure preserves ' | ': {azure_has_pipes}")
            print(f"Azure pipe count: {azure_pipe_count} (expected: {len(sentences) - 1})")
            print(f"Azure sentences after split: {len(azure_sentences)}")
            print()
            print(f"Groq preserves ' | ': {groq_has_pipes}")
            print(f"Groq pipe count: {groq_pipe_count} (expected: {len(sentences) - 1})")
            print(f"Groq sentences after split: {len(groq_sentences)}")
            print()

            # Create triplets and process alignments (like the extension does)
            print("=" * 70)
            print("PROCESSING ALIGNMENTS")
            print("=" * 70)

            max_sentences = max(len(sentences), len(azure_sentences), len(groq_sentences))
            triplets = []
            total_alignment_time = 0
            alignment_count = 0

            for i in range(max_sentences):
                original = sentences[i] if i < len(sentences) else None
                azure = azure_sentences[i] if i < len(azure_sentences) else None
                groq = groq_sentences[i] if i < len(groq_sentences) else None

                triplet = {
                    "index": i,
                    "original": original,
                    "azure": azure,
                    "groq": groq
                }

                # Process alignments if we have all three sentences
                if original and azure and groq:
                    # Tokenize
                    src_tokens = tokenize(original)
                    azure_tokens = tokenize(azure)
                    groq_tokens = tokenize(groq)

                    triplet["tokens"] = {
                        "source": src_tokens,
                        "azure": azure_tokens,
                        "groq": groq_tokens
                    }

                    # Get alignments (both in parallel, like extension does)
                    alignment_start = time.time()
                    try:
                        azure_align, groq_align = await asyncio.gather(
                            get_alignments(client, src_tokens, azure_tokens),
                            get_alignments(client, src_tokens, groq_tokens)
                        )
                        alignment_time = time.time() - alignment_start
                        total_alignment_time += alignment_time
                        alignment_count += 2  # Two alignments per sentence

                        triplet["alignments"] = {
                            "azure": azure_align,
                            "groq": groq_align,
                            "time_seconds": round(alignment_time, 3)
                        }

                        print(f"Sentence {i}: Aligned in {alignment_time:.3f}s")
                    except Exception as e:
                        print(f"Sentence {i}: Alignment failed - {e}")
                        triplet["alignments"] = {
                            "error": str(e)
                        }

                triplets.append(triplet)

            print()
            avg_alignment_time = total_alignment_time / max_sentences if max_sentences > 0 else 0
            print(f"Total alignment time: {total_alignment_time:.2f}s")
            print(f"Average time per sentence: {avg_alignment_time:.3f}s")
            print(f"Total alignments processed: {alignment_count}")
            print()

            # Save detailed results
            output_data = {
                "test": "pipe_separator_with_alignment",
                "metadata": {
                    "input_file": input_file,
                    "source_language_code": source_lang_code,
                    "source_language_name": source_lang_name,
                    "original_sentence_count": len(sentences),
                    "expected_pipe_count": len(sentences) - 1,
                    "translation_time": {
                        "azure_seconds": round(azure_time, 2),
                        "groq_seconds": round(groq_time, 2),
                        "total_seconds": round(azure_time + groq_time, 2)
                    },
                    "alignment_time": {
                        "total_seconds": round(total_alignment_time, 2),
                        "average_per_sentence_seconds": round(avg_alignment_time, 3),
                        "alignments_processed": alignment_count
                    },
                    "total_time": round(azure_time + groq_time + total_alignment_time, 2)
                },
                "azure": {
                    "preserves_pipes": azure_has_pipes,
                    "pipe_count": azure_pipe_count,
                    "sentence_count_after_split": len(azure_sentences),
                    "translation": azure_translation
                },
                "groq": {
                    "preserves_pipes": groq_has_pipes,
                    "pipe_count": groq_pipe_count,
                    "sentence_count_after_split": len(groq_sentences),
                    "translation": groq_translation
                },
                "original": {
                    "joined_text": joined_text,
                    "sentences": sentences
                },
                "triplets": triplets
            }

            with open(output_file, 'w', encoding='utf-8') as f:
                json.dump(output_data, f, indent=2, ensure_ascii=False)

            print(f"Detailed results saved to: {output_file}")
            print()

            # Verdict
            print("=" * 70)
            print("VERDICT")
            print("=" * 70)
            if azure_has_pipes and groq_has_pipes:
                if azure_pipe_count == len(sentences) - 1 and groq_pipe_count == len(sentences) - 1:
                    print("✓ SUCCESS: Both APIs preserve ' | ' separators perfectly!")
                    print("  This approach will work for sentence-level translation.")
                else:
                    print("⚠ PARTIAL: Both APIs preserve pipes but counts don't match.")
                    print(f"  Azure: {azure_pipe_count}/{len(sentences) - 1}")
                    print(f"  Groq: {groq_pipe_count}/{len(sentences) - 1}")
            elif azure_has_pipes or groq_has_pipes:
                print("⚠ PARTIAL: Only one API preserves ' | ' separators.")
                print(f"  Azure: {azure_has_pipes}")
                print(f"  Groq: {groq_has_pipes}")
            else:
                print("✗ FAILURE: Neither API preserves ' | ' separators.")
                print("  This approach won't work reliably.")
            print()
            print(f"Total processing time: {azure_time + groq_time + total_alignment_time:.2f}s")
            print(f"  - Translation: {azure_time + groq_time:.2f}s")
            print(f"  - Alignment: {total_alignment_time:.2f}s ({alignment_count} alignments)")

        except Exception as e:
            print(f"ERROR: {e}")
            raise


if __name__ == "__main__":
    input_file = "input_no_titles.txt"

    # Uncomment the test you want to run:

    # Test 1: Original full text translation
    # output_file = "translation_results.json"
    # asyncio.run(translate_full_text(input_file, output_file))

    # Test 2: Pipe separator test
    output_file = "pipe_separator_test.json"

    print("=" * 70)
    print("PIPE SEPARATOR TEST")
    print("=" * 70)
    print()
    print("Testing if ' | ' can be used as a sentence separator")
    print("to get sentence-level translations in a single API call.")
    print()
    print("Server must be running at http://localhost:8000")
    print()

    asyncio.run(test_pipe_separator(input_file, output_file))
