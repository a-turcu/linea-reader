import { create } from 'zustand';

interface OnboardingState {
  readerTutorialRunning: boolean;
  startReaderTutorial: () => void;
  stopReaderTutorial: () => void;
}

export const useOnboardingStore = create<OnboardingState>()((set) => ({
  readerTutorialRunning: false,
  startReaderTutorial: () => set({ readerTutorialRunning: true }),
  stopReaderTutorial: () => set({ readerTutorialRunning: false }),
}));
