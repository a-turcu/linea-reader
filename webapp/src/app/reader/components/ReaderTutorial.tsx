'use client';

import dynamic from 'next/dynamic';
import { useCallback, useMemo } from 'react';
import type { CallBackProps, Step } from 'react-joyride';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useSettingsStore } from '@/store/settingsStore';

const Joyride = dynamic(() => import('react-joyride'), { ssr: false });

const TUTORIAL_STEPS: Step[] = [
  {
    target: '[data-tutorial="translate-prompt"]',
    content: 'Click here to translate this page into English. You can also translate multiple pages at once.',
    disableBeacon: true,
    placement: 'bottom',
  },
  {
    target: '[data-tutorial="view-mode"]',
    content: 'Switch between side-by-side and interlinear layouts. Interlinear places translations directly below each line.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="text-content"]',
    content: 'Click on any word to see its definition, part of speech, and examples. Click on expressions or idioms to understand what they mean.',
    disableBeacon: true,
    placement: 'center',
  },
  {
    target: '[data-tutorial="translation-toggle"]',
    content: 'Hide translations to test your comprehension. Hover over hidden text to peek at the translation.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="batch-translate"]',
    content: 'Translate multiple pages ahead so you can read without interruption.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="toc-sidebar"]',
    content: 'Open the table of contents to jump between chapters.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="display-settings"]',
    content: 'Adjust font size, line height, and font family to your preference.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="page-navigation"]',
    content: 'Navigate pages with these controls, or use your keyboard arrow keys.',
    disableBeacon: true,
    placement: 'top',
  },
];

function getOklch(varName: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return val ? `oklch(${val})` : fallback;
}

export default function ReaderTutorial() {
  const { readerTutorialRunning, stopReaderTutorial } = useOnboardingStore();
  const theme = useSettingsStore(s => s.theme);

  const handleCallback = useCallback((data: CallBackProps) => {
    const { status, action } = data;
    if (status === 'finished' || status === 'skipped' || action === 'close') {
      stopReaderTutorial();
    }
  }, [stopReaderTutorial]);

  // Re-read CSS vars when theme changes
  const joyrideStyles = useMemo(() => ({
    options: {
      primaryColor: getOklch('--p', '#6419E6'),
      backgroundColor: getOklch('--b2', '#ffffff'),
      textColor: getOklch('--bc', '#1f2937'),
      arrowColor: getOklch('--b2', '#ffffff'),
      overlayColor: 'rgba(0, 0, 0, 0.5)',
      zIndex: 10000,
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [theme]);

  if (!readerTutorialRunning) return null;

  return (
    <Joyride
      steps={TUTORIAL_STEPS}
      run={readerTutorialRunning}
      continuous
      showSkipButton
      showProgress
      disableScrolling
      callback={handleCallback}
      styles={joyrideStyles}
      locale={{
        back: 'Back',
        close: 'Close',
        last: 'Done',
        next: 'Next',
        skip: 'Skip tutorial',
      }}
    />
  );
}
