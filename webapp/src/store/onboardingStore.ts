import { create } from 'zustand';

interface OnboardingState {
  readerTutorialRunning: boolean;
  startReaderTutorial: () => void;
  stopReaderTutorial: () => void;
  // Scaffolding toast: "Translations fade as you learn"
  scaffoldingToastDismissedForever: boolean;
  scaffoldingToastShownThisSession: boolean;
  dismissScaffoldingToast: () => void;
  dismissScaffoldingToastForever: () => void;
}

const SCAFFOLDING_TOAST_KEY = 'linea-scaffolding-toast-dismissed';

export const useOnboardingStore = create<OnboardingState>()((set) => ({
  readerTutorialRunning: false,
  startReaderTutorial: () => set({ readerTutorialRunning: true }),
  stopReaderTutorial: () => set({ readerTutorialRunning: false }),
  scaffoldingToastDismissedForever: typeof window !== 'undefined'
    ? localStorage.getItem(SCAFFOLDING_TOAST_KEY) === 'true'
    : false,
  scaffoldingToastShownThisSession: false,
  dismissScaffoldingToast: () => set({ scaffoldingToastShownThisSession: true }),
  dismissScaffoldingToastForever: () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(SCAFFOLDING_TOAST_KEY, 'true');
    }
    set({ scaffoldingToastDismissedForever: true, scaffoldingToastShownThisSession: true });
  },
}));
