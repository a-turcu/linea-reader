'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ChevronRight, X } from 'lucide-react';
import type { TOCItem, Book } from '@/types/book';
import type { TOCMapping } from '@/lib/tocMapping';
import { findActiveTocItem, getAncestorIds } from '@/lib/tocMapping';

interface SidebarMenuProps {
  book: Book;
  toc: TOCItem[];
  tocMapping: Map<number, TOCMapping>;
  currentPage: number;
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (pageIndex: number) => void;
}

export default function SidebarMenu({
  book,
  toc,
  tocMapping,
  currentPage,
  isOpen,
  onClose,
  onNavigate,
}: SidebarMenuProps) {
  const [expandedItems, setExpandedItems] = useState<Set<number>>(new Set());
  const sidebarRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);

  // Find active TOC item based on current page
  const activeTocId = useMemo(
    () => findActiveTocItem(currentPage, tocMapping, toc),
    [currentPage, tocMapping, toc]
  );

  // Auto-expand ancestors of active item
  useEffect(() => {
    if (activeTocId === null) return;
    const ancestors = getAncestorIds(activeTocId, toc);
    if (ancestors.length > 0) {
      setExpandedItems(prev => {
        const next = new Set(prev);
        for (const id of ancestors) next.add(id);
        return next;
      });
    }
  }, [activeTocId, toc]);

  // Scroll active item into view when sidebar opens
  useEffect(() => {
    if (isOpen && activeItemRef.current) {
      const timer = setTimeout(() => {
        activeItemRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const toggleExpanded = useCallback((id: number) => {
    setExpandedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleItemClick = useCallback((item: TOCItem) => {
    const mapping = tocMapping.get(item.id);
    if (mapping) {
      onNavigate(mapping.pageIndex);
      // Close on narrow screens
      if (window.innerWidth < 1280) onClose();
    }
  }, [tocMapping, onNavigate, onClose]);

  const renderTocItem = (item: TOCItem, depth: number = 0) => {
    const hasChildren = item.subitems && item.subitems.length > 0;
    const isExpanded = expandedItems.has(item.id);
    const isActive = item.id === activeTocId;
    const mapping = tocMapping.get(item.id);
    const isNavigable = !!mapping;

    return (
      <div key={item.id}>
        <button
          ref={isActive ? activeItemRef : undefined}
          className={`w-full text-left flex items-center gap-1.5 py-1.5 px-3 text-sm rounded-md transition-colors
            ${isActive
              ? 'bg-primary/15 text-primary font-medium'
              : isNavigable
                ? 'text-base-content/80 hover:bg-base-300/50'
                : 'text-base-content/40'
            }`}
          style={{ paddingLeft: `${depth * 16 + 12}px` }}
          onClick={() => {
            if (hasChildren) toggleExpanded(item.id);
            if (isNavigable) handleItemClick(item);
          }}
        >
          {hasChildren ? (
            <ChevronRight
              className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150
                ${isExpanded ? 'rotate-90' : ''}`}
            />
          ) : (
            <span className="w-3.5 shrink-0" />
          )}
          <span className="truncate">{item.label}</span>
        </button>

        {hasChildren && isExpanded && (
          <div>
            {item.subitems!.map(sub => renderTocItem(sub, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Backdrop — only on narrow screens */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 xl:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar panel */}
      <div
        ref={sidebarRef}
        className={`fixed top-0 left-0 h-full w-72 z-50 bg-base-200 border-r border-base-300
          flex flex-col shadow-xl
          transition-transform duration-200 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Book header */}
        <div className="flex items-start gap-3 p-4 border-b border-base-300">
          {book.coverImageUrl && (
            <img
              src={book.coverImageUrl}
              alt=""
              className="w-12 h-auto rounded shadow-sm shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-base-content line-clamp-2 leading-tight">
              {book.title}
            </h2>
            {book.author && (
              <p className="text-xs text-base-content/50 mt-1 truncate">
                {book.author}
              </p>
            )}
          </div>
          <button
            className="btn btn-ghost btn-xs btn-square shrink-0 mt-0.5"
            onClick={onClose}
            title="Close menu (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* TOC tree */}
        <nav className="flex-1 overflow-y-auto py-2 px-1 scrollbar-thin">
          {toc.length > 0 ? (
            toc.map(item => renderTocItem(item))
          ) : (
            <p className="text-xs text-base-content/40 text-center py-8">
              No table of contents available
            </p>
          )}
        </nav>
      </div>
    </>
  );
}
