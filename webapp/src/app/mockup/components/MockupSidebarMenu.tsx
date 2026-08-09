'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ChevronRight, X } from 'lucide-react';

interface TOCItem {
  id: number;
  label: string;
  subitems?: TOCItem[];
}

interface MockBook {
  title: string;
  author?: string;
  coverImageUrl?: string;
}

interface MockupSidebarMenuProps {
  book: MockBook;
  toc: TOCItem[];
  currentPage: number;
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (pageIndex: number) => void;
}

export default function MockupSidebarMenu({
  book,
  toc,
  currentPage,
  isOpen,
  onClose,
  onNavigate,
}: MockupSidebarMenuProps) {
  const [userExpandedItems, setUserExpandedItems] = useState<Set<number>>(new Set());
  const sidebarRef = useRef<HTMLDivElement>(null);

  const toggleExpanded = useCallback((id: number) => {
    setUserExpandedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleItemClick = useCallback((item: TOCItem) => {
    if (item.id >= 0) {
      onNavigate(item.id);
      if (window.innerWidth < 1280) onClose();
    }
  }, [onNavigate, onClose]);

  const expandedItems = useMemo(() => {
    return userExpandedItems;
  }, [userExpandedItems]);

  const renderTocItem = (item: TOCItem, depth: number = 0) => {
    const hasChildren = item.subitems && item.subitems.length > 0;
    const isExpanded = expandedItems.has(item.id);

    return (
      <div key={item.id}>
        <button
          className={`w-full text-left flex items-center gap-1.5 py-1.5 px-3 text-sm rounded-md transition-colors
            ${item.id === currentPage
              ? 'bg-primary/15 text-primary font-medium'
              : 'text-base-content/80 hover:bg-base-300/50'
            }`}
          style={{ paddingLeft: `${depth * 16 + 12}px` }}
          onClick={() => {
            if (hasChildren) toggleExpanded(item.id);
            handleItemClick(item);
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
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 xl:hidden"
          onClick={onClose}
        />
      )}

      <div
        ref={sidebarRef}
        className={`fixed top-0 left-0 h-full w-72 z-50 bg-base-200 border-r border-base-300
          flex flex-col shadow-xl
          transition-transform duration-200 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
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
