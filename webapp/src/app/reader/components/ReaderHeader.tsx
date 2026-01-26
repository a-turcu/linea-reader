'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FiArrowLeft, FiSliders, FiRefreshCw } from 'react-icons/fi';
import { useReaderStore } from '@/store/readerStore';
import FontSettingsPanel from '@/components/FontSettingsPanel';

interface ReaderHeaderProps {
  title: string;
  onRetranslate?: () => void;
  isTranslating?: boolean;
}

export default function ReaderHeader({ title, onRetranslate, isTranslating }: ReaderHeaderProps) {
  const { wordOverlayVisible, toggleWordOverlay, translationHidden, toggleTranslationHidden, viewMode, setViewMode } = useReaderStore();
  const [fontPanelOpen, setFontPanelOpen] = useState(false);

  return (
    <header className="navbar bg-base-200 px-4 shrink-0">
      <div className="flex-none">
        <Link href="/library" className="btn btn-ghost btn-sm btn-circle">
          <FiArrowLeft className="w-5 h-5" />
        </Link>
      </div>

      <div className="flex-1 px-4">
        <h1 className="text-lg font-semibold truncate">{title}</h1>
      </div>

      <div className="flex-none flex items-center gap-1">
        {/* Word-for-word overlay toggle */}
        <button
          className={`btn btn-sm btn-square ${wordOverlayVisible ? 'btn-primary' : 'btn-ghost'}`}
          onClick={toggleWordOverlay}
          title="Toggle word-for-word overlay (W)"
        >
          <span className="text-xs font-bold">W</span>
        </button>

        {/* Thought-for-thought translation toggle */}
        <button
          className={`btn btn-sm btn-square ${translationHidden ? 'btn-primary' : 'btn-ghost'}`}
          onClick={toggleTranslationHidden}
          title="Toggle translation column (T)"
        >
          <span className="text-sm font-bold">T</span>
        </button>

        {/* View mode toggle */}
        <button
          className={`btn btn-sm btn-square ${viewMode === 'interlinear' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setViewMode(viewMode === 'side-by-side' ? 'interlinear' : 'side-by-side')}
          title="Toggle interlinear view (V)"
        >
          <span className="text-xs font-bold">V</span>
        </button>

        {/* Retranslate button */}
        {onRetranslate && (
          <button
            className="btn btn-sm btn-square btn-ghost"
            onClick={onRetranslate}
            disabled={isTranslating}
            title="Clear cache and retranslate"
          >
            <FiRefreshCw className={`w-4 h-4 ${isTranslating ? 'animate-spin' : ''}`} />
          </button>
        )}

        {/* Font settings button */}
        <div className="relative">
          <button
            className={`btn btn-sm btn-square ${fontPanelOpen ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setFontPanelOpen(!fontPanelOpen)}
            title="Text settings"
          >
            <FiSliders className="w-4 h-4" />
          </button>
          <FontSettingsPanel
            isOpen={fontPanelOpen}
            onClose={() => setFontPanelOpen(false)}
          />
        </div>
      </div>
    </header>
  );
}
