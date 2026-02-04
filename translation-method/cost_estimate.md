# Translation Cost Estimate

## Llama 3.3-70B Versatile on Groq

**Pricing (as of Jan 2026):**
- Input: $0.59 per million tokens
- Output: $0.79 per million tokens

## 90,000 Word Book Estimate

**Assumptions:**
- ~1.3 tokens per word (European languages)
- ~5,300 sentences (avg 17 words/sentence)
- Output includes: original + t4t + w4w for each sentence (3x source text + JSON overhead)

### Token Counts

| Component | Tokens |
|-----------|--------|
| **Input** | |
| System prompt (per batch) | ~250 |
| Source text | ~117,000 |
| Template overhead | ~5,000 |
| **Total Input** | **~150,000** |
| | |
| **Output** | |
| Original sentences | ~117,000 |
| T4T translations | ~117,000 |
| W4W translations | ~117,000 |
| JSON structure | ~40,000 |
| **Total Output** | **~390,000** |

### Cost Calculation

| | Tokens | Rate | Cost |
|---|--------|------|------|
| Input | 0.15M | $0.59/M | **$0.09** |
| Output | 0.39M | $0.79/M | **$0.31** |
| **Total** | | | **~$0.40** |

## Summary

Translating a 90,000 word book with Llama 3.3-70B Versatile on Groq costs approximately **$0.40** (40 cents).

Even with safety margin for batching overhead: **under $1 per book**.
