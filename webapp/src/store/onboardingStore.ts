import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface OnboardingState {
  welcomeModalSeen: boolean;
  readerTutorialSeen: boolean;
  readerTutorialRunning: boolean;

  setWelcomeModalSeen: () => void;
  setReaderTutorialSeen: () => void;
  startReaderTutorial: () => void;
  stopReaderTutorial: () => void;
  resetOnboarding: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      welcomeModalSeen: false,
      readerTutorialSeen: false,
      readerTutorialRunning: false,

      setWelcomeModalSeen: () => set({ welcomeModalSeen: true }),
      setReaderTutorialSeen: () => set({ readerTutorialSeen: true }),
      startReaderTutorial: () => set({ readerTutorialRunning: true }),
      stopReaderTutorial: () => set({ readerTutorialRunning: false, readerTutorialSeen: true }),
      resetOnboarding: () => set({ welcomeModalSeen: false, readerTutorialSeen: false, readerTutorialRunning: false }),
    }),
    {
      name: 'onboarding-storage',
      partialize: (state) => ({
        welcomeModalSeen: state.welcomeModalSeen,
        readerTutorialSeen: state.readerTutorialSeen,
      }),
    }
  )
);
