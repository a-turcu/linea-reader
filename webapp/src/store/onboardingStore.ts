import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { updateUserPreference } from '@/lib/db/actions';

interface OnboardingState {
  welcomeModalSeen: boolean;
  readerTutorialSeen: boolean;
  readerTutorialRunning: boolean;

  setWelcomeModalSeen: () => void;
  setReaderTutorialSeen: () => void;
  startReaderTutorial: () => void;
  stopReaderTutorial: () => void;
  resetOnboarding: () => void;
  hydrateFromServer: (prefs: { welcomeModalSeen: boolean; readerTutorialSeen: boolean }) => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      welcomeModalSeen: false,
      readerTutorialSeen: false,
      readerTutorialRunning: false,

      setWelcomeModalSeen: () => {
        set({ welcomeModalSeen: true });
        updateUserPreference('welcomeModalSeen', true).catch(console.error);
      },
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
        set({ welcomeModalSeen: false, readerTutorialSeen: false, readerTutorialRunning: false });
        updateUserPreference('welcomeModalSeen', false).catch(console.error);
        updateUserPreference('readerTutorialSeen', false).catch(console.error);
      },
      hydrateFromServer: (prefs) => set({
        welcomeModalSeen: prefs.welcomeModalSeen,
        readerTutorialSeen: prefs.readerTutorialSeen,
      }),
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
