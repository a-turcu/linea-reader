"""
Neural word alignment using Google Translate + SimAlign
"""

from googletrans import Translator
from simalign import SentenceAligner
import re


class InterlinearAligner:
    """
    Creates interlinear translations by combining Google Translate
    with neural word alignment using SimAlign.
    """

    def __init__(self, src_lang='nl', tgt_lang='en', alignment_method='itermax'):
        """
        Initialize the aligner.

        Args:
            src_lang: Source language code (default: 'nl' for Dutch)
            tgt_lang: Target language code (default: 'en' for English)
            alignment_method: SimAlign method - 'itermax', 'inter', or 'mwmf' (default: 'itermax')
        """
        self.src_lang = src_lang
        self.tgt_lang = tgt_lang
        self.translator = Translator()

        # Map method names to SimAlign abbreviations
        method_map = {
            'itermax': 'a',  # itermax (IterMax)
            'inter': 'i',    # inter (ArgMax)
            'mwmf': 'm'      # mwmf (Match)
        }

        method_code = method_map.get(alignment_method, 'a')

        # Initialize SimAlign with mBERT model
        print(f"Loading alignment model (this may take a moment)...")
        self.aligner = SentenceAligner(
            model="bert-base-multilingual-cased",
            token_type="bpe",
            matching_methods=method_code
        )
        print("Model loaded successfully!")

    def tokenize(self, text):
        """
        Simple word tokenization that preserves apostrophes.

        Args:
            text: Input text string

        Returns:
            List of tokens
        """
        # Use regex to split on word boundaries, preserving apostrophes
        tokens = re.findall(r"\b[\w']+\b", text)
        return tokens

    def translate_text(self, text):
        """
        Translate text using Google Translate.

        Args:
            text: Source text to translate

        Returns:
            Translated text string
        """
        result = self.translator.translate(text, src=self.src_lang, dest=self.tgt_lang)
        return result.text

    def align_words(self, src_tokens, tgt_tokens):
        """
        Align words using SimAlign neural alignment.

        Args:
            src_tokens: List of source language tokens
            tgt_tokens: List of target language tokens

        Returns:
            Dictionary mapping source indices to target indices
        """
        # SimAlign expects space-separated strings
        src_sentence = ' '.join(src_tokens)
        tgt_sentence = ' '.join(tgt_tokens)

        # Get alignments (returns dict with alignment method as key)
        alignments = self.aligner.get_word_aligns(src_sentence, tgt_sentence)

        # Extract the alignment list (first method in results)
        alignment_key = list(alignments.keys())[0]
        alignment_pairs = alignments[alignment_key]

        # Convert to dictionary mapping src_idx -> tgt_idx
        alignment_dict = {}
        for src_idx, tgt_idx in alignment_pairs:
            if src_idx not in alignment_dict:
                alignment_dict[src_idx] = []
            alignment_dict[src_idx].append(tgt_idx)

        return alignment_dict

    def create_interlinear(self, text):
        """
        Create interlinear translation with word-by-word alignment.

        Args:
            text: Source text to translate

        Returns:
            Dictionary with:
                - original: original text
                - translated: full translation
                - aligned: list of {original, translation} pairs
        """
        # Translate the text
        translated_text = self.translate_text(text)

        # Tokenize both source and translation
        src_tokens = self.tokenize(text)
        tgt_tokens = self.tokenize(translated_text)

        # Get word alignments
        alignments = self.align_words(src_tokens, tgt_tokens)

        # Build aligned pairs
        aligned_pairs = []
        for src_idx, src_word in enumerate(src_tokens):
            if src_idx in alignments:
                # Get aligned target word(s)
                tgt_indices = alignments[src_idx]
                translation = ' '.join([tgt_tokens[i] for i in sorted(tgt_indices)])
            else:
                # No alignment found, use source word
                translation = src_word

            aligned_pairs.append({
                'original': src_word,
                'translation': translation
            })

        return {
            'original': text,
            'translated': translated_text,
            'aligned': aligned_pairs,
            'src_tokens': src_tokens,
            'tgt_tokens': tgt_tokens,
            'alignments': alignments
        }

    def print_interlinear(self, result):
        """
        Pretty-print interlinear translation.

        Args:
            result: Result dictionary from create_interlinear()
        """
        print(f"\nOriginal: {result['original']}")
        print(f"Translation: {result['translated']}\n")
        print("Word-by-word alignment:")
        print("-" * 60)

        for pair in result['aligned']:
            orig = pair['original']
            trans = pair['translation']
            print(f"{orig:20} → {trans}")

        print("-" * 60)
        print(f"\nAlignment details:")
        print(f"Source tokens: {result['src_tokens']}")
        print(f"Target tokens: {result['tgt_tokens']}")
        print(f"Alignments: {result['alignments']}")


if __name__ == "__main__":
    # Simple test
    aligner = InterlinearAligner(src_lang='nl', tgt_lang='en')

    test_text = "Ik wil een boterham eten."
    result = aligner.create_interlinear(test_text)
    aligner.print_interlinear(result)
