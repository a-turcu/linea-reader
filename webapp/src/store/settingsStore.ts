import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type FontFamily = 'serif' | 'sans-serif';

interface SettingsState {
  sourceLanguage: string;
  targetLanguage: string;
  fontSize: number;
  lineHeight: number;
  fontFamily: FontFamily;
  theme: 'light' | 'dark' | 'system';
  setSourceLanguage: (lang: string) => void;
  setTargetLanguage: (lang: string) => void;
  setFontSize: (size: number) => void;
  setLineHeight: (height: number) => void;
  setFontFamily: (family: FontFamily) => void;
  setTheme: (theme: SettingsState['theme']) => void;
}

export const FONT_FAMILIES: Record<FontFamily, string> = {
  'serif': 'var(--font-literata), Georgia, serif',
  'sans-serif': 'var(--font-geist-sans), system-ui, sans-serif',
};

export const FONT_SIZE_LIMITS = {
  MIN: 18,
  MAX: 35,
  DEFAULT: 21,
} as const;

function responsiveDefaultFontSize(): number {
  if (typeof window === 'undefined') return FONT_SIZE_LIMITS.DEFAULT;
  return Math.min(FONT_SIZE_LIMITS.MAX, Math.max(FONT_SIZE_LIMITS.MIN, Math.round(window.innerWidth / 55)));
}

export const LINE_HEIGHT_LIMITS = {
  MIN: 1.2,
  MAX: 2.4,
  DEFAULT: 1.8,
} as const;

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      sourceLanguage: 'nl',
      targetLanguage: 'en',
      fontSize: responsiveDefaultFontSize(),
      lineHeight: LINE_HEIGHT_LIMITS.DEFAULT,
      fontFamily: 'serif',
      theme: 'light',
      setSourceLanguage: (lang) => set({ sourceLanguage: lang }),
      setTargetLanguage: (lang) => set({ targetLanguage: lang }),
      setFontSize: (size) => set({ fontSize: size }),
      setLineHeight: (height) => set({ lineHeight: height }),
      setFontFamily: (family) => set({ fontFamily: family }),
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'settings-storage',
      version: 2,
      migrate: (persisted: unknown, _version: number) => {
        const state = persisted as Partial<SettingsState>;
        if (state.fontFamily && !(state.fontFamily in FONT_FAMILIES)) {
          state.fontFamily = 'serif';
        }
        delete (state as Record<string, unknown>).autoTranslate;
        delete (state as Record<string, unknown>).preloadPages;
        return state as SettingsState;
      },
    }
  )
);

export const SUPPORTED_LANGUAGES = [
  { code: 'nl', name: 'Nederlands', flagCode: 'nl' },
  { code: 'it', name: 'Italiano', flagCode: 'it' },
  { code: 'de', name: 'Deutsch', flagCode: 'de' },
  { code: 'fr', name: 'Français', flagCode: 'fr' },
  { code: 'es', name: 'Español', flagCode: 'es' },
  { code: 'en', name: 'English', flagCode: 'gb' }
] as const;
