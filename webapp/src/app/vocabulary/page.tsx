'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, BookOpen, Search, Eye } from 'lucide-react';
import { useVocabularyStore } from '@/store/vocabularyStore';
import { computeDisplayLevel, computeRetention, LEVEL_LABELS, type DisplayLevel } from '@/lib/vocabularyUtils';
import type { VocabEntry } from '@/types/vocabulary';

type TabType = 'words' | 'expressions';

function exportToCSV(entries: VocabEntry[]): void {
  const BOM = '\uFEFF';
  const now = Date.now();
  const header = 'Word,Lemma,Language,Type,Translation,Level,Encounters,Lookups\n';
  const rows = entries.map(e => {
    const level = computeDisplayLevel(e, now);
    return [
      `"${e.surfaceForm}"`,
      `"${e.lemma || ''}"`,
      e.language,
      e.type,
      `"${e.lastTranslation || ''}"`,
      level,
      e.encounterCount,
      e.lookupCount,
    ].join(',');
  }).join('\n');

  const blob = new Blob([BOM + header + rows], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `linea-vocabulary-${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportToAnki(entries: VocabEntry[]): void {
  const withContext = entries.filter(e => e.lastTranslation || e.lastContext);
  const rows = withContext.map(e => {
    const front = e.surfaceForm + (e.lemma && e.lemma !== e.surfaceForm ? ` (${e.lemma})` : '');
    const back = e.lastTranslation || e.lastContext!;
    return `${front}\t${back}`;
  }).join('\n');

  const blob = new Blob([rows], { type: 'text/tab-separated-values;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `linea-vocabulary-${new Date().toISOString().split('T')[0]}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

function StatsBadge({ label, count }: { label: string; count: number }) {
  return (
    <span className="text-base-content/70">
      {count.toLocaleString()} <span className="text-base-content/50">{label}</span>
    </span>
  );
}

const ALL_LEVELS: DisplayLevel[] = [1, 2, 3, 4, 5];

function LevelControl({ entry, level }: { entry: VocabEntry; level: DisplayLevel }) {
  const setLevel = useVocabularyStore(s => s.setLevel);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="font-mono text-sm tabular-nums px-1.5 py-0.5 rounded hover:bg-base-200 transition-colors cursor-pointer"
        title={`${LEVEL_LABELS[level]} — click to change`}
        aria-label={`Knowledge level ${level} out of 5, ${LEVEL_LABELS[level]}. Click to change.`}
      >
        {level}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-20 bg-base-200 rounded-lg shadow-lg border border-base-300 py-1 min-w-[120px]">
          {ALL_LEVELS.map(l => (
            <button
              key={l}
              onClick={() => {
                if (l !== level) setLevel(entry.surfaceForm, entry.language, l);
                setOpen(false);
              }}
              className={`w-full text-left px-3 py-1 text-sm hover:bg-base-300 transition-colors flex items-center gap-2 ${l === level ? 'font-medium' : 'text-base-content/70'}`}
            >
              <span className="font-mono w-4">{l}</span>
              <span>{LEVEL_LABELS[l]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function VocabRow({ entry, level }: { entry: VocabEntry; level: DisplayLevel }) {
  const displayWord = entry.lemma || entry.surfaceForm;
  const showSurfaceForm = entry.lemma && entry.lemma !== entry.surfaceForm;

  return (
    <tr className="group/row hover">
      <td>
        <span className="font-medium">{displayWord}</span>
        {showSurfaceForm && (
          <span className="text-base-content/40 text-xs ml-1.5">({entry.surfaceForm})</span>
        )}
      </td>
      <td className="text-base-content/60 text-sm">
        {entry.lastTranslation || <span className="text-base-content/30">&mdash;</span>}
      </td>
      <td>
        <LevelControl entry={entry} level={level} />
      </td>
    </tr>
  );
}

function VocabCard({ entry, level }: { entry: VocabEntry; level: DisplayLevel }) {
  const displayWord = entry.lemma || entry.surfaceForm;
  const showSurfaceForm = entry.lemma && entry.lemma !== entry.surfaceForm;

  return (
    <div className="py-3 border-b border-base-300 last:border-b-0 group/row">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="font-medium">{displayWord}</span>
            {showSurfaceForm && (
              <span className="text-base-content/40 text-xs">({entry.surfaceForm})</span>
            )}
            {entry.type === 'expression' && (
              <span className="text-xs text-base-content/40 italic">expr</span>
            )}
          </div>
          {entry.lastTranslation && (
            <p className="text-sm text-base-content/60 mt-0.5">{entry.lastTranslation}</p>
          )}
        </div>
        <LevelControl entry={entry} level={level} />
      </div>
    </div>
  );
}

export default function VocabularyPage() {
  const router = useRouter();
  const [tab, setTab] = useState<TabType>('words');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<DisplayLevel | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const vocabMap = useVocabularyStore(s => s.vocabMap);
  const vocabVersion = useVocabularyStore(s => s.vocabVersion);
  const initialized = useVocabularyStore(s => s.initialized);

  useEffect(() => {
    useVocabularyStore.getState().initialize();
  }, []);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const allEntries = useMemo(() => {
    return Array.from(vocabMap.values());
  }, [vocabMap, vocabVersion]);

  const languages = useMemo(() => {
    const langs = new Set(allEntries.map(e => e.language));
    return Array.from(langs).sort();
  }, [allEntries]);

  const now = useMemo(() => Date.now(), [vocabMap, vocabVersion]);

  // Pre-compute levels for all entries
  const levelMap = useMemo(() => {
    const map = new Map<string, DisplayLevel>();
    for (const entry of allEntries) {
      const key = `${entry.surfaceForm}_${entry.language}`;
      map.set(key, computeDisplayLevel(entry, now));
    }
    return map;
  }, [allEntries, now]);

  const getLevel = (entry: VocabEntry): DisplayLevel =>
    levelMap.get(`${entry.surfaceForm}_${entry.language}`) ?? 1;

  // Pre-compute retention for review-soon filter
  const retentionMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of allEntries) {
      const key = `${entry.surfaceForm}_${entry.language}`;
      map.set(key, computeRetention(entry, now));
    }
    return map;
  }, [allEntries, now]);

  const getRetention = (entry: VocabEntry) =>
    retentionMap.get(`${entry.surfaceForm}_${entry.language}`) ?? 0;

  const isActivelyInteracted = (e: VocabEntry) =>
    e.lookupCount > 0 || e.hoverCount > 0 || e.manualAdjustment !== 0;

  const filteredEntries = useMemo(() => {
    const search = debouncedSearch.toLowerCase();
    return allEntries
      .filter(e => {
        if (!showAll && !isActivelyInteracted(e)) return false;
        if (tab === 'words' && e.type !== 'word') return false;
        if (tab === 'expressions' && e.type !== 'expression') return false;
        if (languageFilter !== 'all' && e.language !== languageFilter) return false;
        if (levelFilter !== 'all' && getLevel(e) !== levelFilter) return false;
        if (search) {
          const matchesSurface = e.surfaceForm.toLowerCase().includes(search);
          const matchesLemma = e.lemma?.toLowerCase().includes(search);
          const matchesTranslation = e.lastTranslation?.toLowerCase().includes(search);
          if (!matchesSurface && !matchesLemma && !matchesTranslation) return false;
        }
        return true;
      })
      .sort((a, b) => getLevel(a) - getLevel(b));
  }, [allEntries, tab, languageFilter, levelFilter, debouncedSearch, levelMap, showAll]);

  // Review soon: words with 0.2 < R < 0.4, sorted by R ascending, show level
  const reviewSoonEntries = useMemo(() => {
    return allEntries
      .filter(e => {
        if (!showAll && !isActivelyInteracted(e)) return false;
        if (tab === 'words' && e.type !== 'word') return false;
        if (tab === 'expressions' && e.type !== 'expression') return false;
        if (languageFilter !== 'all' && e.language !== languageFilter) return false;
        const R = getRetention(e);
        return R > 0.2 && R < 0.4;
      })
      .sort((a, b) => getRetention(a) - getRetention(b));
  }, [allEntries, tab, languageFilter, retentionMap, showAll]);

  const stats = useMemo(() => {
    const typeFilter = tab === 'words' ? 'word' : 'expression';
    const ofType = allEntries.filter(e => e.type === typeFilter && (showAll || isActivelyInteracted(e)));
    const total = ofType.length;
    const known = ofType.filter(e => getLevel(e) >= 4).length;
    const learning = ofType.filter(e => getLevel(e) === 3).length;
    return { total, known, learning };
  }, [allEntries, tab, levelMap, showAll]);

  const handleExportCSV = useCallback(() => {
    exportToCSV(filteredEntries);
    setShowExportMenu(false);
  }, [filteredEntries]);

  const handleExportAnki = useCallback(() => {
    exportToAnki(filteredEntries);
    setShowExportMenu(false);
  }, [filteredEntries]);

  if (!initialized) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-md" />
      </div>
    );
  }

  const isEmpty = allEntries.length === 0;

  return (
    <div className="min-h-screen bg-base-100" style={{ scrollbarGutter: 'stable' }}>
      {/* Header */}
      <header className="sticky top-0 z-10 bg-base-100 border-b border-base-300">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push('/library')}
              className="btn btn-ghost btn-sm btn-square"
              title="Back to Library"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-semibold">Vocabulary</h1>
          </div>

          {!isEmpty && (
            <div className="relative">
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="btn btn-ghost btn-sm gap-1"
              >
                <Download className="w-4 h-4" />
                Export
              </button>
              {showExportMenu && (
                <ul className="menu bg-base-200 rounded-box shadow-lg absolute right-0 top-full mt-1 w-40 z-20">
                  <li><button onClick={handleExportCSV}>CSV (Excel)</button></li>
                  <li><button onClick={handleExportAnki}>Anki (TSV)</button></li>
                </ul>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <BookOpen className="w-12 h-12 text-base-content/20 mb-4" />
            <h2 className="text-lg font-medium text-base-content/70 mb-2">
              Start reading to build your vocabulary
            </h2>
            <p className="text-sm text-base-content/50 mb-6 max-w-sm">
              Words you encounter while reading will appear here, organized by how well you know them.
            </p>
            <button
              onClick={() => router.push('/library')}
              className="btn btn-primary btn-sm"
            >
              Go to Library
            </button>
          </div>
        ) : (
          <>
            {/* Stats line */}
            <div className="text-sm mb-4 flex items-center gap-1.5">
              <StatsBadge label={tab} count={stats.total} />
              <span className="text-base-content/30">&middot;</span>
              <StatsBadge label="known" count={stats.known} />
              <span className="text-base-content/30">&middot;</span>
              <StatsBadge label="learning" count={stats.learning} />
            </div>

            {/* Tabs + Search + Filters */}
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div role="tablist" className="tabs tabs-boxed tabs-sm">
                <button
                  role="tab"
                  className={`tab ${tab === 'words' ? 'tab-active' : ''}`}
                  onClick={() => setTab('words')}
                >
                  Words
                </button>
                <button
                  role="tab"
                  className={`tab ${tab === 'expressions' ? 'tab-active' : ''}`}
                  onClick={() => setTab('expressions')}
                >
                  Expressions
                </button>
              </div>

              <div className="relative flex-1 min-w-[160px] max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-base-content/40" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search words..."
                  className="input input-xs input-bordered w-full pl-8"
                  aria-label="Search vocabulary"
                />
              </div>

              {languages.length > 1 && (
                <select
                  className="select select-xs select-bordered"
                  value={languageFilter}
                  onChange={e => setLanguageFilter(e.target.value)}
                >
                  <option value="all">All languages</option>
                  {languages.map(l => (
                    <option key={l} value={l}>{l.toUpperCase()}</option>
                  ))}
                </select>
              )}

              <select
                className="select select-xs select-bordered"
                value={levelFilter}
                onChange={e => setLevelFilter(e.target.value === 'all' ? 'all' : Number(e.target.value) as DisplayLevel)}
              >
                <option value="all">All knowledge levels</option>
                <option value="1">1 — New</option>
                <option value="2">2 — Seen</option>
                <option value="3">3 — Learning</option>
                <option value="4">4 — Familiar</option>
                <option value="5">5 — Known</option>
              </select>

              <button
                onClick={() => setShowAll(!showAll)}
                className={`btn btn-ghost btn-xs gap-1 ${showAll ? 'btn-active' : ''}`}
                title={showAll ? 'Showing all tracked words' : 'Showing words you interacted with'}
              >
                <Eye className="w-3.5 h-3.5" />
                Full profile
              </button>
            </div>

            {/* Review soon section */}
            {reviewSoonEntries.length > 0 && (
              <div className="mb-6">
                <h2 className="text-sm font-medium text-warning mb-2">
                  Review soon ({reviewSoonEntries.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  {reviewSoonEntries.slice(0, 20).map(entry => (
                    <span
                      key={`${entry.surfaceForm}_${entry.language}`}
                      className="badge badge-warning badge-outline badge-sm gap-1"
                    >
                      {entry.surfaceForm}
                      <span className="font-mono text-warning/60">{getLevel(entry)}</span>
                    </span>
                  ))}
                  {reviewSoonEntries.length > 20 && (
                    <span className="badge badge-ghost badge-sm">+{reviewSoonEntries.length - 20} more</span>
                  )}
                </div>
              </div>
            )}

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Word</th>
                    <th>Translation</th>
                    <th>Knowledge Level</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map(entry => (
                    <VocabRow
                      key={`${entry.surfaceForm}_${entry.language}`}
                      entry={entry}
                      level={getLevel(entry)}
                    />
                  ))}
                </tbody>
              </table>
              {filteredEntries.length === 0 && (
                <p className="text-center text-sm text-base-content/50 py-8">
                  {debouncedSearch
                    ? `No words matching "${debouncedSearch}"`
                    : !showAll
                    ? 'No words looked up or hovered yet. Click or hover words while reading.'
                    : 'No entries match your filters.'}
                </p>
              )}
            </div>

            {/* Mobile cards */}
            <div className="md:hidden">
              {filteredEntries.map(entry => (
                <VocabCard
                  key={`${entry.surfaceForm}_${entry.language}`}
                  entry={entry}
                  level={getLevel(entry)}
                />
              ))}
              {filteredEntries.length === 0 && (
                <p className="text-center text-sm text-base-content/50 py-8">
                  {debouncedSearch
                    ? `No words matching "${debouncedSearch}"`
                    : !showAll
                    ? 'No words looked up or hovered yet. Click or hover words while reading.'
                    : 'No entries match your filters.'}
                </p>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
