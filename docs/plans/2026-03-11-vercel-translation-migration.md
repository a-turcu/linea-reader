# Move LLM Translations to Vercel Functions

## Problem

Translation requests currently route through RunPod (serverless GPU), which has multi-second cold starts. Users wait for the RunPod instance to wake up before seeing any translations. The actual Groq LLM call is just an HTTP request — no GPU needed.

## Proposed Architecture

Split the translation pipeline into two paths:

```
FAST PATH (Vercel, no cold start):
  Client → Vercel API route → Groq API → translations (~1.8s/page)
  LLM handles both sentence splitting and translation.

ALIGNMENT (RunPod, deferred):
  Client → Vercel API route → RunPod → SimAlign word alignments
  Uses the original sentences + translations from the fast path.
  Cold start is acceptable here since alignments load in the background.
```

Currently everything goes through RunPod:
```
Client → Vercel proxy → RunPod (cold start!) → spaCy split → Groq → SimAlign → response
```

## Vercel Serverless Function Limits

Researched March 2025. Vercel enables "Fluid Compute" by default for all new projects (since April 2025).

### Timeout / Duration

| Plan       | Default | Maximum |
|------------|---------|---------|
| Hobby      | 300s    | 300s    |
| Pro        | 300s    | 800s    |
| Enterprise | 300s    | 800s    |

Set via `export const maxDuration = <seconds>` in the route file.

Without Fluid Compute (legacy): Hobby 10-60s, Pro 15-300s.

### Memory

| Plan             | Default      | Maximum       |
|------------------|--------------|---------------|
| Hobby            | 2 GB / 1 vCPU | 2 GB / 1 vCPU (fixed) |
| Pro / Enterprise | 2 GB / 1 vCPU | 4 GB / 2 vCPUs |

### Payload Size

- Request body: **4.5 MB** max
- Response body: **4.5 MB** max (streaming bypasses this)
- Translation text payloads are small — not a concern.

### Concurrency

- Hobby/Pro: up to **30,000** concurrent executions
- Enterprise: **100,000+**

### Cold Starts

- Correlated with function bundle size
- Typical Node.js: **200ms–2s** (vs RunPod's multi-second GPU cold starts)
- Fluid Compute pre-warms production deployments

### Streaming

Fully supported on both Node.js and Edge runtimes. Could stream partial translation results back to the client.

### Cost Model (Fluid Compute)

| Metric              | What it measures                        | Hobby (free)   | Pro (overage)         |
|---------------------|-----------------------------------------|----------------|-----------------------|
| Active CPU          | CPU time while code runs (I/O wait excluded) | 4 hrs/month    | $0.128/CPU-hour       |
| Provisioned Memory  | Memory allocated during instance lifetime    | 360 GB-hrs/month | $0.0106/GB-hour      |
| Invocations         | Each request to a function              | 1M/month       | 1M included, $0.60/M  |

**Key**: Waiting for the Groq API response does NOT count as Active CPU. Only actual code execution (parsing response, etc.) is billed as CPU. This makes it very cheap for our use case.

### Outbound HTTP

No restrictions on outbound calls. The function's total execution (including outbound round-trip) must complete within `maxDuration`.

## Approach: LLM Handles Sentence Splitting

Instead of using spaCy for sentence splitting (Python, requires RunPod), have the LLM both split and translate in one call.

### Current flow (spaCy + LLM)

1. spaCy splits raw text into sentences
2. Sentences formatted as numbered list
3. Groq LLM translates each numbered sentence
4. Response parsed, validated, punctuation repaired
5. SimAlign produces word alignments

### Proposed flow (LLM only for translation)

1. Raw paragraph text sent directly to Groq LLM
2. LLM identifies sentence boundaries AND translates
3. Response includes both original sentences and translations
4. Response parsed, validated
5. Alignment requested separately from RunPod (deferred)

### Advantages

- **No cold starts for translations** — Vercel functions start in ~200ms vs RunPod's multi-second delays
- **Eliminates spaCy dependency** from the translation path — no Python needed for the fast path
- **Simplifies orphaned punctuation handling** — spaCy sometimes splits closing quotes (`»`) into separate "sentences" requiring merging logic. An LLM naturally keeps these attached.
- **Simplifies quote normalization** — currently deferred until after spaCy splitting because spaCy needs Unicode quotes for boundary detection. With LLM splitting, this dance goes away.
- **Cheaper** — Vercel CPU billing excludes I/O wait; most time is waiting on Groq
- **Alignment cold starts become invisible** — alignments already load in the background via two-phase translation; users don't wait for them

### Concerns

- **Sentence splitting determinism** — spaCy splits consistently; an LLM might split slightly differently on repeated calls for the same text. Could cause cache misses or alignment mismatches on re-translation.
- **Edge cases** — spaCy handles abbreviations ("Dr. Smith"), ellipses, nested quotes reliably with language-specific models. LLM will generally get these right but has no formal guarantee.
- **Response format change** — the LLM needs to return both original sentences and translations (so alignment can run later). Current format only returns translations since the server already has the originals from spaCy.
- **Tokenization** — currently done server-side in Python (`re.findall(r"[\w'-]+", text, re.UNICODE)`). For alignment, RunPod still needs source/target tokens. The Vercel function could tokenize in JS, or RunPod can tokenize when alignment is requested.
- **Prompt engineering** — need to design a prompt that reliably outputs structured original+translation pairs. Current prompt is well-tuned for numbered translation-only output.

### Feasibility Check

| Concern | Assessment |
|---------|-----------|
| Timeout for batch (50 pages) | 50 × 1.8s = 90s. Well under 300s limit. |
| Payload size | Text translations are small. No issue. |
| Groq API from Vercel | Just HTTP. Works natively. |
| Memory | Minimal — just string processing. |
| Cost | Very low — CPU only for parsing, not I/O wait. |

### Open Questions

- What prompt format works best for combined split+translate? Options:
  - Numbered pairs: `1. [original] | [translation]`
  - JSON output: `[{"original": "...", "translation": "..."}, ...]`
  - Delimiter-separated blocks
- Should tokenization happen in Vercel (JS) or RunPod (Python) during alignment?
- How to handle the transition — keep RunPod translation as fallback during rollout?
- Should we stream Groq responses to show translations incrementally?
