'use client';

import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import { checkConsecutive, extractPunctuation } from '@/lib/alignmentUtils';

interface WordOverlayProps {
  sentences: SentenceTranslation[];
}

export default function WordOverlay({ sentences }: WordOverlayProps) {
  return (
    <div className="space-y-4">
      {sentences.map((sentence, idx) => (
        <SentenceOverlay key={idx} sentence={sentence} />
      ))}
    </div>
  );
}

function SentenceOverlay({ sentence }: { sentence: SentenceTranslation }) {
  const { srcTokens, groqTokens, groqAlignments } = sentence;
  const punctMap = extractPunctuation(sentence.original, srcTokens);

  // Build alignment lookup by source index
  const alignmentByIdx = new Map<number, AlignmentGroup>();
  groqAlignments.forEach(group => {
    group.sourceWords.forEach(idx => {
      alignmentByIdx.set(idx, group);
    });
  });

  const elements: React.ReactNode[] = [];

  // Add punctuation before first token
  if (punctMap.beforeFirst) {
    elements.push(
      <span key="before" className="text-base-content/60">
        {punctMap.beforeFirst}
      </span>
    );
  }

  let i = 0;
  while (i < srcTokens.length) {
    const group = alignmentByIdx.get(i);

    // Check if this is the start of a consecutive group
    let isConsecutiveGroupStart = false;
    if (group && group.sourceWords.length > 1) {
      if (checkConsecutive(group.sourceWords) && group.sourceWords[0] === i) {
        isConsecutiveGroupStart = true;
      }
    }

    if (isConsecutiveGroupStart && group) {
      // Render consecutive group with shared underline
      const indices = group.sourceWords;
      const translationText = group.targetWords.map(ti => groqTokens[ti]).join(' ');

      elements.push(
        <span key={`group-${i}`} className="inline-flex flex-col items-center mx-0.5">
          <span className="inline-flex gap-1 border-b-2 border-purple-400 pb-0.5">
            {indices.map((idx, groupIdx) => (
              <span key={idx}>
                <span className="font-medium">{srcTokens[idx]}</span>
                {punctMap.afterTokens.find(p => p.afterTokenIndex === idx)?.punct || ''}
                {groupIdx < indices.length - 1 ? ' ' : ''}
              </span>
            ))}
          </span>
          <span className="text-xs text-purple-600 mt-0.5">{translationText}</span>
        </span>
      );

      i = indices[indices.length - 1] + 1;
    } else {
      // Render individual word
      const translationText = group
        ? group.targetWords.map(ti => groqTokens[ti]).join(' ')
        : '-';

      elements.push(
        <span key={`word-${i}`} className="inline-flex flex-col items-center mx-0.5">
          <span className={`font-medium ${group ? 'border-b-2 border-purple-400 pb-0.5' : ''}`}>
            {srcTokens[i]}
          </span>
          <span className={`text-xs mt-0.5 ${group ? 'text-purple-600' : 'text-base-content/40'}`}>
            {translationText}
          </span>
        </span>
      );

      // Add punctuation after token
      const punct = punctMap.afterTokens.find(p => p.afterTokenIndex === i);
      if (punct) {
        elements.push(
          <span key={`punct-${i}`} className="text-base-content/60 mr-1">
            {punct.punct}
          </span>
        );
      }

      i++;
    }

    // Add space between words
    if (i < srcTokens.length) {
      elements.push(<span key={`space-${i}`}> </span>);
    }
  }

  return (
    <div className="flex flex-wrap items-end leading-loose">
      {elements}
    </div>
  );
}
