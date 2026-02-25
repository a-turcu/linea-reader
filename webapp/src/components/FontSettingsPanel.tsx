'use client';

import { useEffect, useRef } from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';
import { useSettingsStore, FONT_SIZE_LIMITS, FONT_FAMILIES, FontFamily } from '@/store/settingsStore';
import Slider from './Slider';

interface FontSettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function FontSettingsPanel({ isOpen, onClose }: FontSettingsPanelProps) {
  const { fontSize, fontFamily, theme, setFontSize, setFontFamily, setTheme } = useSettingsStore();
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        // Also check if the click was on the toggle button (parent handles that)
        const toggleButton = panelRef.current.parentElement?.querySelector('button');
        if (toggleButton && toggleButton.contains(e.target as Node)) return;
        onClose();
      }
    }

    // Delay to avoid closing immediately from the opening click
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFontSizeChange = (value: number) => {
    setFontSize(value);
  };

  return (
    <div ref={panelRef} className="absolute right-0 top-full mt-2 z-50 bg-base-100 rounded-lg shadow-xl border border-base-300 p-4 w-80">
      <h3 className="text-sm font-semibold mb-4">Display Settings</h3>

      {/* Theme Selection */}
      <div className="mb-4">
        <label className="text-xs text-base-content/70 mb-2 block">Theme</label>
        <div className="flex gap-1">
          {([
            { value: 'light' as const, label: 'Light', Icon: Sun },
            { value: 'dark' as const, label: 'Dark', Icon: Moon },
            { value: 'system' as const, label: 'System', Icon: Monitor },
          ]).map(({ value, label, Icon }) => (
            <button
              key={value}
              onClick={() => setTheme(value)}
              className={`flex-1 px-2 py-2 text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                theme === value
                  ? 'bg-primary text-primary-content'
                  : 'bg-base-200 hover:bg-base-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Font Family Selection */}
      <div className="mb-4">
        <label className="text-xs text-base-content/70 mb-2 block">Font Family</label>
        <div className="flex gap-1">
          {(['serif', 'sans-serif', 'monospace'] as FontFamily[]).map((family) => (
            <button
              key={family}
              onClick={() => setFontFamily(family)}
              className={`flex-1 px-2 py-2 text-xs rounded-lg transition-colors ${
                fontFamily === family
                  ? 'bg-primary text-primary-content'
                  : 'bg-base-200 hover:bg-base-300'
              }`}
              style={{ fontFamily: FONT_FAMILIES[family] }}
            >
              {family === 'serif' ? 'Serif' : family === 'sans-serif' ? 'Sans' : 'Mono'}
            </button>
          ))}
        </div>
      </div>

      {/* Font Size Slider */}
      <div className="mb-4">
        <label className="text-xs text-base-content/70 mb-2 block">Font Size</label>
        <Slider
          label="Font Size"
          initialValue={fontSize}
          bubbleLabel={`${fontSize}`}
          minLabel="A"
          maxLabel="A"
          minClassName="text-xs"
          maxClassName="text-lg"
          onChange={handleFontSizeChange}
          min={FONT_SIZE_LIMITS.MIN}
          max={FONT_SIZE_LIMITS.MAX}
          heightPx={36}
        />
      </div>
    </div>
  );
}
