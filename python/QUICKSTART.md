# Quick Start Guide

Get started with neural alignment in 30 seconds.

## Installation

Dependencies are already configured. Just make sure you have `uv` installed:

```bash
# Install uv (if not already installed)
curl -LsSf https://astral.sh/uv/install.sh | sh
```

## Test It Out

### Option 1: Single Command Test

```bash
cd python
uv run test_aligner.py "Ik wil een boterham eten."
```

First run will:
1. Install all dependencies automatically
2. Download the mBERT model (~500MB)
3. Run the alignment

**Expected output:**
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

### Option 2: Interactive Mode

```bash
cd python
uv run test_aligner.py
```

Then type Dutch sentences and see alignments instantly.

### Option 3: Run All Examples

```bash
cd python
uv run examples.py
```

## How It Works

1. **Google Translate** translates the Dutch text to English
2. **SimAlign** (neural alignment) maps each Dutch word to its English translation
3. Results maintain original word order for interlinear reading

## Try Different Examples

```bash
uv run test_aligner.py "De kat slaapt op de bank"
uv run test_aligner.py "Ik kom morgen terug"
uv run test_aligner.py "Hij heeft het boek gisteren gelezen"
```

## What's Next?

- Read the full [README.md](README.md) for detailed documentation
- Explore `aligner.py` to see the implementation
- Integrate with the web application
- Try different alignment methods (itermax, inter, mwmf)

## Troubleshooting

**Slow first run?**
- Model download (~500MB) happens once
- Subsequent runs are much faster

**Translation errors?**
- Check internet connection (needed for Google Translate)
- Rate limiting: wait a few seconds between requests

**Import errors?**
- Run `uv sync` to ensure all dependencies are installed
