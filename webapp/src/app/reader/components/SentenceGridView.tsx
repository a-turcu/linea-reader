'use client';

import React, { useMemo, useRef } from 'react';
import type { FlattenedSentence } from '@/types/translation';
import { useSettingsStore, FONT_FAMILIES } from '@/store/settingsStore';
import { wordOverlayConfig } from '@/config/wordOverlay';
import { useColumnSync } from '../hooks/useColumnSync';
import AlignedSentence from './AlignedSentence';
import WordOverlay from './WordOverlay';

interface SentenceGridViewProps {
  sentences: FlattenedSentence[];
  isTranslating: boolean;
  showWordOverlay: boolean;
  viewMode: 'side-by-side' | 'overlay' | 'original-only';
}

// A chunk is a group of sentences that form one grid row
interface Chunk {
  sentences: FlattenedSentence[];
  isEndOfParagraph: boolean; // true if this is the last chunk of a paragraph
}

// Group sentences into chunks. Each paragraph starts a new chunk.
// Sync points within paragraphs also start new chunks.
function groupIntoChunks(
  sentences: FlattenedSentence[],
  syncPoints: Set<number>
): Chunk[] {
  const chunks: Chunk[] = [];
  let currentChunk: FlattenedSentence[] = [];
  let currentParagraphIdx = -1;

  for (const sentence of sentences) {
    const isNewParagraph = sentence.paragraphIdx !== currentParagraphIdx;
    const isSyncPoint = syncPoints.has(sentence.globalIdx);

    // Start a new chunk if: new paragraph OR sync point (and current chunk not empty)
    if (isNewParagraph || (isSyncPoint && currentChunk.length > 0)) {
      if (currentChunk.length > 0) {
        chunks.push({
          sentences: currentChunk,
          isEndOfParagraph: isNewParagraph,
        });
      }
      currentChunk = [sentence];
      currentParagraphIdx = sentence.paragraphIdx;
    } else {
      currentChunk.push(sentence);
    }
  }

  if (currentChunk.length > 0) {
    chunks.push({
      sentences: currentChunk,
      isEndOfParagraph: true,
    });
  }

  return chunks;
}

export default function SentenceGridView({
  sentences,
  isTranslating,
  showWordOverlay,
  viewMode,
}: SentenceGridViewProps) {
  const { fontSize, lineHeight, fontFamily } = useSettingsStore();
  const gridRef = useRef<HTMLDivElement>(null);

  // Get sync points (where to split paragraphs into sub-rows)
  const { syncPoints } = useColumnSync({
    gridRef,
    sentenceCount: sentences.length,
  });

  // Group sentences into chunks - each chunk becomes a grid row
  const chunks = useMemo(
    () => groupIntoChunks(sentences, syncPoints),
    [sentences, syncPoints]
  );

  // Show loading indicator when translating and no sentences yet
  if (isTranslating && sentences.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 gap-3 text-base-content/60">
        <span className="loading loading-spinner loading-md"></span>
        <span>Translating document...</span>
      </div>
    );
  }

  if (sentences.length === 0) {
    return null;
  }

  // Original column always uses larger line height to accommodate word overlay without layout shift
  const originalLineHeight = Math.max(lineHeight, wordOverlayConfig.minLineHeight);

  const baseStyle = {
    fontSize: `${fontSize}px`,
    fontFamily: FONT_FAMILIES[fontFamily],
  };

  // Original-only mode: single column (no sync needed)
  if (viewMode === 'original-only') {
    return (
      <div style={{ ...baseStyle, lineHeight: originalLineHeight }}>
        {chunks.map((chunk, idx) => (
          <div key={idx} className={chunk.isEndOfParagraph ? 'mb-4' : ''}>
            {chunk.sentences.map((flatSentence) => (
              <OriginalContent
                key={flatSentence.globalIdx}
                flatSentence={flatSentence}
                showWordOverlay={showWordOverlay}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  // Side-by-side: CSS Grid with each chunk as a row
  // This guarantees alignment - both cells in a row have the same height
  return (
    <div
      ref={gridRef}
      className="grid gap-x-8"
      style={{
        ...baseStyle,
        gridTemplateColumns: '1fr 1fr',
      }}
    >
      {chunks.map((chunk, idx) => (
        <React.Fragment key={idx}>
          {/* Left cell - Original text */}
          <div
            className={chunk.isEndOfParagraph ? 'mb-4' : ''}
            style={{ lineHeight: originalLineHeight }}
          >
            {chunk.sentences.map((flatSentence) => (
              <span key={flatSentence.globalIdx}>
                <OriginalContent
                  flatSentence={flatSentence}
                  showWordOverlay={showWordOverlay}
                />
              </span>
            ))}
          </div>

          {/* Right cell - Translation */}
          <div
            className={chunk.isEndOfParagraph ? 'mb-4 text-base-content/80' : 'text-base-content/80'}
            style={{ lineHeight: originalLineHeight }}
          >
            {chunk.sentences.map((flatSentence) => (
              <span key={flatSentence.globalIdx}>
                <TranslationContent flatSentence={flatSentence} />
              </span>
            ))}
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

// Render original side content
function OriginalContent({
  flatSentence,
  showWordOverlay,
}: {
  flatSentence: FlattenedSentence;
  showWordOverlay: boolean;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence, originalText } = flatSentence;

  if (!sentence) {
    return (
      <span className="text-base-content/70" data-sentence-idx={globalIdx}>
        {originalText || ''}{' '}
      </span>
    );
  }

  if (showWordOverlay) {
    return (
      <span data-sentence-idx={globalIdx}>
        <WordOverlay
          sentence={sentence}
          paragraphIdx={paragraphIdx}
          sentenceIdx={localSentenceIdx}
        />{' '}
      </span>
    );
  }

  return (
    <span data-sentence-idx={globalIdx}>
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="original"
      />{' '}
    </span>
  );
}

// Render translation side content
function TranslationContent({
  flatSentence,
}: {
  flatSentence: FlattenedSentence;
}) {
  const { globalIdx, paragraphIdx, localSentenceIdx, sentence } = flatSentence;

  if (!sentence) {
    return (
      <span className="text-base-content/40 italic" data-sentence-idx={globalIdx}>
        ...{' '}
      </span>
    );
  }

  return (
    <span data-sentence-idx={globalIdx}>
      <AlignedSentence
        sentence={sentence}
        paragraphIdx={paragraphIdx}
        sentenceIdx={localSentenceIdx}
        side="translation"
      />{' '}
    </span>
  );
}
