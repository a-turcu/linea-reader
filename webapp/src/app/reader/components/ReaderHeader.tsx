'use client';

import Link from 'next/link';
import { FiArrowLeft, FiEye, FiEyeOff, FiSettings, FiRefreshCw } from 'react-icons/fi';
import { useReaderStore } from '@/store/readerStore';

interface ReaderHeaderProps {
  title: string;
  onRetranslate?: () => void;
  isTranslating?: boolean;
}

export default function ReaderHeader({ title, onRetranslate, isTranslating }: ReaderHeaderProps) {
  const { wordOverlayVisible, toggleWordOverlay, viewMode, setViewMode } = useReaderStore();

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

      <div className="flex-none gap-2">
        {/* View mode toggle */}
        <div className="join">
          <button
            className={`join-item btn btn-sm ${viewMode === 'side-by-side' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('side-by-side')}
            title="Side by side view"
          >
            ⧉
          </button>
          <button
            className={`join-item btn btn-sm ${viewMode === 'original-only' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('original-only')}
            title="Original only"
          >
            ☰
          </button>
        </div>

        {/* Word overlay toggle */}
        <button
          className={`btn btn-sm ${wordOverlayVisible ? 'btn-primary' : 'btn-ghost'}`}
          onClick={toggleWordOverlay}
          title="Toggle word-for-word translations (W)"
        >
          {wordOverlayVisible ? <FiEye className="w-4 h-4" /> : <FiEyeOff className="w-4 h-4" />}
        </button>

        {/* Retranslate button */}
        {onRetranslate && (
          <button
            className="btn btn-sm btn-ghost"
            onClick={onRetranslate}
            disabled={isTranslating}
            title="Clear cache and retranslate"
          >
            <FiRefreshCw className={`w-4 h-4 ${isTranslating ? 'animate-spin' : ''}`} />
          </button>
        )}

        <button className="btn btn-ghost btn-sm btn-circle">
          <FiSettings className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
}
