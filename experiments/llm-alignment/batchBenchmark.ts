/**
 * Batch size benchmark for LLM alignment.
 *
 * Tests gpt-oss-120b (low reasoning) with optimized word-mapping prompt on a
 * real page from Oorlogswinter (33 sentences). Compares batch sizes:
 *   1 (sentence-by-sentence), 5, 10, 15, 33 (full page)
 *
 * Reports: latency, tokens, cost, alignment quality vs single baseline.
 *
 * Usage:
 *   npx tsx experiments/llm-alignment/batchBenchmark.ts
 *   npx tsx experiments/llm-alignment/batchBenchmark.ts --sizes=1,5,10
 */

import { tokenize } from './tokenizer';
import type { AlignmentPair } from './types';
import { readFileSync } from 'fs';

// ── Load env ──
function loadEnv() {
  try {
    const content = readFileSync('/home/alex/projects/reader/server/.env', 'utf-8');
    for (const line of content.split('\n')) {
      const match = line.replace(/\r$/, '').match(/^(\w+)=(.+)$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  } catch { /* */ }
}
loadEnv();

type ReasoningEffort = 'low' | 'medium' | 'high' | 'none';

interface GroqResponse {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

async function callGroq(
  systemPrompt: string,
  userPrompt: string,
  maxCompletionTokens: number,
  reasoningEffort: ReasoningEffort = 'none',
): Promise<GroqResponse> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY not found');

  const body: Record<string, unknown> = {
    model: 'openai/gpt-oss-120b',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.0,
    max_completion_tokens: maxCompletionTokens,
  };

  if (reasoningEffort !== 'none') body.reasoning_effort = reasoningEffort;

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Groq API returned empty content');

  const usage = data.usage ?? {};
  return {
    content,
    usage: {
      prompt_tokens: usage.prompt_tokens ?? 0,
      completion_tokens: usage.completion_tokens ?? 0,
      total_tokens: usage.total_tokens ?? 0,
    },
  };
}

const REASONING: ReasoningEffort = 'low';

// ── Test data: real page from Oorlogswinter ──

interface SentencePair {
  source: string;
  translation: string;
  srcTokens: string[];
  tgtTokens: string[];
}

const RAW_PAIRS: [string, string][] = [
  ['Het was zondag.', 'It was Sunday.'],
  ['De trekkersstroom was stilgevallen.', 'The stream of refugees had come to a standstill.'],
  ['De straatweg was leeg.', 'The highway was empty.'],
  ['Michiel zat ernaar te kijken vanuit de erker.', 'Michiel was watching from the bay window.'],
  ['Er werd weinig gesproken bij hen thuis sinds die donderdagmorgen.', 'There had been little conversation at their home since that Thursday morning.'],
  ['Niemand had er zin in.', 'No one felt like it.'],
  ['Alleen Jochem kwetterde er nog lustig op los.', 'Only Jochem was still chattering away cheerfully.'],
  ['Als je goed luisterde, kon je een zacht gebrom horen dat langzaam sterker werd.', 'If you listened closely, you could hear a soft rumble that was slowly getting louder.'],
  ['Daar kwamen ze weer, de bommenwerpers, die hun lading dood en schrik gingen uitgooien boven de Duitse steden.', 'There they came again, the bombers, which were going to drop their load of death and fear over the German cities.'],
  ["'Lekker,' gromde Michiel.' Ik hoop dat ze goed raak gooien.'", "'Great,' Michiel grumbled, 'I hope they hit their target.'"],
  ["'Denk eens aan al die arme, onschuldige vrouwen en kin...,' begon zijn moeder.", "'Just think of all those poor, innocent women and child...,' his mother began."],
  ["Ze dacht ineens aan een gesprek over hetzelfde onderwerp, met vader er nog bij.", "She suddenly thought of a conversation about the same subject, with her husband still present."],
  ["'Zij zijn begonnen,' had hij gezegd.", "'They started it,' he had said,"],
  ["' Eigen schuld.'", "' Serves them right.'"],
  ["Voelde zij nu ook de wraakgevoelens die je hard en onverschillig maakten tegenover het lijden van vrouwen en kinderen, als dat Duitse vrouwen en kinderen waren?", "Did she now also feel the desire for revenge that made you hard and indifferent to the suffering of women and children, when they were German women and children?"],
  ["Ze weifelde.", "She wavered."],
  ["'Kijk nou eens,' riep Michiel ineens.", "'Look now,' Michiel exclaimed suddenly."],
  ["Ze kwamen allemaal toelopen en keken uit het raam.", "They all came to look and gazed out the window."],
  ["In de verte, een kilometer verderop langs de straatweg, zag het ineens zwart van de mensen.", "In the distance, a kilometer further along the highway, it was suddenly black with people."],
  ["Een mierenhoop die dichterbij kwam en die steeds uitbarstinkjes had in de richting van de tuinhekken.", "A swarm of ants that was coming closer and had occasional outbursts in the direction of the garden fences."],
  ["En de tuinen vulden zich met mensen die vanuit de huizen naar buiten kwamen.", "And the gardens filled with people who came out of the houses."],
  ["'Wat is daar aan de hand?'", "'What's going on there?'"],
  ["Het verschijnsel kwam naderbij.", "The phenomenon was getting closer."],
  ["Ook de Van Beusekoms gingen naar buiten.", "The Van Beusekoms also went outside."],
  ["En toen zagen ze het: mannen, duizenden mannen, die in rijen van vijf, zes, in hun richting liepen.", "And then they saw it: men, thousands of men, walking in rows of five or six in their direction."],
  ["Ze hadden koffertjes en tassen bij zich.", "They had small suitcases and bags with them."],
  ["Talloze Duitse soldaten, het geweer aan de schouder, zwermden om hen heen en bewaakten hen.", "Countless German soldiers, with their rifles on their shoulders, swarmed around them and guarded them."],
  ["Maar ze konden niet verhinderen dat de mannen naar de tuinen liepen en het voedsel aannamen, dat de dorpelingen hun aanreikten.", "But they couldn't prevent the men from walking into the gardens and accepting the food that the villagers offered them."],
  ["'Die mannen zijn uitgehongerd,' zei mevrouw Van Beusekom.", "'Those men are starving,' said Mrs. Van Beusekom."],
  ["'Kijk eens hoe ze de boterhammen weggrissen.'", "'Look how they're snatching the sandwiches.'"],
  ["'Zien jullie die man, daar rechts, achter die lange, met die groene sjaal.", "'See that man, over there on the right, behind that tall one with the green scarf.'"],
  ["Hij raapte net een boterham op uit de modder en zette zo zijn tanden erin.'", "'He just picked up a sandwich from the mud and took a bite.'"],
  ["'Waarom hebben die mensen zo'n honger, mama?' vroeg Jochem.", "'Why are those people so hungry, mom?' Jochem asked."],
];

const SENTENCES: SentencePair[] = RAW_PAIRS.map(([src, tgt]) => ({
  source: src,
  translation: tgt,
  srcTokens: tokenize(src),
  tgtTokens: tokenize(tgt),
}));

// ── Optimized prompt (from optimizedWordMapping.ts) ──

const SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given source and target tokens, align each source word to its best target match.

Format:
- One source word per line: source_word -> target_word
- A source word may map to multiple targets: source_word -> target1, target2
- NEVER combine multiple source words with commas on the left of ->
- If two source words map to the same target, write two separate lines
- Skip words with no semantic match
- Use the EXACT words from the input

Patterns to handle:
- Separable verbs (Dutch/German): each part -> the target verb, on separate lines
- Compound words: one source word -> all target equivalents with commas
- Compound tenses: align auxiliary and participle to their respective targets
- Clitics/reflexives: each clitic -> what it semantically represents
- Idioms: align the closest word pairs, skip unmappable words

Example — separable verb (both parts map to same target):
Source (nl): Ik bel je morgen op
Target (en): I will call you tomorrow

Ik -> I
bel -> call
je -> you
morgen -> tomorrow
op -> call

Example — compound word (one source, multiple targets):
Source (nl): De fietsenstalling was vol
Target (en): The bicycle parking area was full

De -> The
fietsenstalling -> bicycle, parking, area
was -> was
vol -> full

Example — compound tense (auxiliary skipped, participle carries meaning):
Source (it): Mi sono svegliato presto stamattina
Target (en): I woke up early this morning

Mi -> I
svegliato -> woke, up
presto -> early
stamattina -> this, morning`;

// ── Prompt builders ──

function buildSingleUserPrompt(sp: SentencePair): string {
  return `Align these words:
Source (nl): ${sp.srcTokens.join(' ')}
Target (en): ${sp.tgtTokens.join(' ')}`;
}

function buildBatchUserPrompt(sentences: SentencePair[]): string {
  const parts = sentences.map((sp, i) => {
    return `[${i + 1}]
Source (nl): ${sp.srcTokens.join(' ')}
Target (en): ${sp.tgtTokens.join(' ')}`;
  });
  return `Align each sentence pair. For each, output the sentence number on its own line, then the alignments.

${parts.join('\n\n')}`;
}

// ── Parsing ──

function resolveIndex(word: string, tokens: string[], usedIndices: Set<number>): number {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === word && !usedIndices.has(i)) return i;
  }
  const lower = word.toLowerCase();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower && !usedIndices.has(i)) return i;
  }
  const clean = lower.replace(/['']/g, '');
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase().replace(/['']/g, '') === clean && !usedIndices.has(i)) return i;
  }
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower) return i;
  }
  return -1;
}

function parseAlignments(raw: string, sp: SentencePair): AlignmentPair[] {
  const pairs: AlignmentPair[] = [];
  const usedSrc = new Set<number>();
  const usedTgt = new Set<number>();

  for (const line of raw.split('\n')) {
    const arrowMatch = line.match(/^(.+?)\s*->\s*(.+)$/);
    if (!arrowMatch) continue;

    const srcWords = arrowMatch[1].split(',').map(w => w.trim()).filter(Boolean);
    const tgtWords = arrowMatch[2].split(',').map(w => w.trim()).filter(Boolean);

    const srcIndices: number[] = [];
    const tgtIndices: number[] = [];

    for (const w of srcWords) {
      const idx = resolveIndex(w, sp.srcTokens, usedSrc);
      if (idx >= 0) { srcIndices.push(idx); usedSrc.add(idx); }
    }
    for (const w of tgtWords) {
      const idx = resolveIndex(w, sp.tgtTokens, usedTgt);
      if (idx >= 0) { tgtIndices.push(idx); usedTgt.add(idx); }
    }

    for (const s of srcIndices) {
      for (const t of tgtIndices) {
        pairs.push({ src: s, tgt: t });
      }
    }
  }

  return pairs;
}

function parseBatchedResponse(raw: string, sentences: SentencePair[]): AlignmentPair[][] {
  const sectionRegex = /\[(\d+)\]/g;
  const matches = [...raw.matchAll(sectionRegex)];

  const sections: string[] = [];

  if (matches.length === 0) {
    // Fallback: split by double newline
    const blocks = raw.split(/\n\n+/);
    for (const block of blocks) {
      if (sections.length >= sentences.length) break;
      const lines = block.trim().split('\n').filter(l => l.match(/^.+?\s*->\s*.+$/));
      if (lines.length > 0) sections.push(lines.join('\n'));
    }
  } else {
    for (let i = 0; i < matches.length; i++) {
      const startIdx = matches[i].index! + matches[i][0].length;
      const endIdx = i + 1 < matches.length ? matches[i + 1].index! : raw.length;
      sections.push(raw.slice(startIdx, endIdx).trim());
    }
  }

  return sentences.map((sp, i) => parseAlignments(sections[i] ?? '', sp));
}

// ── Comparison helpers ──

function pairKey(p: AlignmentPair): string { return `${p.src}-${p.tgt}`; }

function jaccard(a: AlignmentPair[], b: AlignmentPair[]): number {
  const setA = new Set(a.map(pairKey));
  const setB = new Set(b.map(pairKey));
  let overlap = 0;
  for (const p of setA) if (setB.has(p)) overlap++;
  const union = setA.size + setB.size - overlap;
  return union > 0 ? overlap / union : 1;
}

function formatAlignment(pairs: AlignmentPair[], sp: SentencePair, indent = '    '): string {
  if (pairs.length === 0) return `${indent}(no alignments)`;
  const bySource = new Map<number, number[]>();
  for (const p of pairs) {
    if (!bySource.has(p.src)) bySource.set(p.src, []);
    bySource.get(p.src)!.push(p.tgt);
  }
  return [...bySource].sort((a, b) => a[0] - b[0])
    .map(([srcIdx, tgtIndices]) => {
      const src = sp.srcTokens[srcIdx] ?? `?${srcIdx}`;
      const tgts = [...new Set(tgtIndices)].sort((a, b) => a - b)
        .map(i => sp.tgtTokens[i] ?? `?${i}`).join(', ');
      return `${indent}${src} -> ${tgts}`;
    }).join('\n');
}

// ── Pricing ──
const PRICING = { input: 0.15, output: 0.60 }; // per M tokens
function costFromUsage(u: { prompt_tokens: number; completion_tokens: number }): number {
  return (u.prompt_tokens / 1e6) * PRICING.input + (u.completion_tokens / 1e6) * PRICING.output;
}

// ── Run a batch of a given size ──

interface BatchSizeResult {
  batchSize: number;
  totalMs: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalCost: number;
  totalPairs: number;
  perSentencePairs: AlignmentPair[][];  // indexed by global sentence index
  apiCalls: number;
}

async function runBatchSize(batchSize: number): Promise<BatchSizeResult> {
  const perSentencePairs: AlignmentPair[][] = new Array(SENTENCES.length);
  let totalPromptTokens = 0, totalCompletionTokens = 0, totalCost = 0, totalPairs = 0;

  const totalStart = performance.now();

  // Split sentences into batches
  for (let batchStart = 0; batchStart < SENTENCES.length; batchStart += batchSize) {
    const batchEnd = Math.min(batchStart + batchSize, SENTENCES.length);
    const batch = SENTENCES.slice(batchStart, batchEnd);

    if (batch.length === 1) {
      // Single sentence
      const resp = await callGroq(SYSTEM_PROMPT, buildSingleUserPrompt(batch[0]), 4096, REASONING);
      const pairs = parseAlignments(resp.content, batch[0]);
      perSentencePairs[batchStart] = pairs;
      totalPromptTokens += resp.usage.prompt_tokens;
      totalCompletionTokens += resp.usage.completion_tokens;
      totalCost += costFromUsage(resp.usage);
      totalPairs += pairs.length;
    } else {
      // Batched
      const maxTokens = Math.min(batch.length * 500, 16384);
      const resp = await callGroq(SYSTEM_PROMPT, buildBatchUserPrompt(batch), maxTokens, REASONING);
      const batchPairs = parseBatchedResponse(resp.content, batch);
      for (let j = 0; j < batch.length; j++) {
        perSentencePairs[batchStart + j] = batchPairs[j];
        totalPairs += batchPairs[j].length;
      }
      totalPromptTokens += resp.usage.prompt_tokens;
      totalCompletionTokens += resp.usage.completion_tokens;
      totalCost += costFromUsage(resp.usage);
    }
  }

  const totalMs = performance.now() - totalStart;
  const apiCalls = Math.ceil(SENTENCES.length / batchSize);

  return { batchSize, totalMs, totalPromptTokens, totalCompletionTokens, totalCost, totalPairs, perSentencePairs, apiCalls };
}

// ── Main ──

async function main() {
  const args = process.argv.slice(2);
  const sizesArg = args.find(a => a.startsWith('--sizes='));
  const BATCH_SIZES = sizesArg
    ? sizesArg.replace('--sizes=', '').split(',').map(Number)
    : [1, 5, 10, 15, 33];

  console.log(`\n╔═══════════════════════════════════════════════════════════════════════════╗`);
  console.log(`║  Batch Size Benchmark: LLM Alignment                                    ║`);
  console.log(`║  Model: gpt-oss-120b, Reasoning: low, Prompt: optimized word-mapping    ║`);
  console.log(`║  Page: Oorlogswinter, ${SENTENCES.length} sentences, batch sizes: ${BATCH_SIZES.join(', ')}${' '.repeat(Math.max(0, 17 - BATCH_SIZES.join(', ').length))}║`);
  console.log(`╚═══════════════════════════════════════════════════════════════════════════╝\n`);

  const results: BatchSizeResult[] = [];

  for (const size of BATCH_SIZES) {
    const label = size === 1 ? 'sentence-by-sentence' : `batch=${size}`;
    console.log(`─── Running ${label} (${Math.ceil(SENTENCES.length / size)} API calls) ─────────────────────────────\n`);

    const start = performance.now();
    const result = await runBatchSize(size);
    results.push(result);

    console.log(`  ${Math.round(result.totalMs)}ms total, ${result.totalPairs} pairs, ${result.totalPromptTokens}+${result.totalCompletionTokens} tok, $${result.totalCost.toFixed(4)}`);

    // Show per-sentence pair counts
    const counts = result.perSentencePairs.map((p, i) => `${p.length}`);
    console.log(`  Per-sentence pairs: [${counts.join(', ')}]`);
    console.log();
  }

  // ── Summary table ──
  console.log('═══════════════════════════════════════════════════════════════════════════');
  console.log('  SUMMARY');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  const baseline = results.find(r => r.batchSize === 1);

  // Header
  const cols = results.map(r => r.batchSize === 1 ? 'single' : `b=${r.batchSize}`);
  console.log(`  ${''.padEnd(22)} ${cols.map(c => c.padStart(10)).join(' ')}`);
  console.log(`  ${'─'.repeat(22 + cols.length * 11)}`);

  // API calls
  console.log(`${'  API calls'.padEnd(24)} ${results.map(r => String(r.apiCalls).padStart(10)).join(' ')}`);

  // Latency
  console.log(`${'  Total latency'.padEnd(24)} ${results.map(r => (Math.round(r.totalMs) + 'ms').padStart(10)).join(' ')}`);
  console.log(`${'  Latency/sentence'.padEnd(24)} ${results.map(r => (Math.round(r.totalMs / SENTENCES.length) + 'ms').padStart(10)).join(' ')}`);

  // Tokens
  console.log(`${'  Prompt tokens'.padEnd(24)} ${results.map(r => String(r.totalPromptTokens).padStart(10)).join(' ')}`);
  console.log(`${'  Completion tokens'.padEnd(24)} ${results.map(r => String(r.totalCompletionTokens).padStart(10)).join(' ')}`);
  console.log(`${'  Compl tok/sentence'.padEnd(24)} ${results.map(r => String(Math.round(r.totalCompletionTokens / SENTENCES.length)).padStart(10)).join(' ')}`);

  // Cost
  console.log(`${'  Cost (this page)'.padEnd(24)} ${results.map(r => ('$' + r.totalCost.toFixed(4)).padStart(10)).join(' ')}`);

  // Pairs
  console.log(`${'  Total pairs'.padEnd(24)} ${results.map(r => String(r.totalPairs).padStart(10)).join(' ')}`);
  console.log(`${'  Pairs/sentence'.padEnd(24)} ${results.map(r => (r.totalPairs / SENTENCES.length).toFixed(1).padStart(10)).join(' ')}`);

  // Jaccard vs baseline
  if (baseline) {
    console.log(`${'  Jaccard vs single'.padEnd(24)} ${results.map(r => {
      if (r === baseline) return '1.000'.padStart(10);
      const jaccards = SENTENCES.map((_, i) => jaccard(baseline.perSentencePairs[i], r.perSentencePairs[i]));
      const avg = jaccards.reduce((a, b) => a + b, 0) / jaccards.length;
      return avg.toFixed(3).padStart(10);
    }).join(' ')}`);

    // Jaccard breakdown: % of sentences with J >= 0.9, >= 0.7, < 0.7
    console.log(`${'  J>=0.9 (good)'.padEnd(24)} ${results.map(r => {
      if (r === baseline) return '100%'.padStart(10);
      const jaccards = SENTENCES.map((_, i) => jaccard(baseline.perSentencePairs[i], r.perSentencePairs[i]));
      const pct = (jaccards.filter(j => j >= 0.9).length / jaccards.length * 100).toFixed(0) + '%';
      return pct.padStart(10);
    }).join(' ')}`);

    console.log(`${'  J<0.7 (poor)'.padEnd(24)} ${results.map(r => {
      if (r === baseline) return '0%'.padStart(10);
      const jaccards = SENTENCES.map((_, i) => jaccard(baseline.perSentencePairs[i], r.perSentencePairs[i]));
      const pct = (jaccards.filter(j => j < 0.7).length / jaccards.length * 100).toFixed(0) + '%';
      return pct.padStart(10);
    }).join(' ')}`);
  }

  // Cost savings vs single
  if (baseline) {
    console.log(`${'  Cost vs single'.padEnd(24)} ${results.map(r => {
      if (r === baseline) return '100%'.padStart(10);
      return ((r.totalCost / baseline.totalCost * 100).toFixed(0) + '%').padStart(10);
    }).join(' ')}`);

    console.log(`${'  Latency vs single'.padEnd(24)} ${results.map(r => {
      if (r === baseline) return '100%'.padStart(10);
      return ((r.totalMs / baseline.totalMs * 100).toFixed(0) + '%').padStart(10);
    }).join(' ')}`);
  }

  // ── Book extrapolation ──
  console.log(`\n  ${'─'.repeat(22 + cols.length * 11)}`);
  console.log(`  Book extrapolation (300 pages, 9000 sentences):\n`);

  console.log(`${'  API calls/book'.padEnd(24)} ${results.map(r => {
    const calls = Math.ceil(9000 / r.batchSize) ;
    return String(calls).padStart(10);
  }).join(' ')}`);

  console.log(`${'  Cost/book'.padEnd(24)} ${results.map(r => {
    const costPerSent = r.totalCost / SENTENCES.length;
    return ('$' + (costPerSent * 9000).toFixed(2)).padStart(10);
  }).join(' ')}`);

  console.log(`${'  Time/book (seq)'.padEnd(24)} ${results.map(r => {
    const msPerSent = r.totalMs / SENTENCES.length;
    const minutes = (msPerSent * 9000) / 1000 / 60;
    return (minutes.toFixed(0) + ' min').padStart(10);
  }).join(' ')}`);

  console.log();

  // ── Per-sentence detail for worst Jaccard cases ──
  if (baseline && results.length > 1) {
    console.log('═══════════════════════════════════════════════════════════════════════════');
    console.log('  WORST AGREEMENT CASES (J < 0.7 for any batch size)');
    console.log('═══════════════════════════════════════════════════════════════════════════\n');

    const nonBaseline = results.filter(r => r !== baseline);
    const sentenceJaccards = SENTENCES.map((sp, i) => {
      const perSize = nonBaseline.map(r => ({
        size: r.batchSize,
        j: jaccard(baseline.perSentencePairs[i], r.perSentencePairs[i]),
        pairs: r.perSentencePairs[i],
      }));
      return { idx: i, sp, perSize, minJ: Math.min(...perSize.map(p => p.j)) };
    });

    const worst = sentenceJaccards.filter(s => s.minJ < 0.7).sort((a, b) => a.minJ - b.minJ);

    if (worst.length === 0) {
      console.log('  All sentences have J >= 0.7 across all batch sizes!\n');
    } else {
      for (const w of worst.slice(0, 10)) {
        const sp = w.sp;
        console.log(`  [${w.idx + 1}] "${sp.source.slice(0, 60)}..."`);
        console.log(`       src: ${sp.srcTokens.join(' ')}`);
        console.log(`       tgt: ${sp.tgtTokens.join(' ')}`);
        console.log(`       single (${baseline.perSentencePairs[w.idx].length} pairs):`);
        console.log(formatAlignment(baseline.perSentencePairs[w.idx], sp, '         '));
        for (const ps of w.perSize) {
          const marker = ps.j < 0.7 ? ' !' : ps.j < 0.9 ? ' ~' : '  ';
          console.log(`       b=${ps.size}${marker} J=${ps.j.toFixed(2)} (${ps.pairs.length} pairs):`);
          console.log(formatAlignment(ps.pairs, sp, '         '));
        }
        console.log();
      }
    }
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
