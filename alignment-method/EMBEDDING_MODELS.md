# Embedding Models for Word Alignment - Research Handoff

**Date**: January 23, 2025
**Status**: Research complete, ready for implementation testing
**Previous Work**: See `HANDOFF.md` for alignment method findings (LaBSE baseline)

---

## Context

We're exploring alternative embedding models for word-level alignment in a bilingual reader app. Currently using **LaBSE** via SimAlign. Goal: find models that may improve alignment quality for European languages.

**Target Languages**: English, Dutch, German, Spanish, Italian, French

---

## Models to Test

### 1. LaBSE Layer 6 (Optimization of Current)

**Why**: Research shows layer 6 outputs outperform final layer for word alignment.

| Metric | Final Layer | Layer 6 |
|--------|-------------|---------|
| AER | 18.8% | Potentially better |

**Key Finding**: Paper ["Multilingual Sentence Transformer as A Multilingual Word Aligner"](https://arxiv.org/abs/2301.12140) (EMNLP 2022) found:
- Layer 6 embeddings are more language-agnostic at word level
- Fine-tuning with adapters (1% params) achieves 16.1% AER (SOTA)

**Implementation**:
```python
from transformers import AutoModel, AutoTokenizer

model = AutoModel.from_pretrained('sentence-transformers/LaBSE', output_hidden_states=True)
tokenizer = AutoTokenizer.from_pretrained('sentence-transformers/LaBSE')

def get_layer6_embeddings(text):
    inputs = tokenizer(text, return_tensors='pt')
    outputs = model(**inputs)
    # hidden_states is tuple of (embedding_layer, layer1, ..., layer12)
    layer_6 = outputs.hidden_states[6]  # 0-indexed, so index 6 = layer 6
    return layer_6[0]  # [seq_len, hidden_dim]
```

---

### 2. AccAlign - Fine-tuned LaBSE (SOTA Word Aligner)

**Why**: Pre-trained checkpoint specifically fine-tuned for word alignment. Achieves **16.1% AER** (state-of-the-art).

**Repository**: [github.com/sufenlp/AccAlign](https://github.com/sufenlp/AccAlign)

**Paper**: ["Multilingual Sentence Transformer as A Multilingual Word Aligner"](https://aclanthology.org/2022.findings-emnlp.215/) (EMNLP 2022)

| Metric | Vanilla LaBSE | AccAlign (fine-tuned) |
|--------|---------------|----------------------|
| AER | 18.8% | **16.1%** |
| Parameters updated | - | ~1% (adapters only) |

**Checkpoint Download**:
- Adapter checkpoint: [Google Drive](https://drive.google.com/open?id=1eB8aWd4iM6DSQWJZOA5so4rB4MCQQyQf)
- Base model: `sentence-transformers/LaBSE`

**Tested Language Pairs** (in paper):
- En-De (German) ✓
- En-Fr (French) ✓
- En-Ro (Romanian)
- En-Fa (Farsi)
- En-Zh (Chinese)
- En-Ja (Japanese)
- En-Sv (Swedish)

**Key Feature**: Achieves SOTA on **zero-shot language pairs** not seen during fine-tuning (Dutch, Italian, Spanish should work).

**Requirements**:
```
Python 3.7
adapter-transformers==4.16.2
torch==1.9.0
```

**Usage**:
```bash
# Clone repo
git clone https://github.com/sufenlp/AccAlign.git
cd AccAlign

# Download adapter checkpoint to checkpoints/
# Run alignment
bash run_align.sh
```

**Integration Notes**:
- Uses `adapter-transformers` library (fork of HuggingFace transformers)
- Adapter weights are small (~few MB) on top of LaBSE
- May need to adapt their extraction code for our pipeline

---

### 4. Multilingual E5 (`intfloat/multilingual-e5-base`)

**Why**: Microsoft's 2024 model, trained on 1B multilingual pairs, outperforms LaBSE on bitext mining.

| Variant | Layers | Embedding Dim | Languages |
|---------|--------|---------------|-----------|
| small | 12 | 384 | 100+ |
| base | 12 | 768 | 100+ |
| large | 24 | 1024 | 100+ |

**Paper**: [Multilingual E5 Text Embeddings: A Technical Report](https://arxiv.org/abs/2402.05672) (Feb 2024)

**Key Features**:
- Contrastive pre-training on 1B multilingual text pairs
- Strong cross-lingual alignment built into training
- Competitive with LaBSE on bitext mining despite being general-purpose

**Implementation**:
```python
from sentence_transformers import SentenceTransformer
import torch

model = SentenceTransformer('intfloat/multilingual-e5-base')

def get_token_embeddings(text):
    # Tokenize
    encoded = model.tokenize([text])

    # Get embeddings without pooling
    with torch.no_grad():
        output = model.forward(encoded)

    # token_embeddings: [1, seq_len, 768]
    return output['token_embeddings'][0]
```

**Note**: E5 models expect query prefix for retrieval tasks, but for alignment we use raw text.

---

### 5. mGTE (`Alibaba-NLP/gte-multilingual-base`)

**Why**: SOTA on multilingual retrieval, supports 8192 token context.

| Feature | Value |
|---------|-------|
| Languages | 70+ |
| Max Tokens | 8192 |
| Embedding Dim | 768 |

**HuggingFace**: [Alibaba-NLP/gte-multilingual-base](https://huggingface.co/Alibaba-NLP/gte-multilingual-base)

**Key Features**:
- Trained on both monolingual and cross-lingual datasets
- Long context support (useful for document-level alignment)
- Strong performance on low-resource languages

**Implementation**:
```python
from sentence_transformers import SentenceTransformer

model = SentenceTransformer('Alibaba-NLP/gte-multilingual-base', trust_remote_code=True)

# Similar token extraction as E5
```

---

### 6. paraphrase-multilingual-mpnet-base-v2

**Why**: Best general-purpose multilingual sentence transformer, well-tested.

| Feature | Value |
|---------|-------|
| Languages | 50+ |
| Embedding Dim | 768 |
| Tested On | STS2017 (EN-DE, FR-EN, IT-EN, NL-EN) |

**HuggingFace**: [sentence-transformers/paraphrase-multilingual-mpnet-base-v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-mpnet-base-v2)

**Key Features**:
- Specifically tested on Dutch-English, German-English, etc.
- Good balance of speed and quality
- Mature, well-documented

**Implementation**:
```python
from sentence_transformers import SentenceTransformer

model = SentenceTransformer('paraphrase-multilingual-mpnet-base-v2')
```

---

## Testing Plan

### Phase 0: AccAlign (Highest Priority)

AccAlign is the most promising - it's already fine-tuned for word alignment.

1. **Clone AccAlign repo** and download adapter checkpoint
2. **Adapt their alignment extraction** to work with our test data
3. **Compare against LaBSE baseline** (F1=0.948)
4. If successful, integrate into our pipeline

### Phase 1: Baseline Comparison (Other Models)

Use existing Dutch test data from `data/golden_alignments.json`:

1. **Modify `compute_similarities.py`** to support multiple embedding models
2. **Extract token embeddings** (not sentence embeddings) from each model
3. **Compute similarity matrices** for each model
4. **Run `test_alignment_methods.py`** with `optimal_bidirectional` method
5. **Compare F1/Precision/Recall** against LaBSE baseline (F1=0.948)

### Phase 2: Layer Analysis (LaBSE only)

Test different layers of LaBSE:
- Layers 1, 3, 6, 9, 12 (final)
- Hypothesis: Layer 6 will outperform layer 12

### Phase 3: Cross-Language Validation

If a model beats LaBSE on Dutch:
- Test on German, Italian, French, Spanish
- Look for language-specific patterns

---

## Expected Results

| Model | Expected F1 | Notes |
|-------|-------------|-------|
| LaBSE (current) | 0.948 | Baseline |
| LaBSE Layer 6 | ~0.96? | Based on AER improvements in paper |
| **AccAlign** | ~0.97? | **Best bet** - fine-tuned for word alignment, 16.1% AER |
| multilingual-e5-base | ??? | Newer, may be better |
| mGTE | ??? | Strong multilingual |
| mpnet-v2 | ??? | Well-tested on target pairs |

---

## Implementation Notes

### Token-to-Word Mapping

All models use subword tokenization. For word-level alignment:

```python
def get_word_embeddings(model, tokenizer, words):
    """Get one embedding per word by averaging subword tokens."""
    word_embeddings = []

    for word in words:
        tokens = tokenizer.tokenize(word)
        token_ids = tokenizer.convert_tokens_to_ids(tokens)

        # Get embeddings for these tokens
        inputs = tokenizer(word, return_tensors='pt')
        outputs = model(**inputs)

        # Average subword embeddings (exclude [CLS] and [SEP])
        token_embeds = outputs.last_hidden_state[0, 1:-1, :]
        word_embed = token_embeds.mean(dim=0)
        word_embeddings.append(word_embed)

    return torch.stack(word_embeddings)
```

### Similarity Matrix Computation

Same as current approach:
```python
import torch.nn.functional as F

def compute_similarity_matrix(src_embeds, tgt_embeds):
    # Normalize
    src_norm = F.normalize(src_embeds, p=2, dim=1)
    tgt_norm = F.normalize(tgt_embeds, p=2, dim=1)

    # Cosine similarity
    sim_matrix = torch.mm(src_norm, tgt_norm.t())
    return sim_matrix.numpy()
```

---

## Files to Modify

1. **`compute_similarities.py`** - Add model selection parameter
2. **`alignment_methods.py`** - No changes needed (model-agnostic)
3. **`test_alignment_methods.py`** - Add model comparison output

---

## Dependencies

```bash
# In server/ directory
uv add sentence-transformers transformers torch

# For AccAlign specifically (uses older adapter-transformers)
# May need separate venv or careful version management
pip install adapter-transformers==4.16.2
```

Models will auto-download on first use (~500MB-2GB each).

**Note**: AccAlign uses `adapter-transformers` which may conflict with newer `transformers`. Consider testing AccAlign in isolation first.

---

## References

- [LaBSE as Word Aligner Paper](https://arxiv.org/abs/2301.12140) - Key finding on layer 6
- [AccAlign GitHub](https://github.com/sufenlp/AccAlign) - Fine-tuned LaBSE checkpoint
- [AccAlign Paper (ACL Anthology)](https://aclanthology.org/2022.findings-emnlp.215/) - EMNLP 2022
- [Multilingual E5 Technical Report](https://arxiv.org/abs/2402.05672) - Microsoft 2024
- [mGTE on HuggingFace](https://huggingface.co/Alibaba-NLP/gte-multilingual-base)
- [Sentence Transformers Docs](https://www.sbert.net/docs/sentence_transformer/pretrained_models.html)
- [LaBSE Multilingual Embeddings Overview](https://www.emergentmind.com/topics/language-agnostic-bert-sentence-embedding-labse)
