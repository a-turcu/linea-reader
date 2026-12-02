import { create } from 'zustand';

interface LandingLangState {
  lang: string;
  setLang: (lang: string) => void;
}

export const useLandingLang = create<LandingLangState>()(set => ({
  lang: 'nl',
  setLang: lang => set({ lang }),
}));
