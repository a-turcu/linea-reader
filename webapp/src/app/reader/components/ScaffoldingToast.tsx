'use client';

import { useEffect, useState } from 'react';
import { useOnboardingStore } from '@/store/onboardingStore';

interface ScaffoldingToastProps {
  hasBlurredSentences: boolean;
  bottomBarVisible: boolean;
}

export default function ScaffoldingToast({
  hasBlurredSentences,
  bottomBarVisible,
}: ScaffoldingToastProps) {
  const {
    scaffoldingToastDismissedForever,
    scaffoldingToastShownThisSession,
    dismissScaffoldingToast,
    dismissScaffoldingToastForever,
  } = useOnboardingStore();

  const [revealed, setRevealed] = useState(false);

  const shouldShow =
    hasBlurredSentences &&
    !scaffoldingToastDismissedForever &&
    !scaffoldingToastShownThisSession;

  useEffect(() => {
    if (!shouldShow) return;
    // Small delay so the blur renders first, then the toast explains it
    const timer = setTimeout(() => setRevealed(true), 400);
    return () => {
      clearTimeout(timer);
      setRevealed(false);
    };
  }, [shouldShow]);

  const visible = shouldShow && revealed;

  // Auto-dismiss after 8 seconds
  useEffect(() => {
    if (visible) {
      const timer = setTimeout(() => {
        dismissScaffoldingToast();
      }, 8000);
      return () => clearTimeout(timer);
    }
  }, [visible, dismissScaffoldingToast]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-x-0 flex justify-center z-30 transition-all duration-300 ease-in-out
        ${bottomBarVisible ? 'bottom-14' : 'bottom-3'}`}
      style={{ animation: 'pillIn 0.3s ease-out forwards' }}
    >
      <div className="flex items-center gap-4 px-5 py-2.5 rounded-full bg-base-300/88 backdrop-blur-lg border border-base-content/8 shadow-lg">
        <div className="text-sm text-base-content/75 whitespace-nowrap">
          <span>Translations fade as you learn.</span>
          {' '}
          <span className="text-base-content/50">Hover the original to reveal.</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="text-xs text-base-content/40 hover:text-base-content/60 whitespace-nowrap transition-colors"
            onClick={dismissScaffoldingToastForever}
          >
            Don&apos;t show again
          </button>
          <button
            className="px-4 py-1.5 rounded-full bg-primary text-primary-content text-xs font-medium whitespace-nowrap hover:brightness-110 transition-all"
            onClick={dismissScaffoldingToast}
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
