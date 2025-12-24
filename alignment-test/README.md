# Word Alignment Test

This folder contains a test implementation of the simalign word alignment algorithm.

## Purpose

Test word alignment between Dutch source text and English translations to see if we can use this for improving the interlinear translation display.

## Setup

```bash
# Install dependencies using uv
uv pip install -e .
```

## Usage

```bash
python test_alignment.py
```

## Test Case

**Source (Dutch):**
> Lang leek Ajax als een gewond dier richting de Klassieker te strompelen, waar een hongerig Feyenoord op ze stond te wachten.

**Translation 1 (Natural):**
> For a long time Ajax looked like a wounded animal staggering towards the Classic, while a hungry Feyenoord was waiting for them.

**Translation 2 (Literal/Word-for-word):**
> Long seemed Ajax as a wounded animal towards the Classic to stagger, where a hungry Feyenoord on them stood to wait.

## Algorithm

Uses simalign with mBERT (multilingual BERT) to compute word alignments based on contextual embeddings.
