/**
 * Settings Store - manages user preferences
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  // Language settings
  sourceLanguage: string;
  targetLanguage: string;

  // Display settings
  fontSize: number;
  lineHeight: number;
  theme: 'light' | 'dark' | 'system';

  // Translation settings
  autoTranslate: boolean;
  preloadPages: number; // Number of pages to preload

  // Actions
  setSourceLanguage: (lang: string) => void;
  setTargetLanguage: (lang: string) => void;
  setFontSize: (size: number) => void;
  setLineHeight: (height: number) => void;
  setTheme: (theme: SettingsState['theme']) => void;
  setAutoTranslate: (auto: boolean) => void;
  setPreloadPages: (pages: number) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      // Defaults
      sourceLanguage: 'nl',
      targetLanguage: 'en',
      fontSize: 16,
      lineHeight: 1.6,
      theme: 'system',
      autoTranslate: true,
      preloadPages: 2,

      setSourceLanguage: (lang) => set({ sourceLanguage: lang }),
      setTargetLanguage: (lang) => set({ targetLanguage: lang }),
      setFontSize: (size) => set({ fontSize: size }),
      setLineHeight: (height) => set({ lineHeight: height }),
      setTheme: (theme) => set({ theme }),
      setAutoTranslate: (auto) => set({ autoTranslate: auto }),
      setPreloadPages: (pages) => set({ preloadPages: pages })
    }),
    {
      name: 'settings-storage'
    }
  )
);

// Language options
export const SUPPORTED_LANGUAGES = [
  { code: 'nl', name: 'Dutch' },
  { code: 'it', name: 'Italian' },
  { code: 'de', name: 'German' },
  { code: 'fr', name: 'French' },
  { code: 'es', name: 'Spanish' },
  { code: 'en', name: 'English' }
] as const;
