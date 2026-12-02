/**
 * Generate no-key sample book bundles → public/samples/<lang>.json
 *
 * Requires: GROQ_API_KEY in the environment, grouping sidecar on GROUP_SIDECAR_URL
 * (default http://localhost:8001).
 * Usage: GROQ_API_KEY=gsk_... npm run build:samples -- [nl de fr it es]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SAMPLE_SOURCES, SAMPLE_TARGET_WORDS, sampleBookId } from '../src/lib/samples/config';
import { cleanGutenbergText, takeExcerpt } from '../src/lib/samples/gutenbergText';
import { buildTokens, splitSentences, selectionForToken } from '../src/lib/tokens';
import { generateChain } from '../src/lib/translation/generateChain';
import { calculateCostUsd } from '../src/lib/pricing';
import type { SampleBundle, SampleSource } from '../src/types/sample';
import type { GroupResponse } from '../src/types/group';
import type { ChainResponse } from '../src/types/chain';
import type { Paragraph } from '../src/types/book';

const API_KEY = process.env.GROQ_API_KEY ?? '';
const SIDECAR = process.env.GROUP_SIDECAR_URL ?? 'http://localhost:8001';
const MIRRORS = ['https://www.gutenberg.org/cache/epub', 'https://aleph.pglaf.org/cache/epub'];
const CHAIN_MODEL = 'openai/gpt-oss-120b';
const SKIP_POS = new Set(['NUM', 'PROPN']);
const CONCURRENCY = 8;
const MAX_FAILURE_RATE = 0.01;

async function fetchGutenberg(id: number): Promise<string> {
  for (const base of MIRRORS) {
    const r = await fetch(`${base}/${id}/pg${id}.txt`).catch(() => null);
    if (r?.ok) {
      const text = await r.text();
      if (text.includes('*** START OF')) return text;
    }
  }
  throw new Error(`Could not download Gutenberg #${id}`);
}

async function group(lang: string, text: string): Promise<GroupResponse> {
  const r = await fetch(`${SIDECAR}/group`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lang, text }),
  });
  if (!r.ok) throw new Error(`Sidecar ${r.status}: ${await r.text()}`);
  return (await r.json()) as GroupResponse;
}

async function withRetry<T>(fn: () => Promise<T>, label: string, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw new Error(`${label}: ${e instanceof Error ? e.message : e}`);
      await new Promise(res => setTimeout(res, 2000 * i));
    }
  }
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

async function buildOne(src: SampleSource): Promise<void> {
  console.log(`\n[${src.lang}] ${src.title}`);
  const raw = await fetchGutenberg(src.gutenbergId);
  const texts = takeExcerpt(cleanGutenbergText(raw, src.startMarker), SAMPLE_TARGET_WORDS);
  const paragraphs: Paragraph[] = texts.map((originalText, index) => ({ index, originalText, status: 'completed' }));
  console.log(`  ${paragraphs.length} paragraphs, ${texts.join(' ').split(/\s+/).length} words`);

  const groupings: Record<string, GroupResponse> = {};
  const jobs: { key: string; cacheKey: string; lemma: string; surface: string; sentence: string }[] = [];
  for (const p of paragraphs) {
    const sentences = splitSentences(p.originalText);
    for (let si = 0; si < sentences.length; si++) {
      const key = `${p.index}:${si}`;
      const sentence = sentences[si].trim();
      groupings[key] = await withRetry(() => group(src.lang, sentence), `group ${key}`);
      const seen = new Set<string>();
      for (const tok of buildTokens(sentence, groupings[key], key)) {
        if (tok.kind !== 'word' || (tok.tokenPos && SKIP_POS.has(tok.tokenPos))) continue;
        const sel = selectionForToken(tok);
        if (seen.has(sel.cacheKey)) continue;
        seen.add(sel.cacheKey);
        jobs.push({ key, sentence, ...sel });
      }
    }
  }
  console.log(`  ${Object.keys(groupings).length} sentences grouped, ${jobs.length} chains to generate`);

  const chains: Record<string, ChainResponse> = {};
  const failed: string[] = [];
  let done = 0;
  let cost = 0;
  await pool(jobs, CONCURRENCY, async j => {
    const id = `${j.key}:${j.cacheKey}`;
    try {
      const started = Date.now();
      const { chain, usage, violations, retried } = await withRetry(
        () => generateChain(API_KEY, j.lemma, j.sentence, src.lang, undefined, j.surface, CHAIN_MODEL),
        id,
      );
      const costUsd = calculateCostUsd(usage);
      cost += costUsd;
      chains[id] = { ...chain, usage, costUsd, latencyMs: Date.now() - started, violations, retried };
    } catch (e) {
      failed.push(`${id} (${e instanceof Error ? e.message : e})`);
    }
    if (++done % 50 === 0) console.log(`  ${done}/${jobs.length} ($${cost.toFixed(3)})`);
  });

  // A few words (e.g. abbreviations, archaic forms) can't produce a valid chain;
  // the reader shows "not available" for those. Anything more points to a real problem.
  if (failed.length > jobs.length * MAX_FAILURE_RATE) {
    throw new Error(`[${src.lang}] ${failed.length} chains failed, bundle NOT written:\n  ${failed.join('\n  ')}`);
  }
  if (failed.length) console.warn(`  skipped ${failed.length} chains:\n  ${failed.join('\n  ')}`);

  const bundle: SampleBundle = {
    version: 1,
    book: {
      id: sampleBookId(src.lang),
      title: src.title,
      author: src.author,
      sourceLanguage: src.lang,
      source: `https://www.gutenberg.org/ebooks/${src.gutenbergId}`,
    },
    paragraphs,
    groupings,
    chains,
  };
  const out = path.join('public', 'samples', `${src.lang}.json`);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(bundle));
  console.log(`  wrote ${out} — ${Object.keys(chains).length} chains, $${cost.toFixed(3)}`);
}

async function main() {
  if (!API_KEY) throw new Error('GROQ_API_KEY is not set');
  const health = await fetch(`${SIDECAR}/health`).catch(() => null);
  if (!health) throw new Error(`Grouping sidecar not reachable at ${SIDECAR}`);

  const wanted = process.argv.slice(2);
  const sources = wanted.length ? SAMPLE_SOURCES.filter(s => wanted.includes(s.lang)) : SAMPLE_SOURCES;
  for (const src of sources) await buildOne(src);
}

main().catch(e => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
