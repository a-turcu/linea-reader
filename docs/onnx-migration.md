> **DEPRECATED (task 5.3):** LaBSE/simalign-based word alignment was removed. Text is now cut, not aligned. This document is retained as historical reference only.

# Replacing PyTorch with ONNX Runtime for LaBSE Word Alignment

## What is ONNX Runtime?

ONNX (Open Neural Network Exchange) is an open standard format for ML models. ONNX Runtime is Microsoft's inference-only engine — it takes a pre-exported computational graph and runs it with heavy optimization (operator fusion, memory planning, CPU instruction targeting).

Current flow:
```
PyTorch loads model weights → transformers tokenizes → PyTorch runs forward pass → embeddings
```

With ONNX Runtime:
```
ONNX Runtime loads .onnx file → tokenizers tokenizes → ONNX Runtime runs optimized graph → embeddings
```

You export the model once (using PyTorch), then your production Docker image only needs `onnxruntime` to run it. **No PyTorch needed at runtime.**

## Why This Helps Cold Start

Current cold start breakdown (measured locally):
```
spacy import:                  2.46s
simalign import (loads torch): 2.87s  ← eliminated
LaBSE model load:              1.89s  ← faster with ONNX
LaBSE warmup:                  0.13s
spaCy models:                  ~0.10s
```

The `import torch` alone costs 2.15s. `import transformers` adds another 1.4s. ONNX Runtime imports in ~0.3s.

## Size Comparison

### Package Sizes

| Component | Current (PyTorch) | With ONNX |
|-----------|-------------------|-----------|
| `torch` (CPU-only) | ~200 MB | **removed** |
| `transformers` | ~100+ MB | **removed** |
| `onnxruntime` | — | ~15-17 MB |
| **Net savings** | | **~280-580 MB smaller image** |

### Model File Sizes

| Format | Size |
|--------|------|
| PyTorch (`model.safetensors`) | 1.88 GB |
| ONNX FP32 (`model.onnx`) | 1.75 GB |
| ONNX INT8 quantized | ~470 MB (**do not use** — see caveats) |

### Import Time

| | PyTorch | ONNX Runtime |
|---|---------|-------------|
| Import time | ~4.3s (torch + transformers) | ~0.3s |

## Performance: ONNX vs PyTorch on CPU

| Metric | PyTorch CPU | ONNX Runtime CPU |
|--------|-------------|------------------|
| Single inference latency | ~30 ms | ~24 ms (**~20% faster**) |
| Throughput | baseline | **~27% higher** |
| Cold start | slower (large runtime) | faster (lean runtime) |
| Memory usage | higher | lower |

For single-pair word alignment (one sentence pair at a time), ONNX Runtime is consistently faster on CPU.

## How to Convert LaBSE to ONNX

### Option A: Hugging Face Optimum CLI (recommended)

```bash
pip install optimum[onnxruntime]
optimum-cli export onnx --model sentence-transformers/LaBSE --optimize O3 ./labse_onnx/
```

O3 = extended optimizations + GELU approximation (best for CPU).

### Option B: Manual PyTorch export (most control)

```python
import torch
from transformers import AutoModel, AutoTokenizer

model = AutoModel.from_pretrained("sentence-transformers/LaBSE", output_hidden_states=True)
tokenizer = AutoTokenizer.from_pretrained("sentence-transformers/LaBSE")

dummy_input = tokenizer("Hello world", return_tensors="pt")
torch.onnx.export(
    model,
    (dummy_input["input_ids"], dummy_input["attention_mask"]),
    "labse.onnx",
    input_names=["input_ids", "attention_mask"],
    output_names=["last_hidden_state", "pooler_output"],
    dynamic_axes={
        "input_ids": {0: "batch", 1: "sequence"},
        "attention_mask": {0: "batch", 1: "sequence"},
        "last_hidden_state": {0: "batch", 1: "sequence"},
        "pooler_output": {0: "batch"},
    },
    opset_version=14,
)
```

### Option C: Pre-converted model

Available at [onnx-models/LaBSE-onnx](https://huggingface.co/onnx-models/LaBSE-onnx) on HuggingFace. The `sentence-transformers/LaBSE` repo also has ONNX files in its `onnx/` directory.

## What Needs to Change in Code

### simalign's EmbeddingLoader (the hard part)

The `EmbeddingLoader` class in `simalign/simalign/simalign.py` is tightly coupled to PyTorch:

```python
# Current code (lines 57-68)
def get_embed_list(self, sent_batch):
    with torch.no_grad():
        inputs = self.tokenizer(sent_batch, is_split_into_words=True, ...)
        hidden = self.emb_model(**inputs.to(self.device))["hidden_states"]
        outputs = hidden[self.layer]  # ← uses layer 6, not final layer
        return outputs[:, 1:-1, :]
```

This reaches into **intermediate transformer layers** (layer 6 specifically, for better alignment quality). Standard ONNX exports only output `last_hidden_state` (final layer).

### The replacement would look like:

```python
# AFTER (ONNX Runtime)
import onnxruntime as ort
from tokenizers import Tokenizer  # standalone HF tokenizer, ~5 MB

session = ort.InferenceSession("labse.onnx")
tokenizer = Tokenizer.from_file("tokenizer.json")

def get_embed_list(self, sent_batch):
    encoding = self.tokenizer.encode_batch(sent_batch)
    input_ids = np.array([e.ids for e in encoding])
    attention_mask = np.array([e.attention_mask for e in encoding])
    outputs = self.session.run(None, {
        "input_ids": input_ids,
        "attention_mask": attention_mask,
    })
    # outputs[0] = hidden state from target layer, already numpy
    return outputs[0][:, 1:-1, :]
```

### What stays unchanged

The alignment algorithms (Argmax, IterMax, Match, fwd_boost_sel_dep) are pure numpy/scipy/networkx. They operate on cosine similarity matrices and don't touch PyTorch at all. These stay exactly as-is.

## The Layer 6 Problem

This is the main complication. Our simalign config uses `layer=6` because it has better word-level alignment properties than the default layer 8.

Standard ONNX export only gives you the final layer output. To get layer 6, you need one of:

1. **Export with all hidden states as outputs** — increases model size slightly, requires custom export script that names each hidden layer as an output
2. **Modify the model to only output layer 6** — smaller model, but more custom work. Essentially truncate the model after layer 6 during export
3. **Use `last_hidden_state` and accept the quality difference** — the simplest path, but alignment quality may degrade. Needs benchmarking

Option 1 is the safest. The export script would register `hidden_states[6]` as a named output.

## Potential Issues

### Output equivalence
FP32 ONNX export produces outputs within ~1e-5 to 1e-7 of PyTorch. For cosine similarity this is negligible — alignment results should be identical.

### Quantization destroys quality
[Documented case](https://github.com/huggingface/optimum/issues/151): INT8 quantization of a LaBSE model dropped precision from 83.2% to 62.7%. **Do not quantize.** Stick with FP32.

### LaBSE ONNX "different output" reports
[Issue #14422](https://github.com/huggingface/transformers/issues/14422) reported different outputs, but that was about a custom fine-tuned model with a classification head using Python control flow. The base LaBSE used for embeddings does not have this problem.

### Tokenizer compatibility
LaBSE uses a SentencePiece-based tokenizer. The standalone `tokenizers` library from HuggingFace can load the `tokenizer.json` file without the full `transformers` package. Well-supported.

## Effort Estimate

| Task | Effort |
|------|--------|
| Export LaBSE to ONNX with layer 6 output | ~2-4 hours |
| Modify `EmbeddingLoader` in simalign fork | ~2-4 hours |
| Update Dockerfile (remove torch/transformers, add onnxruntime) | ~1 hour |
| Validate alignment quality against known pairs | ~2-4 hours |
| **Total** | **~1-2 days** |

## Recommended Approach

1. Export LaBSE to ONNX FP32 with `optimum-cli export onnx --optimize O3`
2. Handle the layer 6 issue (export with hidden states, or benchmark last layer)
3. Modify `simalign/simalign/simalign.py` `EmbeddingLoader` to use ONNX Runtime
4. Keep tokenizer files (no full `transformers` needed)
5. Keep alignment algorithms completely unchanged
6. Remove `torch` and `transformers` from Docker deps
7. Validate alignment output against known sentence pairs
8. **Do NOT quantize** — risk to alignment quality is too high

## Sources

- [sentence-transformers/LaBSE on HuggingFace](https://huggingface.co/sentence-transformers/LaBSE)
- [LaBSE ONNX Backend Discussion](https://huggingface.co/sentence-transformers/LaBSE/discussions/12)
- [onnx-models/LaBSE-onnx](https://huggingface.co/onnx-models/LaBSE-onnx)
- [LaBSE Quantization Quality Issue](https://github.com/huggingface/optimum/issues/151)
- [LaBSE ONNX Different Output Issue](https://github.com/huggingface/transformers/issues/14422)
- [Sentence Transformers ONNX Efficiency Docs](https://sbert.net/docs/sentence_transformer/usage/efficiency.html)
- [Export a Model to ONNX with Optimum](https://huggingface.co/docs/optimum/exporters/onnx/usage_guides/export_a_model)
- [SimAlign GitHub](https://github.com/cisnlp/simalign)
- [SimAlign Paper](https://arxiv.org/abs/2004.08728)
