import { callGroq } from './groq';

// Same prompt as webapp/src/lib/translation/llmAlign.ts
const ALIGNMENT_SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given numbered source and target tokens, output the alignment as index pairs.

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

/** Parse LLM alignment output into [srcIdx, tgtIdx] pairs */
export function parseAlignmentResponse(
  raw: string,
  srcLen: number,
  tgtLen: number,
): [number, number][] {
  const pairs: [number, number][] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(/^(\d+)\s*->\s*(.+)$/);
    if (!match) continue;
    const srcIdx = parseInt(match[1], 10);
    if (srcIdx >= srcLen) continue;
    for (const part of match[2].split(',')) {
      const tgtIdx = parseInt(part.trim(), 10);
      if (!isNaN(tgtIdx) && tgtIdx < tgtLen) {
        pairs.push([srcIdx, tgtIdx]);
      }
    }
  }
  return pairs;
}

/**
 * Align source and target tokens using gpt-oss-120b.
 * Same prompt and model as webapp/src/lib/translation/llmAlign.ts.
 */
export async function alignTokens(
  srcTokens: string[],
  tgtTokens: string[],
  lang: string,
): Promise<[number, number][]> {
  const src = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const tgt = tgtTokens.map((t, i) => `${i}:${t}`).join(' ');
  const resp = await callGroq(
    ALIGNMENT_SYSTEM_PROMPT,
    `Align these words:\nSource (${lang}): ${src}\nTarget (en): ${tgt}`,
    'gpt-oss-120b',
    'medium',
  );
  return parseAlignmentResponse(resp.content, srcTokens.length, tgtTokens.length);
}
