'use client';

interface TranslationProgressProps {
  pageIndex: number | null;
}

export default function TranslationProgress({ pageIndex }: TranslationProgressProps) {
  if (pageIndex === null) return null;

  return (
    <div className="fixed bottom-14 right-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-base-300/90 backdrop-blur-sm shadow-md text-xs text-base-content/70">
      <span className="loading loading-spinner loading-xs"></span>
      <span>Translating page {pageIndex + 1}</span>
    </div>
  );
}
