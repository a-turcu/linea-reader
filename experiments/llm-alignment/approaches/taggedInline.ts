import { callGroq, type ModelKey, type ReasoningEffort } from '../groq';
import type { AlignmentResult, TestCase } from '../types';

const SYSTEM_PROMPT = `You are a word alignment tool for language learning. Tag source and target words with matching group numbers to show alignment.

Rules:
- Assign the same group number to source and target words that correspond
- Multi-word alignments share the same group number
- Unaligned words get group 0
- Output exactly two lines: tagged source, then tagged target
- Format: [N:word] where N is the group number

Example:
Source: Ik eet brood
Target: I eat bread

[1:Ik] [2:eet] [3:brood]
[1:I] [2:eat] [3:bread]

Example with many-to-many:
Source: Ho mangiato una mela
Target: I ate an apple

[1:Ho] [1:mangiato] [2:una] [3:mela]
[1:I] [1:ate] [2:an] [3:apple]

Example with unaligned:
Source: Er staat een boom
Target: There is a tree

[1:Er] [0:staat] [0:een] [2:boom]
[1:There] [0:is] [0:a] [2:tree]`;

function buildUserPrompt(tc: TestCase): string {
  return `Tag these with alignment groups:
Source (${tc.sourceLang}): ${tc.srcTokens.join(' ')}
Target (en): ${tc.tgtTokens.join(' ')}`;
}

interface TaggedWord { group: number; word: string; }

function parseTags(line: string): TaggedWord[] {
  const tags: TaggedWord[] = [];
  const pattern = /\[(\d+):([^\]]+)\]/g;
  let match;
  while ((match = pattern.exec(line)) !== null) {
    tags.push({ group: parseInt(match[1]), word: match[2].trim() });
  }
  return tags;
}

function resolveWordIndex(word: string, tokens: string[], claimed: Set<number>): number {
  const lower = word.toLowerCase();
  for (let i = 0; i < tokens.length; i++) {
    if (!claimed.has(i) && tokens[i] === word) return i;
  }
  for (let i = 0; i < tokens.length; i++) {
    if (!claimed.has(i) && tokens[i].toLowerCase() === lower) return i;
  }
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower) return i;
  }
  return -1;
}

export async function run(tc: TestCase, model: ModelKey, reasoning: ReasoningEffort = 'none'): Promise<AlignmentResult> {
  const resp = await callGroq(SYSTEM_PROMPT, buildUserPrompt(tc), model, reasoning);

  const lines = resp.content.split('\n').filter(l => l.includes('['));
  if (lines.length < 2) {
    return { pairs: [], raw: resp.content, usage: resp.usage };
  }

  const srcTags = parseTags(lines[0]);
  const tgtTags = parseTags(lines[1]);

  const srcClaimed = new Set<number>();
  const tgtClaimed = new Set<number>();
  const srcByGroup = new Map<number, number[]>();
  const tgtByGroup = new Map<number, number[]>();

  for (const tag of srcTags) {
    if (tag.group === 0) continue;
    const idx = resolveWordIndex(tag.word, tc.srcTokens, srcClaimed);
    if (idx >= 0) {
      srcClaimed.add(idx);
      if (!srcByGroup.has(tag.group)) srcByGroup.set(tag.group, []);
      srcByGroup.get(tag.group)!.push(idx);
    }
  }

  for (const tag of tgtTags) {
    if (tag.group === 0) continue;
    const idx = resolveWordIndex(tag.word, tc.tgtTokens, tgtClaimed);
    if (idx >= 0) {
      tgtClaimed.add(idx);
      if (!tgtByGroup.has(tag.group)) tgtByGroup.set(tag.group, []);
      tgtByGroup.get(tag.group)!.push(idx);
    }
  }

  const pairs: { src: number; tgt: number }[] = [];
  for (const [group, srcIndices] of srcByGroup) {
    const tgtIndices = tgtByGroup.get(group);
    if (!tgtIndices) continue;
    for (const s of srcIndices) {
      for (const t of tgtIndices) {
        pairs.push({ src: s, tgt: t });
      }
    }
  }

  return { pairs, raw: resp.content, usage: resp.usage };
}
