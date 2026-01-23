"""
Compute similarity matrices using AccAlign with sentence context.

This version embeds the full sentence and extracts word embeddings from
the contextualized representations (like SimAlign does).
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


def load_multilang_data(lang: str) -> list[dict]:
    """Load sentence pairs from multilang JSON file."""
    data_dir = Path(__file__).parent / "data" / "multilang"
    file_path = data_dir / f"{lang}_en.json"
    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f)["sentences"]


class AccAlignEmbedderV2:
    """Extract contextualized word embeddings using LaBSE with AccAlign adapter."""

    def __init__(self, adapter_path: Path, device: str = "cpu", layer: int = 6):
        self.device = torch.device(device)
        self.layer = layer

        print("Loading LaBSE model with AccAlign adapter...")
        self.model = AutoAdapterModel.from_pretrained(
            "sentence-transformers/LaBSE",
            output_hidden_states=True
        )
        self.tokenizer = AutoTokenizer.from_pretrained("sentence-transformers/LaBSE")

        print(f"Loading adapter from {adapter_path}...")
        self.model.load_adapter(str(adapter_path), load_as="alignment_adapter")
        self.model.set_active_adapters("alignment_adapter")

        self.model.eval()
        self.model.to(self.device)
        print(f"Model loaded (using layer {layer})!")

    def get_word_embeddings_contextualized(self, words: list[str]) -> np.ndarray:
        """
        Get contextualized embeddings by encoding the full word sequence.

        This matches how SimAlign extracts embeddings - tokenize each word,
        concatenate, get contextualized embeddings, then average subwords per word.
        """
        # Tokenize each word separately to track word boundaries
        word_tokens = [self.tokenizer.tokenize(word) for word in words]

        # Build word-to-subword mapping
        all_tokens = []
        word_to_subword_indices = []
        for word_idx, tokens in enumerate(word_tokens):
            start_idx = len(all_tokens)
            all_tokens.extend(tokens)
            end_idx = len(all_tokens)
            word_to_subword_indices.append((start_idx, end_idx))

        # Encode the full sequence
        # Add special tokens manually to match expected format
        input_ids = [self.tokenizer.cls_token_id]
        input_ids.extend(self.tokenizer.convert_tokens_to_ids(all_tokens))
        input_ids.append(self.tokenizer.sep_token_id)

        inputs = {
            "input_ids": torch.tensor([input_ids]).to(self.device),
            "attention_mask": torch.ones(1, len(input_ids)).to(self.device),
        }

        with torch.no_grad():
            outputs = self.model(**inputs)

        # Get layer embeddings (skip CLS token at position 0)
        hidden_states = outputs.hidden_states[self.layer][0]  # [seq_len, hidden_dim]

        # Average subwords for each word
        word_embeddings = []
        for start_idx, end_idx in word_to_subword_indices:
            # +1 to account for CLS token
            subword_embeds = hidden_states[start_idx + 1:end_idx + 1]
            word_embed = subword_embeds.mean(dim=0).cpu().numpy()
            word_embeddings.append(word_embed)

        return np.array(word_embeddings)

    def compute_similarity_matrix(self, src_words: list[str], tgt_words: list[str]) -> np.ndarray:
        """Compute cosine similarity matrix between source and target words."""
        src_embeds = self.get_word_embeddings_contextualized(src_words)
        tgt_embeds = self.get_word_embeddings_contextualized(tgt_words)

        sim_matrix = cosine_similarity(src_embeds, tgt_embeds)
        sim_matrix = (sim_matrix + 1.0) / 2.0  # Scale to 0-1

        return sim_matrix


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--lang", type=str, default="nl", choices=SUPPORTED_LANGS + ["all"])
    parser.add_argument("--layer", type=int, default=6)
    args = parser.parse_args()

    langs = SUPPORTED_LANGS if args.lang == "all" else [args.lang]

    embedder = AccAlignEmbedderV2(ADAPTER_PATH, device="cpu", layer=args.layer)

    for lang in langs:
        print(f"\n{'='*60}")
        print(f"Processing {lang.upper()}-English (AccAlign v2, layer {args.layer})")
        print(f"{'='*60}")

        sentences = load_multilang_data(lang)
        results = {
            "lang": lang,
            "target_lang": "en",
            "model": f"AccAlign v2 (layer {args.layer})",
            "layer": args.layer,
            "sentences": []
        }

        for sent in sentences:
            src_tokens = sent.get("src_tokens") or sent["source"].split()
            tgt_tokens = sent.get("tgt_tokens") or sent["translation"].split()

            print(f"[{sent['id']}] {sent['source'][:50]}...")

            sim_matrix = embedder.compute_similarity_matrix(src_tokens, tgt_tokens)

            results["sentences"].append({
                "id": sent["id"],
                "source": sent["source"],
                "translation": sent["translation"],
                "src_tokens": src_tokens,
                "tgt_tokens": tgt_tokens,
                "sim_matrix": sim_matrix.tolist(),
            })

        output_dir = Path(__file__).parent / "data" / "multilang"
        output_path = output_dir / f"{lang}_en_matrices_accalign_v2.json"
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2, ensure_ascii=False)
        print(f"Saved to {output_path}")


if __name__ == "__main__":
    main()
