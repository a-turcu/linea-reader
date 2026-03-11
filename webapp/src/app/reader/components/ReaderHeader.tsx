'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Menu,
  Columns2,
  AlignLeft,
  Eye,
  EyeOff,
  Languages,
  RotateCw,
  Settings2,
  Maximize,
  Minimize,
  HelpCircle,
} from 'lucide-react';
import { useReaderStore } from '@/store/readerStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import FontSettingsPanel from '@/components/FontSettingsPanel';

interface ReaderHeaderProps {
  title: string;
  onRetranslate?: () => void;
  isTranslating?: boolean;
  onOpenTranslateModal?: () => void;
  visible: boolean;
  barProps: {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
  };
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onToggleSidebar: () => void;
}

export default function ReaderHeader({
  title,
  onRetranslate,
  isTranslating,
  onOpenTranslateModal,
  visible,
  barProps,
  isFullscreen,
  onToggleFullscreen,
  onToggleSidebar,
}: ReaderHeaderProps) {
  const { translationHidden, toggleTranslationHidden, viewMode, setViewMode } = useReaderStore();
  const { startReaderTutorial } = useOnboardingStore();
  const [fontPanelOpen, setFontPanelOpen] = useState(false);

  return (
    <header
      {...barProps}
      className={`fixed top-0 left-0 right-0 z-40 h-11 flex items-center px-4 gap-1
        bg-base-200/95 backdrop-blur-sm shadow-sm
        transition-all duration-300 ease-in-out
        ${visible || fontPanelOpen ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-full pointer-events-none'}`}
    >
      {/* Left tools */}
      <div className="flex items-center gap-1">
        <button
          className="btn btn-ghost btn-sm btn-square hover:bg-base-content/15"
          onClick={onToggleSidebar}
          title="Table of contents (M)"
          data-tutorial="toc-sidebar"
        >
          <Menu className="w-[18px] h-[18px]" />
        </button>

        <Link
          href="/library"
          className="btn btn-ghost btn-sm btn-square hover:bg-base-content/15"
          title="Back to library"
        >
          <ArrowLeft className="w-[18px] h-[18px]" />
        </Link>

        <button
          className={`btn btn-sm btn-square ${viewMode === 'interlinear' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setViewMode(viewMode === 'side-by-side' ? 'interlinear' : 'side-by-side')}
          title={viewMode === 'side-by-side' ? 'Switch to interlinear view (V)' : 'Switch to side-by-side view (V)'}
          data-tutorial="view-mode"
        >
          {viewMode === 'interlinear' ? (
            <AlignLeft className="w-[18px] h-[18px]" />
          ) : (
            <Columns2 className="w-[18px] h-[18px]" />
          )}
        </button>

        <button
          className={`btn btn-sm btn-square ${translationHidden ? 'btn-ghost' : 'btn-primary'}`}
          onClick={toggleTranslationHidden}
          title={translationHidden ? 'Show translations (T)' : 'Hide translations (T)'}
          data-tutorial="translation-toggle"
        >
          {translationHidden ? (
            <EyeOff className="w-[18px] h-[18px]" />
          ) : (
            <Eye className="w-[18px] h-[18px]" />
          )}
        </button>
      </div>

      {/* Center title */}
      <div className="flex-1 text-center">
        <h1 className="text-sm font-medium truncate text-base-content/70">{title}</h1>
      </div>

      {/* Right tools */}
      <div className="flex items-center gap-1">
        {onOpenTranslateModal && (
          <button
            className="btn btn-sm btn-square btn-ghost hover:bg-base-content/15"
            onClick={onOpenTranslateModal}
            disabled={isTranslating}
            title="Translate pages ahead"
            data-tutorial="batch-translate"
          >
            <Languages className="w-[18px] h-[18px]" />
          </button>
        )}

        {onRetranslate && (
          <button
            className="btn btn-sm btn-square btn-ghost hover:bg-base-content/15"
            onClick={onRetranslate}
            disabled={isTranslating}
            title="Retranslate current page"
          >
            <RotateCw className={`w-[18px] h-[18px] ${isTranslating ? 'animate-spin' : ''}`} />
          </button>
        )}

        <div className="relative">
          <button
            className={`btn btn-sm btn-square ${fontPanelOpen ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setFontPanelOpen(!fontPanelOpen)}
            title="Display settings"
            data-tutorial="display-settings"
          >
            <Settings2 className="w-[18px] h-[18px]" />
          </button>
          <FontSettingsPanel
            isOpen={fontPanelOpen}
            onClose={() => setFontPanelOpen(false)}
          />
        </div>

        <button
          className="btn btn-ghost btn-sm btn-square hover:bg-base-content/15"
          onClick={startReaderTutorial}
          title="Show tutorial"
        >
          <HelpCircle size={18} />
        </button>

        <button
          className="btn btn-sm btn-square btn-ghost hover:bg-base-content/15"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
        >
          {isFullscreen ? (
            <Minimize className="w-[18px] h-[18px]" />
          ) : (
            <Maximize className="w-[18px] h-[18px]" />
          )}
        </button>
      </div>
    </header>
  );
}
