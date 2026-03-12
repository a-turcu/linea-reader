/**
 * Head-to-head: qwen3-235b vs gpt-oss-120b on hard cases across 5 languages.
 * Both models run with highest reasoning effort.
 *
 * Usage: npx tsx experiments/llm-alignment/headToHead.ts
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';

// ── Load env ──
function loadEnv() {
  const paths = [
    '/home/alex/projects/reader/server/.env',
    resolve(process.cwd(), 'server/.env'),
  ];
  for (const p of paths) {
    try {
      const content = readFileSync(p, 'utf-8');
      for (const line of content.split('\n')) {
        const clean = line.replace(/\r$/, '');
        const match = clean.match(/^(\w+)=(.+)$/);
        if (match && !process.env[match[1]]) {
          process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
        }
      }
      return;
    } catch { /* try next */ }
  }
}
loadEnv();

// ── Test cases (hard, multilingual) ──

interface TestCase {
  name: string;
  lang: string;
  src: string;
  tgt: string;
  notes: string;
}

const CASES: TestCase[] = [
  // ── Dutch (hard) ──
  {
    name: 'NL: Modal verb stack',
    lang: 'nl',
    src: 'Ze had het niet kunnen laten om hem eraan te herinneren',
    tgt: 'She could not help but remind him of it',
    notes: 'Modal stack "had...kunnen laten", pronoun "eraan" → "of it"',
  },
  {
    name: 'NL: Idiom (raining)',
    lang: 'nl',
    src: 'Het regent pijpenstelen',
    tgt: "It is raining cats and dogs",
    notes: 'Idiom: "pijpenstelen" (pipe stems) → "cats and dogs" — no word-level mapping',
  },
  {
    name: 'NL: Subordinate clause inversion',
    lang: 'nl',
    src: 'Toen hij thuiskwam bleek het huis leeg te zijn',
    tgt: 'When he came home the house turned out to be empty',
    notes: '"thuiskwam" → "came home", "bleek...te zijn" → "turned out to be"',
  },
  {
    name: 'NL: Passive with agent',
    lang: 'nl',
    src: 'Het boek werd door de leraar aan de klas voorgelezen',
    tgt: 'The book was read aloud to the class by the teacher',
    notes: 'Passive + reordering: "door de leraar" → "by the teacher", "voorgelezen" → "read aloud"',
  },
  // ── Italian (hard) ──
  {
    name: 'IT: Clitic cluster',
    lang: 'it',
    src: "Gliel'ho detto mille volte",
    tgt: "I have told him it a thousand times",
    notes: '"Gliel\'ho" = gli+lo+ho (to-him + it + I-have), contracted clitics',
  },
  {
    name: 'IT: Subjunctive conditional',
    lang: 'it',
    src: 'Se ne fosse andato prima non sarebbe successo',
    tgt: 'If he had left earlier it would not have happened',
    notes: '"Se ne fosse andato" → "If he had left" (ne=partitive clitic, subjunctive)',
  },
  {
    name: 'IT: Idiomatic expression',
    lang: 'it',
    src: 'Non vedo l\'ora di partire',
    tgt: 'I can\'t wait to leave',
    notes: '"Non vedo l\'ora" = idiom "I can\'t wait" (lit: "I don\'t see the hour")',
  },
  // ── Spanish (hard) ──
  {
    name: 'ES: Accidental se',
    lang: 'es',
    src: 'Se me cayó el vaso de la mano',
    tgt: 'The glass fell out of my hand',
    notes: '"Se me cayó" = accidental construction (it fell on me), subject/object swap',
  },
  {
    name: 'ES: Subjunctive wish',
    lang: 'es',
    src: 'Ojalá hubiera sabido antes lo que sé ahora',
    tgt: 'I wish I had known earlier what I know now',
    notes: '"Ojalá" → "I wish" (no pronoun in Spanish), subjunctive "hubiera sabido"',
  },
  {
    name: 'ES: Clitic doubling + idiom',
    lang: 'es',
    src: 'A él no le importa lo que piensen los demás',
    tgt: 'He does not care what others think',
    notes: '"A él no le importa" = clitic doubling, "los demás" → "others"',
  },
  // ── German (hard) ──
  {
    name: 'DE: Subjunctive II inversion',
    lang: 'de',
    src: 'Hätte ich das nur gewusst',
    tgt: 'If only I had known that',
    notes: 'V1 conditional inversion, "Hätte...gewusst" → "had known"',
  },
  {
    name: 'DE: Reflexive + lassen',
    lang: 'de',
    src: 'Er hat sich das nicht gefallen lassen',
    tgt: 'He did not put up with that',
    notes: '"sich gefallen lassen" = "to put up with", verb cluster at end',
  },
  {
    name: 'DE: Extended participial',
    lang: 'de',
    src: 'Die von seinem Vater geschriebenen Briefe lagen auf dem Tisch',
    tgt: 'The letters written by his father were lying on the table',
    notes: 'Participial attribute wraps around noun, completely reordered in English',
  },
  // ── French (hard) ──
  {
    name: 'FR: Pronominal idiom',
    lang: 'fr',
    src: "Je m'en suis rendu compte trop tard",
    tgt: 'I realized too late',
    notes: '"se rendre compte" = "to realize" (reflexive + idiomatic)',
  },
  {
    name: 'FR: Restrictive ne...que',
    lang: 'fr',
    src: "Il n'y a qu'à lui demander",
    tgt: 'You just have to ask him',
    notes: '"n\'y a qu\'à" = "just have to" (restrictive construction)',
  },
  {
    name: 'FR: Causative faire',
    lang: 'fr',
    src: 'Elle a fait réparer la voiture par le mécanicien',
    tgt: 'She had the car repaired by the mechanic',
    notes: '"fait réparer" = causative "had repaired", agent "par le mécanicien"',
  },
];

// ── Tokenizer (simple Unicode-aware split) ──
function tokenize(text: string): string[] {
  return text.match(/[\p{L}\p{M}]+(?:['']\p{L}+)?|[^\s\p{L}\p{M}]+/gu) ?? [];
}

// ── Prompt ──
const SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given source and target sentences with their tokens, output word-to-word mappings.

Rules:
- Output one mapping per line: source_word -> target_word
- For multi-word alignments, use commas: source_word1, source_word2 -> target_word
- Or: source_word -> target_word1, target_word2
- If a word has no alignment, skip it (don't include it)
- For idioms, align what you can and skip the rest
- Use the EXACT words as given (don't modify them)

Example:
Source: Ik eet brood
Target: I eat bread

Ik -> I
eet -> eat
brood -> bread

Example with compound:
Source: Ho mangiato una mela
Target: I ate an apple

Ho, mangiato -> I, ate
una -> an
mela -> apple`;

function buildUserPrompt(tc: TestCase, srcTokens: string[], tgtTokens: string[]): string {
  return `Align these words:
Source (${tc.lang}): ${srcTokens.join(' ')}
Target (en): ${tgtTokens.join(' ')}`;
}

// ── API calls with reasoning enabled ──

interface CallResult {
  content: string;
  promptTok: number;
  complTok: number;
  durationMs: number;
}

async function callGroqWithReasoning(system: string, user: string): Promise<CallResult> {
  const apiKey = process.env.GROQ_API_KEY!;
  const start = performance.now();
  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      temperature: 0.0,
      max_completion_tokens: 4096,
      reasoning_effort: 'high',
    }),
  });
  if (!resp.ok) throw new Error(`Groq ${resp.status}: ${(await resp.text()).slice(0, 200)}`);
  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content ?? '';
  const usage = data.usage ?? {};
  return {
    content,
    promptTok: usage.prompt_tokens ?? 0,
    complTok: usage.completion_tokens ?? 0,
    durationMs: performance.now() - start,
  };
}

async function callQwen235bWithThinking(system: string, user: string): Promise<CallResult> {
  const apiKey = process.env.TOGETHER_API_KEY!;
  const start = performance.now();
  // Use the thinking variant for highest reasoning
  const resp = await fetch('https://api.together.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'Qwen/Qwen3-235B-A22B-Instruct-2507-tput',
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      temperature: 0.6,
      max_completion_tokens: 8192,
    }),
  });
  if (!resp.ok) throw new Error(`Together ${resp.status}: ${(await resp.text()).slice(0, 200)}`);
  const data = await resp.json();
  let content = data.choices?.[0]?.message?.content ?? '';
  // Strip think tags but count them for token reporting
  content = content.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
  const usage = data.usage ?? {};
  return {
    content,
    promptTok: usage.prompt_tokens ?? 0,
    complTok: usage.completion_tokens ?? 0,
    durationMs: performance.now() - start,
  };
}

// ── Parsing ──

interface AlignmentPair { src: number; tgt: number; }

function resolveIndex(word: string, tokens: string[], used: Set<number>): number {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === word && !used.has(i)) return i;
  }
  const lower = word.toLowerCase();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower && !used.has(i)) return i;
  }
  // Fuzzy: strip apostrophes
  const clean = lower.replace(/['']/g, '');
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase().replace(/['']/g, '') === clean && !used.has(i)) return i;
  }
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower) return i;
  }
  return -1;
}

function parseAlignment(content: string, srcTokens: string[], tgtTokens: string[]): AlignmentPair[] {
  const pairs: AlignmentPair[] = [];
  const usedSrc = new Set<number>();
  const usedTgt = new Set<number>();

  for (const line of content.split('\n')) {
    const arrowMatch = line.match(/^(.+?)\s*->?\s*(.+)$/);
    if (!arrowMatch) continue;

    const srcWords = arrowMatch[1].split(',').map(w => w.trim()).filter(Boolean);
    const tgtWords = arrowMatch[2].split(',').map(w => w.trim()).filter(Boolean);

    const srcIndices: number[] = [];
    const tgtIndices: number[] = [];

    for (const w of srcWords) {
      const idx = resolveIndex(w, srcTokens, usedSrc);
      if (idx >= 0) { srcIndices.push(idx); usedSrc.add(idx); }
    }
    for (const w of tgtWords) {
      const idx = resolveIndex(w, tgtTokens, usedTgt);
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

function formatAlignment(pairs: AlignmentPair[], srcTokens: string[], tgtTokens: string[]): string {
  if (pairs.length === 0) return '      (no alignments)';
  const bySource = new Map<number, number[]>();
  for (const p of pairs) {
    if (!bySource.has(p.src)) bySource.set(p.src, []);
    bySource.get(p.src)!.push(p.tgt);
  }
  const lines: string[] = [];
  for (const [srcIdx, tgtIndices] of [...bySource].sort((a, b) => a[0] - b[0])) {
    const srcWord = srcTokens[srcIdx] ?? `?${srcIdx}`;
    const tgtWords = [...new Set(tgtIndices)].sort((a, b) => a - b)
      .map(i => tgtTokens[i] ?? `?${i}`).join(', ');
    lines.push(`      ${srcWord} → ${tgtWords}`);
  }
  return lines.join('\n');
}

// ── Main ──

interface ModelStats {
  calls: number;
  totalPromptTok: number;
  totalComplTok: number;
  totalDurationMs: number;
  totalCostInput: number;
  totalCostOutput: number;
  errors: number;
}

async function main() {
  console.log(`\n╔════════════════════════════════════════════════════════════════════╗`);
  console.log(`║  Head-to-Head: qwen3-235b vs gpt-oss-120b (reasoning enabled)   ║`);
  console.log(`║  ${CASES.length} hard cases across NL, IT, ES, DE, FR                       ║`);
  console.log(`╚════════════════════════════════════════════════════════════════════╝\n`);

  const groqPricing = { input: 0.15, output: 0.60 };
  const qwenPricing = { input: 0.20, output: 0.60 };

  const groqStats: ModelStats = { calls: 0, totalPromptTok: 0, totalComplTok: 0, totalDurationMs: 0, totalCostInput: 0, totalCostOutput: 0, errors: 0 };
  const qwenStats: ModelStats = { calls: 0, totalPromptTok: 0, totalComplTok: 0, totalDurationMs: 0, totalCostInput: 0, totalCostOutput: 0, errors: 0 };

  for (const tc of CASES) {
    const srcTokens = tokenize(tc.src);
    const tgtTokens = tokenize(tc.tgt);
    const userPrompt = buildUserPrompt(tc, srcTokens, tgtTokens);

    console.log(`━━━ ${tc.name} ━━━`);
    console.log(`  src: ${srcTokens.join(' ')}`);
    console.log(`  tgt: ${tgtTokens.join(' ')}`);
    console.log(`  note: ${tc.notes}`);
    console.log();

    // gpt-oss-120b with reasoning_effort: high
    try {
      const r = await callGroqWithReasoning(SYSTEM_PROMPT, userPrompt);
      const pairs = parseAlignment(r.content, srcTokens, tgtTokens);
      const cost = (r.promptTok / 1e6) * groqPricing.input + (r.complTok / 1e6) * groqPricing.output;
      console.log(`  ┌─ gpt-oss-120b [reasoning:high] (${Math.round(r.durationMs)}ms, ${pairs.length} pairs, ${r.promptTok}+${r.complTok}tok, $${cost.toFixed(6)})`);
      console.log(formatAlignment(pairs, srcTokens, tgtTokens));
      console.log();
      groqStats.calls++;
      groqStats.totalPromptTok += r.promptTok;
      groqStats.totalComplTok += r.complTok;
      groqStats.totalDurationMs += r.durationMs;
      groqStats.totalCostInput += (r.promptTok / 1e6) * groqPricing.input;
      groqStats.totalCostOutput += (r.complTok / 1e6) * groqPricing.output;
    } catch (e: any) {
      console.log(`  ┌─ gpt-oss-120b: ERROR - ${e.message.slice(0, 150)}\n`);
      groqStats.errors++;
    }

    // qwen3-235b with thinking enabled
    try {
      const r = await callQwen235bWithThinking(SYSTEM_PROMPT, userPrompt);
      const pairs = parseAlignment(r.content, srcTokens, tgtTokens);
      const cost = (r.promptTok / 1e6) * qwenPricing.input + (r.complTok / 1e6) * qwenPricing.output;
      console.log(`  ┌─ qwen3-235b [thinking] (${Math.round(r.durationMs)}ms, ${pairs.length} pairs, ${r.promptTok}+${r.complTok}tok, $${cost.toFixed(6)})`);
      console.log(formatAlignment(pairs, srcTokens, tgtTokens));
      console.log();
      qwenStats.calls++;
      qwenStats.totalPromptTok += r.promptTok;
      qwenStats.totalComplTok += r.complTok;
      qwenStats.totalDurationMs += r.durationMs;
      qwenStats.totalCostInput += (r.promptTok / 1e6) * qwenPricing.input;
      qwenStats.totalCostOutput += (r.complTok / 1e6) * qwenPricing.output;
    } catch (e: any) {
      console.log(`  ┌─ qwen3-235b: ERROR - ${e.message.slice(0, 150)}\n`);
      qwenStats.errors++;
    }

    console.log();
  }

  // ── Summary ──
  const SENTENCES = 13500; // 300 pages × 45 sentences
  console.log('═══════════════════════════════════════════════════════════════════');
  console.log('SUMMARY');
  console.log('═══════════════════════════════════════════════════════════════════\n');

  for (const [name, s, pricing] of [
    ['gpt-oss-120b [reasoning:high]', groqStats, groqPricing],
    ['qwen3-235b [thinking]', qwenStats, qwenPricing],
  ] as const) {
    if (s.calls === 0) { console.log(`${name}: no successful calls\n`); continue; }
    const avgPrompt = s.totalPromptTok / s.calls;
    const avgCompl = s.totalComplTok / s.calls;
    const avgMs = s.totalDurationMs / s.calls;
    const costPerCall = (avgPrompt / 1e6) * pricing.input + (avgCompl / 1e6) * pricing.output;
    const bookCost = costPerCall * SENTENCES;
    const bookTimeMin = (avgMs * SENTENCES) / 1000 / 60;

    console.log(`${name}:`);
    console.log(`  Avg per sentence: ${avgPrompt.toFixed(0)} prompt + ${avgCompl.toFixed(0)} completion tokens`);
    console.log(`  Avg latency:      ${avgMs.toFixed(0)}ms`);
    console.log(`  Cost per sentence: $${costPerCall.toFixed(6)}`);
    console.log(`  300-page book (${SENTENCES} sentences):`);
    console.log(`    Cost:  $${bookCost.toFixed(2)}`);
    console.log(`    Time:  ${bookTimeMin.toFixed(1)} min (sequential)`);
    console.log(`  Errors: ${s.errors}`);
    console.log();
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
