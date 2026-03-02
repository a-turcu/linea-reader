'use client';

interface TranslationPromptProps {
  onTranslate: () => void;
  pageCount: number;
}

export default function TranslationPrompt({ onTranslate, pageCount }: TranslationPromptProps) {
  const label = pageCount <= 1
    ? 'Translate this page'
    : `Translate ahead (${pageCount} pages)`;

  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 text-center p-8">
      <div className="text-base-content/60">
        <svg
          className="w-16 h-16 mx-auto mb-4 opacity-50"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
          />
        </svg>
        <p className="text-lg mb-2">This page isn&apos;t translated yet</p>
        <p className="text-sm text-base-content/50 mb-4">
          Click the button below to translate this page and the next few pages.
        </p>
      </div>
      <button
        className="btn btn-primary"
        onClick={onTranslate}
        data-tutorial="translate-prompt"
      >
        {label}
      </button>
    </div>
  );
}
