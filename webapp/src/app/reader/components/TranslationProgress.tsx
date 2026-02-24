'use client';

interface TranslationProgressProps {
  activity: {
    pageIndex: number;
    phase: 'translating' | 'aligning';
  } | null;
}

export default function TranslationProgress({ activity }: TranslationProgressProps) {
  if (!activity) return null;

  const phaseText = activity.phase === 'translating'
    ? `Translating page ${activity.pageIndex + 1}`
    : `Aligning page ${activity.pageIndex + 1}`;

  return (
    <div className="fixed bottom-14 right-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-base-300/90 backdrop-blur-sm shadow-md text-xs text-base-content/70">
      <span className="loading loading-spinner loading-xs"></span>
      <span>{phaseText}</span>
    </div>
  );
}
