"""
Sentence Splitting Algorithm Comparison

Compares three approaches to sentence segmentation:
1. Current regex-based algorithm (from content-simalign.js)
2. spaCy Sentencizer (rule-based)
3. spaCy DependencyParser (statistical)

Run with: uv run python sentence_splitting_comparison.py
"""

import re
import spacy
from spacy.lang.en import English
from spacy.lang.nl import Dutch


# ============================================================================
# Algorithm 1: Current Implementation (Regex-based)
# ============================================================================

def split_sentences_current(text):
    r"""
    Current sentence splitting algorithm from content-simalign.js
    Pattern: /[.!?]+\s+(?=["'"'\u201C\u201D(]*[A-Z\u00C0-\u00DC])/g
    """
    # Python equivalent of the JavaScript regex
    split_pattern = r'[.!?]+\s+(?=["\'"\u201C\u201D(]*[A-Z\u00C0-\u00DC])'

    sentences = []
    last_end = 0

    for match in re.finditer(split_pattern, text):
        # Split point is at the end of the punctuation + whitespace
        split_point = match.end()
        sentence = text[last_end:split_point].strip()
        if sentence:
            sentences.append(sentence)
        last_end = split_point

    # Add remaining text as final sentence
    if last_end < len(text):
        remaining = text[last_end:].strip()
        if remaining:
            sentences.append(remaining)

    # If no sentences found, return entire text
    if not sentences:
        sentences = [text.strip()]

    return sentences


# ============================================================================
# Algorithm 2: spaCy Sentencizer (Rule-based)
# ============================================================================

def setup_sentencizer(language='en'):
    """Setup spaCy with Sentencizer component"""
    if language == 'nl':
        nlp = Dutch()
    else:
        nlp = English()

    nlp.add_pipe("sentencizer")
    return nlp


def split_sentences_spacy_sentencizer(text, language='en'):
    """Split sentences using spaCy's rule-based Sentencizer"""
    nlp = setup_sentencizer(language)
    doc = nlp(text)
    return [sent.text.strip() for sent in doc.sents]


# ============================================================================
# Algorithm 3: spaCy DependencyParser (Statistical)
# ============================================================================

# Load models (will be lazy-loaded on first use)
_nlp_en_parser = None
_nlp_nl_parser = None

def get_parser_model(language='en'):
    """Get or load spaCy model with dependency parser"""
    global _nlp_en_parser, _nlp_nl_parser

    if language == 'nl':
        if _nlp_nl_parser is None:
            try:
                _nlp_nl_parser = spacy.load("nl_core_news_sm")
            except OSError:
                print("Warning: nl_core_news_sm not installed. Install with: python -m spacy download nl_core_news_sm")
                return None
        return _nlp_nl_parser
    else:
        if _nlp_en_parser is None:
            try:
                _nlp_en_parser = spacy.load("en_core_web_sm")
            except OSError:
                print("Warning: en_core_web_sm not installed. Install with: python -m spacy download en_core_web_sm")
                return None
        return _nlp_en_parser


def split_sentences_spacy_parser(text, language='en'):
    """Split sentences using spaCy's statistical dependency parser"""
    nlp = get_parser_model(language)
    if nlp is None:
        return ["[Model not available]"]

    doc = nlp(text)
    return [sent.text.strip() for sent in doc.sents]


# ============================================================================
# Comparison Function
# ============================================================================

def compare_algorithms(text, description="", language='en'):
    """Compare all three sentence splitting algorithms"""
    print("=" * 80)
    print(f"Test: {description}")
    print(f"Input: \"{text}\"")
    print()

    # Run all three algorithms
    current_sentences = split_sentences_current(text)
    sentencizer_sentences = split_sentences_spacy_sentencizer(text, language)
    parser_sentences = split_sentences_spacy_parser(text, language)

    # Display results
    print(f"Current Algorithm ({len(current_sentences)} sentences):")
    for i, sent in enumerate(current_sentences, 1):
        print(f"  {i}. \"{sent}\"")
    print()

    print(f"spaCy Sentencizer ({len(sentencizer_sentences)} sentences):")
    for i, sent in enumerate(sentencizer_sentences, 1):
        print(f"  {i}. \"{sent}\"")
    print()

    print(f"spaCy DependencyParser ({len(parser_sentences)} sentences):")
    for i, sent in enumerate(parser_sentences, 1):
        print(f"  {i}. \"{sent}\"")
    print()

    # Check for differences
    all_same = (current_sentences == sentencizer_sentences == parser_sentences)
    if all_same:
        print("[OK] All algorithms agree")
    else:
        print("[DIFF] Differences detected:")
        if current_sentences != sentencizer_sentences:
            print("  - Current vs Sentencizer differ")
        if current_sentences != parser_sentences:
            print("  - Current vs Parser differ")
        if sentencizer_sentences != parser_sentences:
            print("  - Sentencizer vs Parser differ")

    print()
    return {
        'current': current_sentences,
        'sentencizer': sentencizer_sentences,
        'parser': parser_sentences,
        'all_agree': all_same
    }


# ============================================================================
# Test Cases
# ============================================================================

def run_all_tests():
    """Run comprehensive test suite"""
    results = []

    # A. Standard cases
    results.append(compare_algorithms(
        "This is a sentence. This is another sentence. And one more!",
        "Standard sentences with period and exclamation"
    ))

    results.append(compare_algorithms(
        "What is happening? I don't know! Maybe we should check.",
        "Question and exclamation marks"
    ))

    # B. Abbreviations
    results.append(compare_algorithms(
        "Dr. Smith and Mr. Jones met yesterday. They discussed the project.",
        "Common abbreviations (Dr., Mr.)"
    ))

    results.append(compare_algorithms(
        "She has a Ph.D. in linguistics. Her research focuses on syntax.",
        "Academic abbreviation (Ph.D.)"
    ))

    results.append(compare_algorithms(
        "The U.S.A. is a large country. It has fifty states.",
        "Country abbreviation (U.S.A.)"
    ))

    # C. Numbers and decimals
    results.append(compare_algorithms(
        "The price is 3.50 euros. That's quite expensive.",
        "Decimal number with period"
    ))

    results.append(compare_algorithms(
        "Version 2.1.0 was released. It fixed many bugs.",
        "Version numbers with periods"
    ))

    # D. Ellipses (three dots)
    results.append(compare_algorithms(
        "Wait... What just happened? I'm confused.",
        "Ellipsis with three dots"
    ))

    results.append(compare_algorithms(
        "She said... Nothing. Absolutely nothing.",
        "Ellipsis mid-sentence"
    ))

    # E. Dialogue with dashes (European style)
    results.append(compare_algorithms(
        "— Goedemorgen! Hoe gaat het? — Goed, dank je.",
        "Dutch dialogue with em-dashes",
        language='nl'
    ))

    results.append(compare_algorithms(
        "—¿Cómo estás? —Bien, gracias. —¿Y tú?",
        "Spanish dialogue with em-dashes and inverted punctuation"
    ))

    results.append(compare_algorithms(
        "- Hello there! How are you? - I'm fine, thanks.",
        "Dialogue with hyphen-dashes"
    ))

    # F. Dialogue with quotes
    results.append(compare_algorithms(
        '"Hello!" she said. "How are you?"',
        "Dialogue with double quotes"
    ))

    results.append(compare_algorithms(
        "'Wait,' he whispered. 'Someone's coming.'",
        "Dialogue with single quotes"
    ))

    results.append(compare_algorithms(
        '"Are you sure?" he asked. "Yes!" she replied.',
        "Question and answer in quotes"
    ))

    # G. Mixed quotes and parentheses
    results.append(compare_algorithms(
        '(She said "Don\'t go!") But he left anyway.',
        "Parentheses with quoted exclamation"
    ))

    results.append(compare_algorithms(
        'He asked ("Why?") and waited. No answer came.',
        "Parentheses with question mark"
    ))

    results.append(compare_algorithms(
        '("Hello!" she called.) (He didn\'t hear.) She tried again.',
        "Multiple parenthetical sentences"
    ))

    # H. Multiple punctuation marks
    results.append(compare_algorithms(
        "What?! Really?!? That's amazing!!!",
        "Multiple exclamation and question marks"
    ))

    results.append(compare_algorithms(
        "Wait... Really...? I can't believe it...",
        "Mixed ellipses and question mark"
    ))

    results.append(compare_algorithms(
        "No way!!! Are you serious?!?! Yes!!!",
        "Excessive punctuation"
    ))

    # I. Lowercase after punctuation
    results.append(compare_algorithms(
        "Visit example.com for more info. It's helpful.",
        "URL with period"
    ))

    results.append(compare_algorithms(
        "Send it to john.smith@email.com. He'll respond quickly.",
        "Email address with period"
    ))

    results.append(compare_algorithms(
        "The file is at C:\\Users\\admin\\file.txt. Open it carefully.",
        "File path with periods"
    ))

    # J. No space after punctuation
    results.append(compare_algorithms(
        "First.Second.Third.",
        "No spaces between sentences"
    ))

    results.append(compare_algorithms(
        "Hello!How are you?I'm fine.",
        "No spaces with different punctuation"
    ))

    results.append(compare_algorithms(
        "Error.Please try again.Thank you.",
        "No spaces, all periods"
    ))

    # K. European punctuation in other languages
    results.append(compare_algorithms(
        "¿Cómo estás? ¡Muy bien! Gracias por preguntar.",
        "Spanish inverted punctuation"
    ))

    results.append(compare_algorithms(
        "« Bonjour ! » dit-il. « Comment ça va ? » demanda-t-elle.",
        "French guillemets (angle quotes)"
    ))

    # L. Complex nested cases
    results.append(compare_algorithms(
        '"Wait!" (She was shocked.) "What did you say?!"',
        "Nested quotes and parentheses with multiple punctuation"
    ))

    results.append(compare_algorithms(
        '(He thought: "Should I go?") The answer was clear. (Yes!)',
        "Parentheses with colon and quoted question"
    ))

    results.append(compare_algorithms(
        '"The result," he said (pausing dramatically), "is positive."',
        "Quote interrupted by parenthetical"
    ))

    # M. Edge cases from real Dutch text
    results.append(compare_algorithms(
        "Het is mooi weer. Laten we naar buiten gaan! Dat is een goed idee.",
        "Simple Dutch sentences",
        language='nl'
    ))

    results.append(compare_algorithms(
        "Zij zei: \"Kom hier.\" Hij luisterde niet. Waarom?",
        "Dutch with quoted command and question",
        language='nl'
    ))

    # N. Single sentence (no splitting expected)
    results.append(compare_algorithms(
        "This is just one sentence without any ending punctuation",
        "Single sentence, no terminal punctuation"
    ))

    results.append(compare_algorithms(
        "Just one sentence.",
        "Single sentence with period"
    ))

    # Generate summary
    print("\n" + "=" * 80)
    print("SUMMARY")
    print("=" * 80)
    total_tests = len(results)
    agreements = sum(1 for r in results if r['all_agree'])

    print(f"Total tests: {total_tests}")
    print(f"All algorithms agree: {agreements}/{total_tests} ({agreements/total_tests*100:.1f}%)")
    print(f"Disagreements: {total_tests - agreements}/{total_tests} ({(total_tests-agreements)/total_tests*100:.1f}%)")
    print()

    # Count specific disagreements
    current_vs_sentencizer = sum(1 for r in results if r['current'] != r['sentencizer'])
    current_vs_parser = sum(1 for r in results if r['current'] != r['parser'])
    sentencizer_vs_parser = sum(1 for r in results if r['sentencizer'] != r['parser'])

    print("Specific disagreements:")
    print(f"  Current vs Sentencizer: {current_vs_sentencizer}")
    print(f"  Current vs Parser: {current_vs_parser}")
    print(f"  Sentencizer vs Parser: {sentencizer_vs_parser}")


# ============================================================================
# Main
# ============================================================================

if __name__ == "__main__":
    print("Sentence Splitting Algorithm Comparison")
    print("=" * 80)
    print()
    print("Comparing three approaches:")
    print("1. Current regex-based algorithm")
    print("2. spaCy Sentencizer (rule-based)")
    print("3. spaCy DependencyParser (statistical)")
    print()

    run_all_tests()
