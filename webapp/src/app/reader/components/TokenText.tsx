'use client';

export {
  buildTokens,
  type WordToken,
  type OtherToken,
  type Token,
  type ResolvedSentence,
  type ResolvedParagraph,
} from '@/lib/tokens';
import type { Token, WordToken } from '@/lib/tokens';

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
