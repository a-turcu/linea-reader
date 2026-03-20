/**
 * LLM-based word alignment using gpt-oss-120b on Groq.
 *
 * Replaces SimAlign (GPU server) with LLM API calls for fully serverless alignment.
 * Uses the optimized word-mapping prompt with low reasoning effort.
 *
 * Each sentence is aligned individually (b=1) with retry + exponential backoff
 * on rate limit (429) and server errors (5xx).
 */

import type { RawAlignment, GradedPair, GroqUsage } from '@/types/translation';

const LLM_BASE = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1';
const LLM_URL = `${LLM_BASE}/chat/completions`;
const MODEL = 'openai/gpt-oss-120b';

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;

/** Max sentences aligned concurrently to avoid flooding Groq with 429s. */
const CONCURRENCY_LIMIT = 5;

/**
 * Max source tokens per alignment call.  Longer sentences are chunked and
 * each chunk is aligned independently, then results are merged.
 */
const MAX_ALIGN_TOKENS = 60;

/** Retries for the validation pass (empty-content recovery). */
const VALIDATION_RETRIES = 2;

const SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given numbered source and target tokens, output the alignment as index pairs.

Format:
- One alignment per line: src_index -> tgt_index
- For multiple targets: src_index -> tgt_index, tgt_index
- If two source words map to the same target, write two separate lines
- Skip words with no semantic match
- Use ONLY the numbers from the input

Patterns to handle:
- Separable verbs (Dutch/German): each part -> the target verb index, on separate lines
- Compound words: one source index -> all target indices with commas
- Compound tenses: align auxiliary and participle to their respective targets
- Clitics/reflexives: each clitic -> what it semantically represents
- Idioms: align the closest word pairs, skip unmappable words

Example — separable verb:
Source (nl): 0:Ik 1:bel 2:je 3:morgen 4:op
Target (en): 0:I 1:will 2:call 3:you 4:tomorrow

0 -> 0
1 -> 2
2 -> 3
3 -> 4
4 -> 2

Example — compound word:
Source (nl): 0:De 1:fietsenstalling 2:was 3:vol
Target (en): 0:The 1:bicycle 2:parking 3:area 4:was 5:full

0 -> 0
1 -> 1, 2, 3
2 -> 4
3 -> 5`;

// ── Response parsing ──

interface AlignmentPair {
  src: number;
  tgt: number;
}

function parseAlignmentResponse(
  raw: string,
  srcLen: number,
  tgtLen: number
): AlignmentPair[] {
  const pairs: AlignmentPair[] = [];

  for (const line of raw.split('\n')) {
    const match = line.match(/^(\d+)\s*->\s*(.+)$/);
    if (!match) continue;

    const srcIdx = parseInt(match[1], 10);
    if (srcIdx >= srcLen) continue;

    for (const part of match[2].split(',')) {
      const tgtIdx = parseInt(part.trim(), 10);
      if (!isNaN(tgtIdx) && tgtIdx < tgtLen) {
        pairs.push({ src: srcIdx, tgt: tgtIdx });
      }
    }
  }

  return pairs;
}

// ── Convert to RawAlignment format ──

function pairsToRawAlignment(pairs: AlignmentPair[]): RawAlignment {
  const tuples: [number, number][] = pairs.map(p => [p.src, p.tgt]);
  const graded: GradedPair[] = pairs.map(p => ({
    src: p.src,
    tgt: p.tgt,
    score: 0.9,       // LLM alignments are semantic — high confidence default
    gap: 0.1,         // Above the 0.05 threshold → confident
    confident: true,
  }));

  return {
    fwd: tuples,
    primary: tuples,
    graded,
  };
}

// ── Groq API call with retry ──

async function callGroqAlignment(
  apiKey: string,
  srcTokens: string[],
  tgtTokens: string[],
  sourceLang: string,
): Promise<{ content: string; usage: GroqUsage }> {
  const src = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const tgt = tgtTokens.map((t, i) => `${i}:${t}`).join(' ');
  const userPrompt = `Align these words:\nSource (${sourceLang}): ${src}\nTarget (en): ${tgt}`;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      // Exponential backoff with jitter
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      const delay = baseDelay + jitter;
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    const resp = await fetch(LLM_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.0,
        max_completion_tokens: 4096,
        reasoning_effort: 'medium',
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        // Treat empty content as retryable — Groq occasionally returns 200 with no content
        lastError = new Error('Groq returned empty content');
        continue;
      }
      const usage: GroqUsage = {
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.total_tokens ?? 0,
        model: MODEL,
      };
      return { content, usage };
    }

    const status = resp.status;
    const errBody = await resp.text().catch(() => '');

    // Retry on rate limit or server errors
    if (status === 429 || status >= 500) {
      lastError = new Error(`Groq ${status}: ${errBody.slice(0, 200)}`);
      // Parse Retry-After header if present
      const retryAfter = resp.headers.get('retry-after');
      if (retryAfter && attempt < MAX_RETRIES) {
        const retryMs = parseInt(retryAfter, 10) * 1000;
        if (!isNaN(retryMs) && retryMs > 0 && retryMs <= MAX_DELAY_MS) {
          await new Promise(resolve => setTimeout(resolve, retryMs));
        }
      }
      continue;
    }

    // Non-retryable error
    throw new Error(`Groq API error ${status}: ${errBody.slice(0, 200)}`);
  }

  throw lastError ?? new Error('Groq alignment failed after retries');
}

// ── Concurrency helper ──

/**
 * Like Promise.allSettled but limits how many tasks run at once.
 * Takes an array of thunks (zero-arg functions returning a promise).
 */
async function settleWithConcurrency<T>(
  tasks: (() => Promise<T>)[],
  limit: number,
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < tasks.length) {
      const i = nextIndex++;
      try {
        results[i] = { status: 'fulfilled', value: await tasks[i]() };
      } catch (reason) {
        results[i] = { status: 'rejected', reason };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, () => worker()));
  return results;
}

// ── Public API ──

export interface SentenceToAlign {
  srcTokens: string[];
  tgtTokens: string[];
  sourceLang: string;
}

export interface AlignmentResult {
  alignment: RawAlignment;
  durationMs: number;
  usage: GroqUsage;
  warnings?: string[];
}

/**
 * Align a single sentence pair using LLM.
 * Long sentences (> MAX_ALIGN_TOKENS source tokens) are split into chunks,
 * each chunk aligned independently, then results merged with adjusted indices.
 */
export async function alignSentence(
  apiKey: string,
  sentence: SentenceToAlign,
): Promise<AlignmentResult> {
  const { srcTokens, tgtTokens, sourceLang } = sentence;

  // Short sentence — single call
  if (srcTokens.length <= MAX_ALIGN_TOKENS) {
    const start = performance.now();
    const { content, usage } = await callGroqAlignment(apiKey, srcTokens, tgtTokens, sourceLang);
    const pairs = parseAlignmentResponse(content, srcTokens.length, tgtTokens.length);
    return { alignment: pairsToRawAlignment(pairs), durationMs: performance.now() - start, usage };
  }

  // Long sentence — chunk and merge
  const start = performance.now();
  const allPairs: AlignmentPair[] = [];
  const totalUsage: GroqUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0, model: MODEL };

  const numChunks = Math.ceil(srcTokens.length / MAX_ALIGN_TOKENS);

  for (let c = 0; c < numChunks; c++) {
    const srcStart = c * MAX_ALIGN_TOKENS;
    const srcEnd = Math.min(srcStart + MAX_ALIGN_TOKENS, srcTokens.length);
    const srcChunk = srcTokens.slice(srcStart, srcEnd);

    // Proportional target range
    const tgtStart = Math.round((srcStart / srcTokens.length) * tgtTokens.length);
    const tgtEnd = Math.round((srcEnd / srcTokens.length) * tgtTokens.length);
    const tgtChunk = tgtTokens.slice(tgtStart, tgtEnd);

    if (srcChunk.length === 0 || tgtChunk.length === 0) continue;

    try {
      const { content, usage } = await callGroqAlignment(apiKey, srcChunk, tgtChunk, sourceLang);
      const chunkPairs = parseAlignmentResponse(content, srcChunk.length, tgtChunk.length);

      // Offset indices back to original positions
      for (const p of chunkPairs) {
        allPairs.push({ src: p.src + srcStart, tgt: p.tgt + tgtStart });
      }

      totalUsage.promptTokens += usage.promptTokens;
      totalUsage.completionTokens += usage.completionTokens;
      totalUsage.totalTokens += usage.totalTokens;
      totalUsage.model = usage.model;
    } catch (error) {
      // Log but continue with remaining chunks — partial alignment is better than none
      console.warn(`Alignment chunk ${c + 1}/${numChunks} failed:`, error instanceof Error ? error.message : error);
    }
  }

  return {
    alignment: pairsToRawAlignment(allPairs),
    durationMs: performance.now() - start,
    usage: totalUsage,
  };
}

/**
 * Align multiple sentences with bounded concurrency.
 * Returns results in the same order as input.
 * Failed sentences get empty alignments (graceful degradation).
 *
 * After the initial pass, sentences that returned empty alignments (200 OK
 * but unparseable content) are retried individually with exponential backoff.
 * HTTP-level failures from alignSentence are not retried here — alignSentence
 * already handles those internally via callGroqAlignment.
 */
export async function alignSentencesBatch(
  apiKey: string,
  sentences: SentenceToAlign[],
): Promise<AlignmentResult[]> {
  // First pass: align sentences with bounded concurrency
  const settled = await settleWithConcurrency(
    sentences.map(s => () => alignSentence(apiKey, s)),
    CONCURRENCY_LIMIT,
  );

  const output: AlignmentResult[] = settled.map((r, i) => {
    if (r.status === 'fulfilled') return r.value;

    // HTTP-level failure — log and return empty alignment (no retry here)
    console.error(
      `Alignment failed for sentence ${i} (${sentences[i].srcTokens.slice(0, 5).join(' ')}...):`,
      r.reason?.message ?? r.reason
    );
    return {
      alignment: { fwd: [], primary: [], graded: [] },
      durationMs: 0,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, model: MODEL },
    };
  });

  // Validation pass: retry sentences that succeeded HTTP-wise but got empty alignments
  for (let i = 0; i < output.length; i++) {
    if (output[i].alignment.fwd.length > 0) continue;

    // Only retry if the first-pass result was a fulfilled (200 OK) response
    // with empty parsed alignments — not HTTP failures (those already logged above)
    if (settled[i].status !== 'fulfilled') continue;

    const sentence = sentences[i];
    let succeeded = false;

    for (let attempt = 0; attempt < VALIDATION_RETRIES; attempt++) {
      // Exponential backoff with jitter
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));

      try {
        const retryResult = await alignSentence(apiKey, sentence);
        if (retryResult.alignment.fwd.length > 0) {
          output[i] = retryResult;
          succeeded = true;
          break;
        }
        // alignSentence returned empty again — loop for next attempt
      } catch {
        // alignSentence threw (HTTP error after its own retries) — stop immediately,
        // don't compound retry loops
        break;
      }
    }

    if (!succeeded) {
      output[i] = {
        ...output[i],
        warnings: [
          `Alignment returned empty results after ${VALIDATION_RETRIES} retries for: ${sentence.srcTokens.slice(0, 5).join(' ')}`,
        ],
      };
    }
  }

  return output;
}
