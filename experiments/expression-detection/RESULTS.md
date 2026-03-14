# Expression Detection Experiment — Results

**Date:** 2026-03-14
**Model:** Groq gpt-oss-120b
**Gold set:** 135 sentences, 117 expressions, 5 languages

## Key Finding

**Single-sentence mode is the only viable approach.** Batching causes catastrophic recall degradation.

## Overall Results

| Mode | Precision | Recall | Exact Matches | API Calls |
|------|-----------|--------|---------------|-----------|
| **Single** | 47.4% | **77.8%** | 91/117 | 135 |
| Batch-5 | 54.2% | 11.1% | 13/117 | 27 |
| Batch-10 | 75.0% | 7.7% | 9/117 | 14 |

Batching reduces API calls by 5-10x but misses 89-92% of expressions. The higher precision in batched modes is an artifact — the model barely detects anything, so the few it finds are correct.

## Per-Language Results (Single Mode)

| Language | Precision | Recall | Expressions Found |
|----------|-----------|--------|-------------------|
| French | 51.7% | **90.9%** | 30/33 |
| Dutch | 55.8% | 76.3% | 29/38 |
| Italian | 45.5% | 74.1% | 20/27 |
| Spanish | 35.0% | 63.6% | 7/11 |
| German | 27.8% | 62.5% | 5/8 |

**French** has the best recall (90.9%) — the model reliably finds French idioms and collocations. **Dutch** and **Italian** perform well (74-76% recall). **Spanish** and **German** have lower recall (62-64%), likely due to smaller/less diverse test data (German had only 15 sentences from one book with very long paragraphs).

**Precision is uniformly low (28-56%)** across all languages — the model over-detects, flagging regular verb phrases, prepositional phrases, and compound tenses as expressions when they're compositional.

## Common Failure Modes

### False Positives (low precision)
- **Compound tenses** flagged as expressions (e.g., "had gelezen" = past perfect, not an expression)
- **Regular prepositional phrases** (e.g., "in de kamer" = in the room)
- **Compositional verb + preposition** (e.g., "kijkt naar" = looks at)
- **Regular reflexive verbs** (e.g., "si sveglio" = he woke up)
- **Adjective + noun pairs** (e.g., "grote ogen" = big eyes)

### False Negatives (missed expressions)
- Some separable verbs with long distances between parts
- Idioms embedded in complex sentence structures
- Less common collocations

## Recommendation for Production

**Use single-sentence mode** for expression detection. The 47% precision means roughly half of detections are false positives, but this can be addressed by:

1. **Tightening the prompt** — add explicit rules to exclude compound tenses, regular prepositional phrases, and compositional verb+preposition combinations
2. **Post-filtering** — programmatically remove known false positive patterns (e.g., auxiliary verb + past participle)
3. **Confidence thresholding** — if the model can be prompted to output confidence scores, filter by threshold

The 78% recall is good enough to meaningfully improve the alignment experience — most real expressions will be detected and grouped.

## Cost Implications

At ~1 API call per sentence, expression detection adds the same number of Groq calls as alignment. Given gpt-oss-120b's speed and the short prompts (source tokens only, no translation), latency should be <500ms per sentence. Running in parallel with alignment means no added wall-clock time.

## Next Steps

1. Improve precision by refining the prompt with explicit exclusion rules
2. Implement the merge algorithm in `alignmentUtils.ts`
3. Update rendering components (`AlignedSentence.tsx`, `InterlinearSentence.tsx`) for source-side group highlighting
4. Add `/api/detect-expressions` endpoint
5. Wire into the two-phase translation pipeline as phase 3
