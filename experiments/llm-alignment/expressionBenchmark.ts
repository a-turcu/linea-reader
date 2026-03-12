/**
 * Expression-focused benchmark: gpt-oss-120b at all reasoning levels.
 * Tests idioms, phrasal verbs, collocations, compound verbs, fixed expressions.
 *
 * Usage: npx tsx experiments/llm-alignment/expressionBenchmark.ts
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

// ── Test cases: expression-heavy ──

interface TestCase {
  name: string;
  lang: string;
  src: string;
  tgt: string;
  expressions: string[]; // key expressions to watch for
}

const CASES: TestCase[] = [
  // ── Dutch ──
  {
    name: 'NL: Separable verb in subordinate',
    lang: 'nl',
    src: 'Ik weet niet waarom hij de deur opendeed',
    tgt: 'I do not know why he opened the door',
    expressions: ['opendeed → opened (separable: open+deed)'],
  },
  {
    name: 'NL: Double separable + idiom',
    lang: 'nl',
    src: 'Hij nam het haar heel erg kwalijk',
    tgt: 'He held it very much against her',
    expressions: ['kwalijk nemen → to hold against (separable idiom)', 'heel erg → very much'],
  },
  {
    name: 'NL: Fixed expression + er-compound',
    lang: 'nl',
    src: 'Ze had er geen zin meer in',
    tgt: 'She did not feel like it anymore',
    expressions: ['er...zin in hebben → to feel like (fixed expression with er-compound)', 'geen...meer → not...anymore'],
  },
  {
    name: 'NL: Pronominal adverb split',
    lang: 'nl',
    src: 'Daar heb ik nog nooit van gehoord',
    tgt: 'I have never heard of that',
    expressions: ['daar...van → of that (split pronominal adverb "daarvan")', 'nog nooit → never'],
  },
  // ── Italian ──
  {
    name: 'IT: Farcela idiom',
    lang: 'it',
    src: 'Non ce la faccio più a sopportarlo',
    tgt: "I can't take it anymore to bear him",
    expressions: ["non ce la faccio → I can't take it (idiomatic, 4 words → 4 words)", 'sopportarlo → to bear him (clitic suffix)'],
  },
  {
    name: 'IT: Andarsene + compound tense',
    lang: 'it',
    src: 'Se ne sono andati senza dire niente',
    tgt: 'They left without saying anything',
    expressions: ['se ne sono andati → they left (andarsene = to leave, reflexive + ne + compound)', 'senza dire niente → without saying anything'],
  },
  {
    name: 'IT: Stare per + gerund',
    lang: 'it',
    src: 'Stavo per andarmene quando mi ha chiamato',
    tgt: 'I was about to leave when he called me',
    expressions: ['stavo per → I was about to (stare per = imminent future)', 'andarmene → leave (andarsene, 1st person)', 'mi ha chiamato → called me'],
  },
  // ── Spanish ──
  {
    name: 'ES: Tener que ver + negative',
    lang: 'es',
    src: 'Eso no tiene nada que ver con lo que pasó',
    tgt: 'That has nothing to do with what happened',
    expressions: ['no tiene nada que ver → has nothing to do (fixed expression)', 'lo que pasó → what happened'],
  },
  {
    name: 'ES: Darse cuenta + clitic',
    lang: 'es',
    src: 'No me di cuenta de que se había ido',
    tgt: 'I did not realize that he had left',
    expressions: ['darse cuenta → to realize (reflexive idiom)', 'se había ido → had left (irse = to leave, pluperfect)'],
  },
  {
    name: 'ES: Echar de menos + compound',
    lang: 'es',
    src: 'La echo mucho de menos desde que se fue',
    tgt: 'I miss her a lot since she left',
    expressions: ['echar de menos → to miss (3-word idiom, split by object)', 'se fue → she left (irse)'],
  },
  // ── German ──
  {
    name: 'DE: Trennbar in Nebensatz',
    lang: 'de',
    src: 'Ich weiß nicht ob er morgen mitkommt',
    tgt: 'I do not know if he is coming along tomorrow',
    expressions: ['mitkommt → is coming along (mitkommen, joined in subordinate clause)', 'weiß nicht → do not know'],
  },
  {
    name: 'DE: Sich auf etwas freuen',
    lang: 'de',
    src: 'Ich freue mich schon sehr darauf',
    tgt: 'I am already looking forward to it very much',
    expressions: ['sich freuen auf → to look forward to (reflexive + preposition)', 'darauf → to it (da+auf compound)', 'schon sehr → already very much'],
  },
  {
    name: 'DE: Es sich gemütlich machen',
    lang: 'de',
    src: 'Sie hat es sich auf dem Sofa gemütlich gemacht',
    tgt: 'She made herself comfortable on the sofa',
    expressions: ['es sich gemütlich machen → to make oneself comfortable (4-word expression)', 'auf dem Sofa → on the sofa'],
  },
  // ── French ──
  {
    name: 'FR: Avoir beau + infinitive',
    lang: 'fr',
    src: "J'ai beau essayer je n'y arrive pas",
    tgt: 'No matter how hard I try I cannot manage',
    expressions: ["avoir beau → no matter how hard (concessive idiom)", "n'y arrive pas → cannot manage (y = at it, negative)"],
  },
  {
    name: "FR: S'en prendre à",
    lang: 'fr',
    src: "Il s'en est pris à elle sans raison",
    tgt: 'He went after her for no reason',
    expressions: ["s'en prendre à → to go after (4-word idiomatic expression)", 'sans raison → for no reason'],
  },
  {
    name: 'FR: En avoir marre + de',
    lang: 'fr',
    src: "J'en ai marre de toujours attendre",
    tgt: 'I am fed up with always waiting',
    expressions: ["en avoir marre → to be fed up (3-word idiom with en)", 'toujours attendre → always waiting'],
  },
];

// ── Tokenizer ──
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

// ── API call ──

type ReasoningLevel = 'none' | 'low' | 'medium' | 'high';

interface CallResult {
  content: string;
  promptTok: number;
  complTok: number;
  durationMs: number;
}

async function callGroq(system: string, user: string, reasoning: ReasoningLevel): Promise<CallResult> {
  const apiKey = process.env.GROQ_API_KEY!;
  const start = performance.now();

  const body: Record<string, unknown> = {
    model: 'openai/gpt-oss-120b',
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 0.0,
    max_completion_tokens: 4096,
  };

  if (reasoning !== 'none') {
    body.reasoning_effort = reasoning;
  }

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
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
  if (pairs.length === 0) return '        (no alignments)';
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
    lines.push(`        ${srcWord} → ${tgtWords}`);
  }
  return lines.join('\n');
}

// ── Main ──

const REASONING_LEVELS: ReasoningLevel[] = ['none', 'low', 'medium', 'high'];
const PRICING = { input: 0.15, output: 0.60 }; // per M tokens

interface LevelStats {
  calls: number;
  totalPromptTok: number;
  totalComplTok: number;
  totalDurationMs: number;
  errors: number;
}

async function main() {
  console.log(`\n╔═══════════════════════════════════════════════════════════════════════╗`);
  console.log(`║  Expression Benchmark: gpt-oss-120b × 4 reasoning levels           ║`);
  console.log(`║  ${CASES.length} expression-heavy cases across NL, IT, ES, DE, FR              ║`);
  console.log(`╚═══════════════════════════════════════════════════════════════════════╝\n`);

  const stats: Record<ReasoningLevel, LevelStats> = {} as any;
  for (const level of REASONING_LEVELS) {
    stats[level] = { calls: 0, totalPromptTok: 0, totalComplTok: 0, totalDurationMs: 0, errors: 0 };
  }

  for (const tc of CASES) {
    const srcTokens = tokenize(tc.src);
    const tgtTokens = tokenize(tc.tgt);
    const userPrompt = buildUserPrompt(tc, srcTokens, tgtTokens);

    console.log(`━━━ ${tc.name} ━━━`);
    console.log(`  src: ${srcTokens.join(' ')}`);
    console.log(`  tgt: ${tgtTokens.join(' ')}`);
    console.log(`  expressions: ${tc.expressions.join(' | ')}`);
    console.log();

    for (const level of REASONING_LEVELS) {
      const s = stats[level];
      try {
        const r = await callGroq(SYSTEM_PROMPT, userPrompt, level);
        const pairs = parseAlignment(r.content, srcTokens, tgtTokens);
        const cost = (r.promptTok / 1e6) * PRICING.input + (r.complTok / 1e6) * PRICING.output;

        console.log(`    [${level.padEnd(6)}] ${Math.round(r.durationMs)}ms, ${pairs.length} pairs, ${r.promptTok}+${r.complTok}tok, $${cost.toFixed(6)}`);
        console.log(formatAlignment(pairs, srcTokens, tgtTokens));
        console.log();

        s.calls++;
        s.totalPromptTok += r.promptTok;
        s.totalComplTok += r.complTok;
        s.totalDurationMs += r.durationMs;
      } catch (e: any) {
        console.log(`    [${level.padEnd(6)}] ERROR: ${e.message.slice(0, 150)}\n`);
        s.errors++;
      }
    }
    console.log();
  }

  // ── Summary ──
  const SENTENCES = 13500;
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('SUMMARY: gpt-oss-120b per reasoning level');
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  console.log(
    'Level'.padEnd(10) +
    'AvgPrompt'.padStart(10) +
    'AvgCompl'.padStart(10) +
    'AvgMs'.padStart(8) +
    '$/sentence'.padStart(12) +
    'Book$'.padStart(10) +
    'BookTime'.padStart(12) +
    'Errs'.padStart(6)
  );
  console.log('─'.repeat(78));

  for (const level of REASONING_LEVELS) {
    const s = stats[level];
    if (s.calls === 0) { console.log(`${level.padEnd(10)} no calls`); continue; }
    const avgP = s.totalPromptTok / s.calls;
    const avgC = s.totalComplTok / s.calls;
    const avgMs = s.totalDurationMs / s.calls;
    const costPer = (avgP / 1e6) * PRICING.input + (avgC / 1e6) * PRICING.output;
    const bookCost = costPer * SENTENCES;
    const bookMin = (avgMs * SENTENCES) / 1000 / 60;

    console.log(
      level.padEnd(10) +
      avgP.toFixed(0).padStart(10) +
      avgC.toFixed(0).padStart(10) +
      Math.round(avgMs).toString().padStart(8) +
      `$${costPer.toFixed(6)}`.padStart(12) +
      `$${bookCost.toFixed(2)}`.padStart(10) +
      `${bookMin.toFixed(1)} min`.padStart(12) +
      (s.errors > 0 ? s.errors.toString() : '-').padStart(6)
    );
  }
  console.log();
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
