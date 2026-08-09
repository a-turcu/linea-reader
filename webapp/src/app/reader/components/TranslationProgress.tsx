'use client';

interface TranslationProgressProps {
  activity: {
    pageIndex: number;
    phase: 'translating' | 'aligning' | 'enriching';
  } | null;
  syncActivity?: {
    phase: 'downloading' | 'uploading';
    detail?: string;
  } | null;
  backgroundStatus?: string | null;
}

export default function TranslationProgress({ activity, syncActivity, backgroundStatus }: TranslationProgressProps) {
  const text = activity
    ? (activity.phase === 'translating'
        ? `Translating page ${activity.pageIndex + 1}`
        : activity.phase === 'aligning'
          ? `Aligning page ${activity.pageIndex + 1}`
          : `Detecting expressions on page ${activity.pageIndex + 1}`)
    : syncActivity
      ? (syncActivity.phase === 'downloading'
          ? `Syncing translations${syncActivity.detail ? ` — ${syncActivity.detail}` : ''}...`
          : `Uploading translations${syncActivity.detail ? ` — ${syncActivity.detail}` : ''}...`)
      : backgroundStatus ?? null;

  if (!text) return null;

  return (
    <div className="fixed bottom-14 right-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-base-300/90 backdrop-blur-sm shadow-md text-xs text-base-content/70">
      <span className="loading loading-spinner loading-xs"></span>
      <span>{text}</span>
    </div>
  );
}
