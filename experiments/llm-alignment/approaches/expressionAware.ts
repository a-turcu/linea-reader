import { callGroq, type ModelKey, type ReasoningEffort } from '../groq';
import type { AlignmentResult, TestCase } from '../types';

// ── Step 1: Detect expressions in BOTH source and translation ──

const EXPRESSION_DETECTION_PROMPT = `You are a linguistic analysis tool. Given a source sentence and its English translation, identify multi-word expressions in BOTH sentences that function as single semantic units.

Types to detect:
- Separable verbs: "bel...op" (opbellen = to call)
- Compound tenses: "heb...gelezen" (perfect tense of lezen), "had been thinking"
- Idioms: "de hand in eigen boezem steken", "can't wait"
- Fixed expressions: "non vedo l'ora", "woke up"
- Phrasal verbs: "woke up", "looking at", "picked up"
- Contractions that span meaning: "didn't" = did + not

Rules:
- Output two sections: SOURCE EXPRESSIONS and TARGET EXPRESSIONS
- Format: word1, word2, ... = meaning
- Use the EXACT words as given (don't modify them)
- Only include genuine multi-word expressions, not regular word-by-word translations
- If no expressions in a section, write: NONE

Example:
Source (nl): Ik bel je morgen op
Target (en): I will call you tomorrow

SOURCE EXPRESSIONS:
bel, op = to call (separable verb: opbellen)

TARGET EXPRESSIONS:
NONE

Example:
Source (it): Mi sono svegliato presto stamattina
Target (en): I woke up early this morning

SOURCE EXPRESSIONS:
Mi, sono, svegliato = I woke up (reflexive + compound tense)

TARGET EXPRESSIONS:
woke, up = to wake up (phrasal verb)`;

function buildDetectionPrompt(tc: TestCase): string {
  const srcTokenList = tc.srcTokens.map(t => `[${t}]`).join(' ');
  const tgtTokenList = tc.tgtTokens.map(t => `[${t}]`).join(' ');
  return `Find multi-word expressions in both sentences:
Source (${tc.sourceLang}): ${tc.srcTokens.join(' ')}
Source tokens: ${srcTokenList}
Target (en): ${tc.tgtTokens.join(' ')}
Target tokens: ${tgtTokenList}`;
}

export interface Expression {
  words: string[];
  meaning: string;
  indices: number[];
  side: 'source' | 'target';
}

function parseExpressionsFromSection(
  lines: string[],
  tokens: string[],
  side: 'source' | 'target',
): Expression[] {
  const expressions: Expression[] = [];

  for (const line of lines) {
    const match = line.match(/^(.+?)\s*=\s*(.+)$/);
    if (!match) continue;

    const words = match[1].split(',').map(w => w.trim()).filter(Boolean);
    const meaning = match[2].trim();

    const indices: number[] = [];
    const claimed = new Set<number>();
    for (const word of words) {
      const lower = word.toLowerCase();
      let idx = -1;
      for (let i = 0; i < tokens.length; i++) {
        if (!claimed.has(i) && tokens[i] === word) { idx = i; break; }
      }
      if (idx === -1) {
        for (let i = 0; i < tokens.length; i++) {
          if (!claimed.has(i) && tokens[i].toLowerCase() === lower) { idx = i; break; }
        }
      }
      if (idx >= 0) {
        indices.push(idx);
        claimed.add(idx);
      }
    }

    if (indices.length >= 2) {
      expressions.push({ words, meaning, indices, side });
    }
  }

  return expressions;
}

function parseAllExpressions(content: string, tc: TestCase): Expression[] {
  const lines = content.split('\n');
  const srcStart = lines.findIndex(l => /source\s*expressions/i.test(l));
  const tgtStart = lines.findIndex(l => /target\s*expressions/i.test(l));

  const srcLines = srcStart >= 0 && tgtStart >= 0
    ? lines.slice(srcStart + 1, tgtStart)
    : srcStart >= 0 ? lines.slice(srcStart + 1) : [];
  const tgtLines = tgtStart >= 0
    ? lines.slice(tgtStart + 1)
    : [];

  return [
    ...parseExpressionsFromSection(srcLines, tc.srcTokens, 'source'),
    ...parseExpressionsFromSection(tgtLines, tc.tgtTokens, 'target'),
  ];
}

// ── Step 2: Expression-aware alignment ──

function buildAlignmentPrompt(tc: TestCase, expressions: Expression[]): string {
  const srcExprs = expressions.filter(e => e.side === 'source');
  const tgtExprs = expressions.filter(e => e.side === 'target');

  let context = '';
  if (srcExprs.length > 0 || tgtExprs.length > 0) {
    const lines: string[] = [];
    if (srcExprs.length > 0) {
      lines.push('Source expressions:');
      for (const e of srcExprs) {
        lines.push(`- "${e.words.join(' ... ')}" means "${e.meaning}"`);
      }
    }
    if (tgtExprs.length > 0) {
      lines.push('Target expressions:');
      for (const e of tgtExprs) {
        lines.push(`- "${e.words.join(' ... ')}" means "${e.meaning}"`);
      }
    }
    context = `\nLinguistic context:\n${lines.join('\n')}\nUse this to make better alignments. Still align each word individually to its closest match.\n`;
  }

  return `Align these words:
Source (${tc.sourceLang}): ${tc.srcTokens.join(' ')}
Target (en): ${tc.tgtTokens.join(' ')}
${context}`;
}

const ALIGNMENT_SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given source and target sentences with their tokens, output word-to-word mappings.

Rules:
- Output one mapping per line: source_word -> target_word
- For multi-word alignments, use commas: source_word1, source_word2 -> target_word
- Or: source_word -> target_word1, target_word2
- If a word has no alignment, skip it (don't include it)
- Align each source word to its closest semantic match in the target
- For separable verbs (e.g. "bel...op"), align both parts to the same target verb
- For phrasal verbs in the target (e.g. "woke up"), align them to the corresponding source word(s)
- Use the EXACT words as given (don't modify them)

Example:
Source: Ik eet brood
Target: I eat bread

Ik -> I
eet -> eat
brood -> bread

Example with separable verb + phrasal verb:
Source: Ik bel je morgen op
Target: I will call you tomorrow
Context: source "bel ... op" = to call; no target expressions

Ik -> I
bel -> call
je -> you
morgen -> tomorrow
op -> call

Example with idiom:
Source: Hij stak de hand in eigen boezem
Target: He looked at his own faults
Context: source "stak...boezem" = idiom meaning to look at one's own faults

Hij -> He
stak -> looked, at
eigen -> his, own
boezem -> faults`;

function resolveIndex(word: string, tokens: string[], usedIndices: Set<number>): number {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === word && !usedIndices.has(i)) return i;
  }
  const lower = word.toLowerCase();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower && !usedIndices.has(i)) return i;
  }
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower) return i;
  }
  return -1;
}

function parseAlignmentPairs(content: string, tc: TestCase) {
  const pairs: { src: number; tgt: number }[] = [];
  const usedSrc = new Set<number>();
  const usedTgt = new Set<number>();

  for (const line of content.split('\n')) {
    const arrowMatch = line.match(/^(.+?)\s*->\s*(.+)$/);
    if (!arrowMatch) continue;

    const srcWords = arrowMatch[1].split(',').map(w => w.trim()).filter(Boolean);
    const tgtWords = arrowMatch[2].split(',').map(w => w.trim()).filter(Boolean);

    const srcIndices: number[] = [];
    const tgtIndices: number[] = [];

    for (const w of srcWords) {
      const idx = resolveIndex(w, tc.srcTokens, usedSrc);
      if (idx >= 0) { srcIndices.push(idx); usedSrc.add(idx); }
    }
    for (const w of tgtWords) {
      const idx = resolveIndex(w, tc.tgtTokens, usedTgt);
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

// ── Public API ──

export interface ExpressionAwareResult extends AlignmentResult {
  expressions: Expression[];
  detectionRaw: string;
  detectionUsage?: AlignmentResult['usage'];
}

export async function run(
  tc: TestCase,
  model: ModelKey,
  reasoning: ReasoningEffort = 'none',
): Promise<ExpressionAwareResult> {
  // Step 1: Detect expressions in both source and target
  const detectionResp = await callGroq(
    EXPRESSION_DETECTION_PROMPT,
    buildDetectionPrompt(tc),
    model,
    reasoning,
  );
  const expressions = parseAllExpressions(detectionResp.content, tc);

  // Step 2: Align with expression context
  const alignResp = await callGroq(
    ALIGNMENT_SYSTEM_PROMPT,
    buildAlignmentPrompt(tc, expressions),
    model,
    reasoning,
  );
  const pairs = parseAlignmentPairs(alignResp.content, tc);

  // Combine usage from both calls
  const combinedUsage = {
    prompt_tokens: detectionResp.usage.prompt_tokens + alignResp.usage.prompt_tokens,
    completion_tokens: detectionResp.usage.completion_tokens + alignResp.usage.completion_tokens,
    total_tokens: detectionResp.usage.total_tokens + alignResp.usage.total_tokens,
    reasoning_tokens: ((detectionResp.usage.reasoning_tokens ?? 0) + (alignResp.usage.reasoning_tokens ?? 0)) || undefined,
  };

  return {
    pairs,
    raw: alignResp.content,
    usage: combinedUsage,
    expressions,
    detectionRaw: detectionResp.content,
    detectionUsage: detectionResp.usage,
  };
}
