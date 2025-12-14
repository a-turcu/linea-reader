# Neural Alignment for Interlinear Reading

This is a Python implementation of interlinear translation using **Google Translate** for translation and **SimAlign** for neural word alignment.

## Overview

This approach improves upon the previous LLM-based method by:
1. Using Google Translate for high-quality translation
2. Using neural alignment (SimAlign with mBERT) to map words between source and translation
3. Providing more accurate word-level correspondences

## Quick Start

### Prerequisites

- Python 3.12+
- [uv](https://github.com/astral-sh/uv) (fast Python package installer)

### Installation

The project uses `uv` for dependency management. All dependencies are already configured in `pyproject.toml`.

### Usage

There are three easy ways to test the alignment:

#### 1. Command-line test (single sentence)

```bash
uv run test_aligner.py "Ik wil een boterham eten."
```

Output:
```
Original: Ik wil een boterham eten.
Translation: I want to eat a sandwich.

Word-by-word alignment:
------------------------------------------------------------
Ik                   → I
wil                  → want
een                  → a
boterham             → sandwich
eten                 → eat
------------------------------------------------------------
```

#### 2. Interactive mode

```bash
uv run test_aligner.py
```

Then enter Dutch text interactively. Type `quit` to exit.

#### 3. Run examples

```bash
uv run examples.py
```

Runs through several test cases demonstrating different linguistic patterns.

## How It Works

### Architecture

1. **Translation** (`googletrans` library)
   - Translates Dutch text to English using Google Translate API
   - High-quality, production-ready translations

2. **Tokenization** (`aligner.py:tokenize()`)
   - Simple regex-based tokenization preserving apostrophes
   - Pattern: `\b[\w']+\b`

3. **Neural Alignment** (`simalign` library)
   - Uses multilingual BERT (mBERT) to create semantic embeddings
   - Aligns words based on contextual similarity
   - Supports 104 languages
   - Three alignment methods:
     - `itermax`: Iterative maximum matching (default, best balance)
     - `inter`: Nearest-neighbor matching (fastest)
     - `mwmf`: Graph-based matching (most accurate, requires NetworkX)

4. **Interlinear Output**
   - Maps each source word to its aligned translation
   - Maintains original word order
   - Handles one-to-many alignments (single source word → multiple target words)

### Example Flow

```
Input: "Ik wil een boterham eten."

1. Translate with Google Translate
   → "I want to eat a sandwich."

2. Tokenize both sentences
   Source: ['Ik', 'wil', 'een', 'boterham', 'eten']
   Target: ['I', 'want', 'to', 'eat', 'a', 'sandwich']

3. Neural alignment with SimAlign
   Alignments: {
     0: [0],      # Ik → I
     1: [1],      # wil → want
     2: [4],      # een → a
     3: [5],      # boterham → sandwich
     4: [3]       # eten → eat
   }

4. Build interlinear pairs
   Ik → I
   wil → want
   een → a
   boterham → sandwich
   eten → eat
```

## API Reference

### `InterlinearAligner` Class

```python
from aligner import InterlinearAligner

# Initialize
aligner = InterlinearAligner(
    src_lang='nl',              # Source language (ISO 639-1 code)
    tgt_lang='en',              # Target language
    alignment_method='itermax'  # 'itermax', 'inter', or 'mwmf'
)

# Create interlinear translation
result = aligner.create_interlinear("Ik eet brood")

# Result structure:
{
    'original': 'Ik eet brood',
    'translated': 'I eat bread',
    'aligned': [
        {'original': 'Ik', 'translation': 'I'},
        {'original': 'eet', 'translation': 'eat'},
        {'original': 'brood', 'translation': 'bread'}
    ],
    'src_tokens': ['Ik', 'eet', 'brood'],
    'tgt_tokens': ['I', 'eat', 'bread'],
    'alignments': {0: [0], 1: [1], 2: [2]}
}

# Pretty print
aligner.print_interlinear(result)
```

### Key Methods

- **`create_interlinear(text)`**: Main method that translates and aligns
- **`translate_text(text)`**: Just translate (no alignment)
- **`align_words(src_tokens, tgt_tokens)`**: Just align (requires pre-tokenized input)
- **`print_interlinear(result)`**: Pretty-print results

## Alignment Methods Comparison

| Method | Speed | Accuracy | Use Case |
|--------|-------|----------|----------|
| `inter` | Fastest | Good | Quick prototyping |
| `itermax` | Medium | Better | **Default - best balance** |
| `mwmf` | Slowest | Best | High-accuracy applications |

## Performance Considerations

- **First run**: Model download (~500MB for mBERT) - happens automatically
- **Subsequent runs**: Model loads from cache (~2-3 seconds)
- **Alignment speed**: ~1-2 seconds per sentence on CPU
- **GPU support**: Automatically uses GPU if available (via PyTorch)

## Advantages Over LLM Method

1. **No API costs** (except Google Translate, which is free for low volume)
2. **Better translation quality** (Google Translate vs Groq's Llama)
3. **More accurate alignments** (neural alignment vs dictionary-based)
4. **Supports 104 languages** (via mBERT)
5. **Offline capable** (after model download, only translation needs internet)

## Limitations

- Requires internet for Google Translate
- First-time model download is large (~500MB)
- Slower than the LLM approach (~2-3 seconds vs <1 second)
- Alignment quality depends on translation quality

## Customization

### Change alignment method

```python
aligner = InterlinearAligner(alignment_method='mwmf')  # More accurate
```

### Different language pair

```python
aligner = InterlinearAligner(src_lang='fr', tgt_lang='en')  # French to English
```

### Use your own translations

```python
aligner = InterlinearAligner()
src_tokens = ['Ik', 'eet', 'brood']
tgt_tokens = ['I', 'eat', 'bread']
alignments = aligner.align_words(src_tokens, tgt_tokens)
```

## Troubleshooting

### Model download fails
- Check internet connection
- Models are cached in `~/.cache/huggingface/`
- Manual download: The model is `bert-base-multilingual-cased` from Hugging Face

### Translation errors
- Google Translate may rate-limit requests
- For production use, consider Google Cloud Translation API (official, paid)

### Alignment looks wrong
- Try different alignment methods (`inter`, `itermax`, `mwmf`)
- Check if translation is correct first
- Some word alignments are inherently ambiguous (e.g., idioms)

## Next Steps

- Integrate with the web application
- Add caching for translations and alignments
- Create API endpoint similar to existing `/api/translate`
- Benchmark against the LLM approach
