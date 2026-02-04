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
    ? `Translating page ${activity.pageIndex + 1}...`
    : `Aligning page ${activity.pageIndex + 1}...`;

  return (
    <div className="flex items-center gap-2 text-sm text-base-content/70">
      <span className="loading loading-spinner loading-xs"></span>
      <span>{phaseText}</span>
    </div>
  );
}
