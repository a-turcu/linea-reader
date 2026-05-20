'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Download, BookOpen, Search } from 'lucide-react';
import { useVocabularyStore } from '@/store/vocabularyStore';
import { useSettingsStore } from '@/store/settingsStore';
import { computeDisplayLevel, type DisplayLevel } from '@/lib/vocabularyUtils';
import type { VocabEntry } from '@/types/vocabulary';

function exportToCSV(entries: VocabEntry[]): void {
  const BOM = '\uFEFF';
  const now = Date.now();
  const header = 'Word,Lemma,Language,Type,Translation,Level,Lookups\n';
  const rows = entries.map(e => {
    const level = computeDisplayLevel(e, now);
    return [
      `"${e.surfaceForm}"`,
      `"${e.lemma || ''}"`,
      e.language,
      e.type,
      `"${e.lastTranslation || ''}"`,
      level,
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

function LevelBadge({ level }: { level: DisplayLevel }) {
  return (
    <span className="font-mono text-sm tabular-nums px-1.5 py-0.5 rounded bg-base-200">
      {level}
    </span>
  );
}

function VocabRow({ entry, level }: { entry: VocabEntry; level: DisplayLevel }) {
  const displayWord = entry.lemma || entry.surfaceForm;
  const showSurfaceForm = entry.lemma && entry.lemma !== entry.surfaceForm;

  return (
    <tr className="group/row">
      <td>
        <div className="flex items-center gap-1.5">
          <span className="font-medium">{displayWord}</span>
          {showSurfaceForm && (
            <span className="text-base-content/40 text-xs">({entry.surfaceForm})</span>
          )}
        </div>
      </td>
      <td className="text-base-content/60 text-sm">
        {entry.lastTranslation || <span className="text-base-content/30">&mdash;</span>}
      </td>
      <td>
        <LevelBadge level={level} />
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
          <div className="flex items-center gap-1.5">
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
        <LevelBadge level={level} />
      </div>
    </div>
  );
}

export default function VocabularyContent({ onNavigateToLibrary }: { onNavigateToLibrary?: () => void }) {
  const languageFilter = useSettingsStore(s => s.sourceLanguage);
  const [levelFilter, setLevelFilter] = useState<DisplayLevel | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const vocabMap = useVocabularyStore(s => s.vocabMap);
  const initialized = useVocabularyStore(s => s.initialized);

  useEffect(() => {
    useVocabularyStore.getState().initialize();
  }, []);

  useEffect(() => {
    if (!showExportMenu) return;
    const handler = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setShowExportMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showExportMenu]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const allEntries = useMemo(() => {
    return Array.from(vocabMap.values());
  }, [vocabMap]);

  const [now] = useState(Date.now);

  const levelMap = useMemo(() => {
    const lm = new Map<string, DisplayLevel>();
    for (const entry of allEntries) {
      const key = `${entry.surfaceForm}_${entry.language}`;
      lm.set(key, computeDisplayLevel(entry, now));
    }
    return lm;
  }, [allEntries, now]);

  const filteredEntries = useMemo(() => {
    const search = debouncedSearch.toLowerCase();
    return allEntries
      .filter(e => {
        if (e.language !== languageFilter) return false;
        const level = levelMap.get(`${e.surfaceForm}_${e.language}`) ?? 1;
        if (levelFilter !== 'all' && level !== levelFilter) return false;
        if (search) {
          const matchesSurface = e.surfaceForm.toLowerCase().includes(search);
          const matchesLemma = e.lemma?.toLowerCase().includes(search);
          const matchesTranslation = e.lastTranslation?.toLowerCase().includes(search);
          if (!matchesSurface && !matchesLemma && !matchesTranslation) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const la = levelMap.get(`${a.surfaceForm}_${a.language}`) ?? 1;
        const lb = levelMap.get(`${b.surfaceForm}_${b.language}`) ?? 1;
        return la - lb;
      });
  }, [allEntries, languageFilter, levelFilter, debouncedSearch, levelMap]);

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
      <div className="flex items-center justify-center py-20">
        <span className="loading loading-spinner loading-md" />
      </div>
    );
  }

  const isEmpty = allEntries.length === 0;

  return (
    <div className="container mx-auto p-4 max-w-4xl">
      {isEmpty ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <BookOpen className="w-12 h-12 text-base-content/20 mb-4" />
          <h2 className="text-lg font-medium text-base-content/70 mb-2">
            Start reading to build your vocabulary
          </h2>
          <p className="text-sm text-base-content/50 mb-6 max-w-sm">
            Words you look up while reading will appear here, organized by how well you know them.
          </p>
          {onNavigateToLibrary && (
            <button
              onClick={onNavigateToLibrary}
              className="btn btn-primary btn-sm"
            >
              Go to Library
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm text-base-content/50 tabular-nums">
              {filteredEntries.length} {filteredEntries.length === 1 ? 'word' : 'words'}
            </span>
            <div className="relative" ref={exportRef}>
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
          </div>

          <div className="flex flex-wrap items-center gap-3 mb-4">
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
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="table table-sm table-fixed">
              <thead>
                <tr>
                  <th className="w-[40%]">Word</th>
                  <th className="w-[40%]">Translation</th>
                  <th className="w-[20%]">Knowledge Level</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map(entry => {
                  const key = `${entry.surfaceForm}_${entry.language}`;
                  const level = levelMap.get(key) ?? 1;
                  return (
                    <VocabRow
                      key={key}
                      entry={entry}
                      level={level}
                    />
                  );
                })}
              </tbody>
            </table>
            {filteredEntries.length === 0 && (
              <p className="text-center text-sm text-base-content/50 py-8">
                {debouncedSearch
                  ? `No words matching "${debouncedSearch}"`
                  : 'No entries match your filters.'}
              </p>
            )}
          </div>

          <div className="md:hidden">
            {filteredEntries.map(entry => {
              const key = `${entry.surfaceForm}_${entry.language}`;
              const level = levelMap.get(key) ?? 1;
              return (
                <VocabCard
                  key={key}
                  entry={entry}
                  level={level}
                />
              );
            })}
            {filteredEntries.length === 0 && (
              <p className="text-center text-sm text-base-content/50 py-8">
                {debouncedSearch
                  ? `No words matching "${debouncedSearch}"`
                  : 'No entries match your filters.'}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
