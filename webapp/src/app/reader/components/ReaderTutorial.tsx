'use client';

import dynamic from 'next/dynamic';
import { useCallback } from 'react';
import type { CallBackProps, Step } from 'react-joyride';
import { useOnboardingStore } from '@/store/onboardingStore';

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

export default function ReaderTutorial() {
  const { readerTutorialRunning, stopReaderTutorial } = useOnboardingStore();

  const handleCallback = useCallback((data: CallBackProps) => {
    const { status, action } = data;
    if (status === 'finished' || status === 'skipped' || action === 'close') {
      stopReaderTutorial();
    }
  }, [stopReaderTutorial]);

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
      styles={{
        options: {
          primaryColor: typeof window !== 'undefined'
            ? getComputedStyle(document.documentElement).getPropertyValue('--p')
              ? `oklch(${getComputedStyle(document.documentElement).getPropertyValue('--p').trim()})`
              : '#6419E6'
            : '#6419E6',
          zIndex: 10000,
        },
      }}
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
