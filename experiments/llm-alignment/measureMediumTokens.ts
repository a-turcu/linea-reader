/**
 * Quick measurement: token usage with medium reasoning effort.
 * npx tsx experiments/llm-alignment/measureMediumTokens.ts
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';

const envPath = resolve(__dirname, '../../webapp/.env.local');
for (const line of readFileSync(envPath, 'utf-8').split('\n')) {
  const match = line.match(/^(\w+)=(.*)$/);
  if (match) process.env[match[1]] = match[2];
}

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-120b';
const API_KEY = process.env.GROQ_API_KEY!;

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

interface TestCase {
  name: string;
  src: string[];
  tgt: string[];
}

const CASES: TestCase[] = [
  {
    name: 'short (3 words)',
    src: ['Ik', 'eet', 'brood'],
    tgt: ['I', 'eat', 'bread'],
  },
  {
    name: 'medium (9 words)',
    src: ['Het', 'is', 'het', 'beste', 'boek', 'dat', 'ik', 'heb', 'gelezen'],
    tgt: ['It', 'is', 'the', 'best', 'book', 'that', 'I', 'have', 'read'],
  },
  {
    name: 'typical sentence (11 words)',
    src: ['laten', 'we', 'alles', 'halen', 'wat', 'we', 'aan', 'eetbaars', 'in', 'huis', 'hebben'],
    tgt: ["let's", "get", "everything", "edible", "we", "have", "at", "home"],
  },
  {
    name: 'long combined (20 words)',
    src: ['Kom', 'jongens', 'laten', 'we', 'alles', 'halen', 'wat', 'we', 'aan', 'eetbaars', 'in', 'huis', 'hebben', 'Dan', 'eten', 'wij', 'vandaag', 'maar', 'eens', 'niet'],
    tgt: ["Come", "on", "boys", "let's", "get", "everything", "edible", "we", "have", "at", "home", "Then", "we", "won't", "eat", "today", "for", "once"],
  },
];

async function measure(effort: string) {
  console.log(`\n=== reasoning_effort: ${effort} ===\n`);
  for (const tc of CASES) {
    const src = tc.src.map((t, i) => `${i}:${t}`).join(' ');
    const tgt = tc.tgt.map((t, i) => `${i}:${t}`).join(' ');
    const userPrompt = `Align these words:\nSource (nl): ${src}\nTarget (en): ${tgt}`;

    const resp = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.0,
        max_completion_tokens: 4096,
        reasoning_effort: effort,
      }),
    });

    const data = await resp.json();
    const usage = data.usage;
    console.log(`${tc.name.padEnd(30)} prompt: ${String(usage.prompt_tokens).padStart(4)}  completion: ${String(usage.completion_tokens).padStart(4)}  (reasoning: ~${usage.completion_tokens - tc.src.length * 3})`);

    await new Promise(r => setTimeout(r, 800));
  }
}

async function main() {
  await measure('low');
  await measure('medium');
}

main().catch(console.error);
