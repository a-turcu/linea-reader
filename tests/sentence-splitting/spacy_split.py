"""
spaCy sentence splitting for comparison test.
Outputs JSON to stdout with the same format as js_split.mjs.

Usage:
  cd server && uv run python ../tests/sentence-splitting/spacy_split.py
"""

import json
import sys
import os

# Add server directory to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'server'))

import spacy

MODELS = {
    'nl': 'nl_core_news_sm',
    'it': 'it_core_news_sm',
    'de': 'de_core_news_sm',
    'fr': 'fr_core_news_sm',
    'es': 'es_core_news_sm',
}

# Load test texts
test_file = os.path.join(os.path.dirname(__file__), 'test-texts.json')
with open(test_file) as f:
    test_texts = json.load(f)


def split_sentences_spacy(text: str, lang: str) -> list[str]:
    """Split text into sentences using spaCy, matching server.py logic."""
    model_name = MODELS.get(lang)
    if not model_name:
        return [text]

    try:
        nlp = spacy.load(model_name)
    except OSError:
        print(f"  [!] Model {model_name} not installed. Run: python -m spacy download {model_name}", file=sys.stderr)
        return [text]

    import string
    import unicodedata
    QUOTE_CHARS = set('"\'\u201C\u201D\u2018\u2019\u00AB\u00BB')
    punct_chars = set(string.punctuation) | QUOTE_CHARS

    def is_only_punctuation(s: str) -> bool:
        return all(
            c in punct_chars or c.isspace() or unicodedata.category(c).startswith('P')
            for c in s
        )

    # Split by paragraphs first (matching server.py)
    paragraphs = [p.strip() for p in text.split('\n\n') if p.strip()]

    all_sentences = []
    for para in paragraphs:
        doc = nlp(para)
        spans = []
        for sent in doc.sents:
            t = sent.text.strip()
            if t:
                spans.append([sent.start_char, sent.end_char])

        if not spans:
            continue

        # Trailing orphan merge
        i = len(spans) - 1
        while i > 0:
            text_span = para[spans[i][0]:spans[i][1]].strip()
            if is_only_punctuation(text_span):
                spans[i - 1][1] = spans[i][1]
                spans.pop(i)
            i -= 1

        # Leading orphan merge
        while len(spans) > 1:
            text_span = para[spans[0][0]:spans[0][1]].strip()
            if is_only_punctuation(text_span):
                spans[1][0] = spans[0][0]
                spans.pop(0)
            else:
                break

        for start, end in spans:
            s = para[start:end].strip()
            if s:
                all_sentences.append(s)

    return all_sentences


def main():
    results = {}

    for lang, texts in test_texts.items():
        results[lang] = {}
        for test_name, text in texts.items():
            if test_name == 'titles':
                # Split each title individually
                results[lang][test_name] = {}
                for title in text:
                    sentences = split_sentences_spacy(title, lang)
                    results[lang][test_name][title] = sentences
            else:
                sentences = split_sentences_spacy(text, lang)
                results[lang][test_name] = sentences

    print(json.dumps(results, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
