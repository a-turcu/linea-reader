'use client';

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

export function SentenceInline({
  tokens,
  hoveredGroup,
  setHoveredGroup,
  onWordClick,
}: {
  tokens: Token[];
  hoveredGroup: string | null;
  setHoveredGroup: (k: string | null) => void;
  onWordClick: (token: WordToken) => void;
}) {
  return (
    <>
      {tokens.map((tok, j) => {
        if (tok.kind === 'other') {
          return <span key={j}>{tok.text}</span>;
        }
        const isGroupHovered = !!tok.groupKey && hoveredGroup === tok.groupKey;
        return (
          <ClickableWord
            key={j}
            text={tok.text}
            grouped={!!tok.groupKey}
            groupHovered={isGroupHovered}
            onMouseEnter={() => tok.groupKey && setHoveredGroup(tok.groupKey)}
            onMouseLeave={() => tok.groupKey && setHoveredGroup(null)}
            onClick={() => onWordClick(tok)}
          />
        );
      })}
    </>
  );
}

export function ClickableWord({
  text,
  grouped,
  groupHovered,
  onMouseEnter,
  onMouseLeave,
  onClick,
}: {
  text: string;
  grouped: boolean;
  groupHovered: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClick: () => void;
}) {
  const highlightColor = 'var(--accent-highlight, #C4611F20)';
  return (
    <span
      data-word
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="cursor-pointer rounded-sm transition-colors duration-150"
      style={{
        backgroundColor: groupHovered ? highlightColor : undefined,
      }}
    >
      {text}
    </span>
  );
}
