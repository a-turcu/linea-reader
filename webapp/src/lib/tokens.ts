import type { GroupResponse, GroupAnnotation } from '@/types/group';

const WORD_RE = /^[\p{L}\p{M}''-]+$/u;

export type WordToken = {
  kind: 'word';
  text: string;
  wordIndex: number;
  groupKey?: string;
  groupSurface?: string;
  groupHead?: string;
  groupLemma?: string;
  tokenPos?: string;
  tokenVerbForm?: string;
  tokenTense?: string;
};

export type OtherToken = { kind: 'other'; text: string };
export type Token = WordToken | OtherToken;

export type ResolvedSentence = {
  tokens: Token[];
  originalIndex: number;
};

export type ResolvedParagraph = ResolvedSentence[];

export function buildTokens(
  text: string,
  grouping: GroupResponse,
  sentenceKey: string,
): Token[] {
  const out: Token[] = [];
  const groupsById = new Map<string, GroupAnnotation>(grouping.groups.map((g) => [g.id, g]));
  let cursor = 0;
  let wi = 0;

  for (const tok of grouping.tokens) {
    if (tok.start > cursor) {
      out.push({ kind: 'other', text: text.slice(cursor, tok.start) });
    }
    cursor = tok.end;

    if (!WORD_RE.test(tok.text)) {
      out.push({ kind: 'other', text: tok.text });
      continue;
    }

    const word: WordToken = {
      kind: 'word',
      text: tok.text,
      wordIndex: wi++,
      tokenPos: tok.pos,
      tokenVerbForm: tok.verb_form,
      tokenTense: tok.tense,
    };
    if (tok.groupId) {
      const g = groupsById.get(tok.groupId);
      if (g) {
        word.groupKey = `${sentenceKey}:${tok.groupId}`;
        word.groupSurface = g.surface;
        word.groupHead = g.head;
        word.groupLemma = g.lemma;
      }
    }
    out.push(word);
  }
  if (cursor < text.length) {
    out.push({ kind: 'other', text: text.slice(cursor) });
  }
  return out;
}

const SENTENCE_RE = /[^.!?\n]+[.!?]*\s*/g;

export function splitSentences(text: string): string[] {
  return text.match(SENTENCE_RE) || [text];
}

export interface TokenSelection {
  cacheKey: string;
  surface: string;
  lemma: string;
}

export function selectionForToken(token: WordToken): TokenSelection {
  const isGroup = !!token.groupKey;
  const surface = isGroup ? token.groupSurface! : token.text;
  const lemma = isGroup ? token.groupLemma! : token.text.toLowerCase();
  const cacheKey = isGroup ? `g:${lemma}:${surface.toLowerCase()}` : `w:${surface.toLowerCase()}`;
  return { cacheKey, surface, lemma };
}
