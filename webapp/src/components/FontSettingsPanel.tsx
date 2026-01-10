'use client';

import { RxLineHeight } from 'react-icons/rx';
import { useSettingsStore, FONT_SIZE_LIMITS, LINE_HEIGHT_LIMITS, FONT_FAMILIES, FontFamily } from '@/store/settingsStore';
import Slider from './Slider';

interface FontSettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function FontSettingsPanel({ isOpen, onClose }: FontSettingsPanelProps) {
  const { fontSize, lineHeight, fontFamily, setFontSize, setLineHeight, setFontFamily } = useSettingsStore();

  if (!isOpen) return null;

  const handleFontSizeChange = (value: number) => {
    setFontSize(value);
  };

  const handleLineHeightChange = (value: number) => {
    // Convert slider value (12-24) to line height (1.2-2.4)
    setLineHeight(value / 10);
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="absolute right-0 top-full mt-2 z-50 bg-base-100 rounded-lg shadow-xl border border-base-300 p-4 w-80">
        <h3 className="text-sm font-semibold mb-4">Text Settings</h3>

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

        {/* Line Spacing Slider */}
        <div className="mb-2">
          <label className="text-xs text-base-content/70 mb-2 block">Line Spacing</label>
          <Slider
            label="Line Spacing"
            initialValue={lineHeight * 10}
            bubbleElement={<RxLineHeight size={16} />}
            minLabel="Tight"
            maxLabel="Loose"
            minClassName="text-xs"
            maxClassName="text-xs"
            min={LINE_HEIGHT_LIMITS.MIN * 10}
            max={LINE_HEIGHT_LIMITS.MAX * 10}
            onChange={handleLineHeightChange}
            heightPx={36}
          />
        </div>

        {/* Preview */}
        <div className="mt-4 pt-4 border-t border-base-300">
          <p
            className="text-base-content/80"
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: lineHeight,
              fontFamily: FONT_FAMILIES[fontFamily]
            }}
          >
            The quick brown fox jumps over the lazy dog.
          </p>
        </div>
      </div>
    </>
  );
}
