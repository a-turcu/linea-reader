"""
Compute similarity matrices using AccAlign (fine-tuned LaBSE with adapters).

AccAlign achieves 16.1% AER on word alignment benchmarks by fine-tuning
LaBSE layer 6 with lightweight adapters.

Usage:
    python compute_similarities_accalign.py                    # Dutch only
    python compute_similarities_accalign.py --lang all         # All languages
"""

import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics.pairwise import cosine_similarity
from transformers import AutoTokenizer
from adapters import AutoAdapterModel


SUPPORTED_LANGS = ["nl", "de", "it", "es", "fr"]
ADAPTER_PATH = Path(__file__).parent / "checkpoint-adapter"


def tokenize(text: str) -> list[str]:
    """Tokenize text into words (matching server's approach)."""
    return re.findall(r"[\w'-]+", text)


def load_multilang_data(lang: str) -> list[dict]:
    """Load sentence pairs from multilang JSON file."""
    data_dir = Path(__file__).parent / "data" / "multilang"
    file_path = data_dir / f"{lang}_en.json"

    if not file_path.exists():
        raise FileNotFoundError(f"Language file not found: {file_path}")

    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    return data["sentences"]


class AccAlignEmbedder:
    """Extract word embeddings using LaBSE with AccAlign adapter."""

    def __init__(self, adapter_path: Path, device: str = "cpu"):
        self.device = torch.device(device)

        print("Loading LaBSE model with AccAlign adapter...")
        # Load LaBSE as adapter model
        self.model = AutoAdapterModel.from_pretrained(
            "sentence-transformers/LaBSE",
            output_hidden_states=True
        )
        self.tokenizer = AutoTokenizer.from_pretrained("sentence-transformers/LaBSE")

        # Load the fine-tuned adapter
        print(f"Loading adapter from {adapter_path}...")
        self.model.load_adapter(str(adapter_path), load_as="alignment_adapter")
        self.model.set_active_adapters("alignment_adapter")

        self.model.eval()
        self.model.to(self.device)
        print("Model loaded successfully!")

    def get_word_embeddings(self, words: list[str], layer: int = 6) -> np.ndarray:
        """
        Get embeddings for a list of words.

        For each word, tokenizes to subwords, gets embeddings, and averages.
        Uses layer 6 by default (as per AccAlign paper).
        """
        word_embeddings = []

        for word in words:
            # Tokenize the word
            inputs = self.tokenizer(
                word,
                return_tensors="pt",
                add_special_tokens=True
            ).to(self.device)

            with torch.no_grad():
                outputs = self.model(**inputs)

            # Get layer 6 hidden states
            # hidden_states: (embedding_layer, layer1, ..., layer12)
            hidden_states = outputs.hidden_states
            layer_output = hidden_states[layer]  # [1, seq_len, hidden_dim]

            # Average subword tokens (exclude [CLS] and [SEP])
            # Shape: [seq_len-2, hidden_dim] -> [hidden_dim]
            token_embeds = layer_output[0, 1:-1, :]
            word_embed = token_embeds.mean(dim=0).cpu().numpy()
            word_embeddings.append(word_embed)

        return np.array(word_embeddings)

    def compute_similarity_matrix(self, src_words: list[str], tgt_words: list[str]) -> np.ndarray:
        """Compute cosine similarity matrix between source and target words."""
        src_embeds = self.get_word_embeddings(src_words)
        tgt_embeds = self.get_word_embeddings(tgt_words)

        # Normalize and compute cosine similarity
        sim_matrix = cosine_similarity(src_embeds, tgt_embeds)

        # Scale to 0-1 range (cosine similarity is already -1 to 1, but for word
        # embeddings it's typically positive)
        sim_matrix = (sim_matrix + 1.0) / 2.0

        return sim_matrix


def compute_similarity_matrices_for_lang(embedder: AccAlignEmbedder, lang: str) -> dict:
    """Compute similarity matrices for a single language."""
    print(f"\n{'='*60}")
    print(f"Processing {lang.upper()}-English (AccAlign)")
    print(f"{'='*60}")

    sentences = load_multilang_data(lang)
    print(f"Loaded {len(sentences)} sentence pairs")

    results = {
        "lang": lang,
        "target_lang": "en",
        "model": "AccAlign (LaBSE + adapter)",
        "layer": 6,
        "sentences": []
    }

    for sent in sentences:
        sent_id = sent["id"]
        src = sent["source"]
        tgt = sent["translation"]

        # Use pre-tokenized if available, otherwise tokenize
        src_tokens = sent.get("src_tokens") or tokenize(src)
        tgt_tokens = sent.get("tgt_tokens") or tokenize(tgt)

        print(f"\n[{sent_id}] {src[:50]}...")
        print(f"    -> {tgt[:50]}...")
        print(f"    Tokens: {len(src_tokens)} src, {len(tgt_tokens)} tgt")

        # Compute similarity matrix
        sim_matrix = embedder.compute_similarity_matrix(src_tokens, tgt_tokens)

        # Store results
        results["sentences"].append({
            "id": sent_id,
            "source": src,
            "translation": tgt,
            "src_tokens": src_tokens,
            "tgt_tokens": tgt_tokens,
            "sim_matrix": sim_matrix.tolist(),
        })

    return results


def save_results(results: dict, lang: str):
    """Save computed similarity matrices to file."""
    output_dir = Path(__file__).parent / "data" / "multilang"
    output_dir.mkdir(parents=True, exist_ok=True)

    output_path = output_dir / f"{lang}_en_matrices_accalign.json"

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)

    print(f"\nSaved similarity matrices to {output_path}")
    return output_path


def main():
    parser = argparse.ArgumentParser(
        description="Compute similarity matrices using AccAlign model"
    )
    parser.add_argument(
        "--lang",
        type=str,
        default="nl",
        choices=SUPPORTED_LANGS + ["all"],
        help="Language to process (nl, de, it, es, fr, or 'all')"
    )
    args = parser.parse_args()

    # Determine which languages to process
    if args.lang == "all":
        langs = SUPPORTED_LANGS
    else:
        langs = [args.lang]

    print(f"Languages to process: {', '.join(langs)}")

    # Check adapter exists
    if not ADAPTER_PATH.exists():
        print(f"Error: Adapter not found at {ADAPTER_PATH}")
        print("Download from: https://drive.google.com/open?id=1eB8aWd4iM6DSQWJZOA5so4rB4MCQQyQf")
        sys.exit(1)

    # Initialize embedder
    embedder = AccAlignEmbedder(ADAPTER_PATH, device="cpu")

    # Process each language
    output_files = []
    for lang in langs:
        try:
            results = compute_similarity_matrices_for_lang(embedder, lang)
            output_path = save_results(results, lang)
            output_files.append(output_path)
        except FileNotFoundError as e:
            print(f"\nWarning: {e}")
            continue

    # Summary
    print(f"\n{'='*60}")
    print("SUMMARY")
    print(f"{'='*60}")
    print(f"Processed {len(output_files)} language(s) using AccAlign")
    for path in output_files:
        print(f"  - {path}")


if __name__ == "__main__":
    main()
