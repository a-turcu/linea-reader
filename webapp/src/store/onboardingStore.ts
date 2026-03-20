import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { updateUserPreference } from '@/lib/db/actions';

interface OnboardingState {
  readerTutorialSeen: boolean;
  readerTutorialRunning: boolean;

  setReaderTutorialSeen: () => void;
  startReaderTutorial: () => void;
  stopReaderTutorial: () => void;
  resetOnboarding: () => void;
  hydrateFromServer: (prefs: { readerTutorialSeen: boolean }) => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      readerTutorialSeen: false,
      readerTutorialRunning: false,

      setReaderTutorialSeen: () => {
        set({ readerTutorialSeen: true });
        updateUserPreference('readerTutorialSeen', true).catch(console.error);
      },
      startReaderTutorial: () => set({ readerTutorialRunning: true }),
      stopReaderTutorial: () => {
        set({ readerTutorialRunning: false, readerTutorialSeen: true });
        updateUserPreference('readerTutorialSeen', true).catch(console.error);
      },
      resetOnboarding: () => {
        set({ readerTutorialSeen: false, readerTutorialRunning: false });
        updateUserPreference('readerTutorialSeen', false).catch(console.error);
      },
      hydrateFromServer: (prefs) => set({
        readerTutorialSeen: prefs.readerTutorialSeen,
      }),
    }),
    {
      name: 'onboarding-storage',
      partialize: (state) => ({
        readerTutorialSeen: state.readerTutorialSeen,
      }),
    }
  )
);
