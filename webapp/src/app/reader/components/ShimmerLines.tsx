'use client';

interface ShimmerLinesProps {
  /** Number of paragraph groups to render */
  paragraphCount: number;
  /** Approximate lines per paragraph group */
  linesPerParagraph?: number;
  /** Whether to animate (pulse). Default true. Set false for static placeholder. */
  animated?: boolean;
}

/** Varying widths for visual variety within a paragraph */
const LINE_WIDTHS = ['w-full', 'w-[92%]', 'w-[78%]', 'w-[95%]', 'w-[85%]', 'w-[70%]'];

export default function ShimmerLines({
  paragraphCount,
  linesPerParagraph = 3,
  animated = true,
}: ShimmerLinesProps) {
  return (
    <div className="space-y-6">
      {Array.from({ length: paragraphCount }, (_, paraIdx) => (
        <div key={paraIdx} className={`space-y-1.5 ${animated ? 'animate-pulse' : ''}`}>
          {Array.from({ length: linesPerParagraph }, (_, lineIdx) => {
            // Last line of each paragraph is shorter
            const isLast = lineIdx === linesPerParagraph - 1;
            const widthClass = isLast
              ? LINE_WIDTHS[(paraIdx * 3 + lineIdx) % 3 + 3]  // shorter widths
              : LINE_WIDTHS[(paraIdx * 2 + lineIdx) % 3];      // full-ish widths
            return (
              <div
                key={lineIdx}
                className={`h-[1em] bg-base-300/50 rounded ${widthClass}`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
