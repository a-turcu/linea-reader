/**
 * Settings Store - manages user preferences
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type FontFamily = 'serif' | 'sans-serif' | 'monospace';

interface SettingsState {
  // Language settings
  sourceLanguage: string;
  targetLanguage: string;

  // Display settings
  fontSize: number;
  lineHeight: number;
  fontFamily: FontFamily;
  theme: 'light' | 'dark' | 'system';

  // Translation settings
  autoTranslate: boolean;
  preloadPages: number; // Number of pages to preload

  // Actions
  setSourceLanguage: (lang: string) => void;
  setTargetLanguage: (lang: string) => void;
  setFontSize: (size: number) => void;
  setLineHeight: (height: number) => void;
  setFontFamily: (family: FontFamily) => void;
  setTheme: (theme: SettingsState['theme']) => void;
  setAutoTranslate: (auto: boolean) => void;
  setPreloadPages: (pages: number) => void;
}

// Font family CSS mappings
export const FONT_FAMILIES: Record<FontFamily, string> = {
  'serif': 'Georgia, "Times New Roman", serif',
  'sans-serif': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  'monospace': '"Fira Code", Consolas, "Courier New", monospace',
};

// Font size limits
export const FONT_SIZE_LIMITS = {
  MIN: 18,
  MAX: 35,
  DEFAULT: 21,
} as const;

// Line height limits
export const LINE_HEIGHT_LIMITS = {
  MIN: 1.2,
  MAX: 2.4,
  DEFAULT: 1.8,
} as const;

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      // Defaults
      sourceLanguage: 'nl',
      targetLanguage: 'en',
      fontSize: FONT_SIZE_LIMITS.DEFAULT,
      lineHeight: LINE_HEIGHT_LIMITS.DEFAULT,
      fontFamily: 'serif',
      theme: 'system',
      autoTranslate: true,
      preloadPages: 2,

      setSourceLanguage: (lang) => set({ sourceLanguage: lang }),
      setTargetLanguage: (lang) => set({ targetLanguage: lang }),
      setFontSize: (size) => set({ fontSize: size }),
      setLineHeight: (height) => set({ lineHeight: height }),
      setFontFamily: (family) => set({ fontFamily: family }),
      setTheme: (theme) => set({ theme }),
      setAutoTranslate: (auto) => set({ autoTranslate: auto }),
      setPreloadPages: (pages) => set({ preloadPages: pages })
    }),
    {
      name: 'settings-storage'
    }
  )
);

// Language options — names in their own language, with flag emoji
export const SUPPORTED_LANGUAGES = [
  { code: 'nl', name: 'Nederlands', flag: '\u{1F1F3}\u{1F1F1}' },
  { code: 'it', name: 'Italiano', flag: '\u{1F1EE}\u{1F1F9}' },
  { code: 'de', name: 'Deutsch', flag: '\u{1F1E9}\u{1F1EA}' },
  { code: 'fr', name: 'Français', flag: '\u{1F1EB}\u{1F1F7}' },
  { code: 'es', name: 'Español', flag: '\u{1F1EA}\u{1F1F8}' },
  { code: 'en', name: 'English', flag: '\u{1F1EC}\u{1F1E7}' }
] as const;
