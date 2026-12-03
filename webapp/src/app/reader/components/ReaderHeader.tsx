'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Menu,
  RotateCw,
  Maximize,
  Minimize,
} from 'lucide-react';

interface ReaderHeaderProps {
  title: string;
  onRetranslate?: () => void;
  isTranslating?: boolean;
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
  visible,
  barProps,
  isFullscreen,
  onToggleFullscreen,
  onToggleSidebar,
}: ReaderHeaderProps) {
  return (
    <header
      {...barProps}
      className={`fixed top-0 left-0 right-0 z-40 h-11 flex items-center px-4 gap-1
        bg-base-200/95 backdrop-blur-sm shadow-sm
        transition-all duration-300 ease-in-out
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-full pointer-events-none'}`}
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

      </div>

      {/* Center title */}
      <div className="flex-1 text-center">
        <h1 className="text-sm font-medium truncate text-base-content/70">{title}</h1>
      </div>

      {/* Right tools */}
      <div className="flex items-center gap-1">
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

        <button
          className="btn btn-sm btn-square btn-ghost hover:bg-base-content/15"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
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
