'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, BookOpen } from 'lucide-react';
import { useVocabularyStore } from '@/store/vocabularyStore';
import { computeFamiliarity, computeRetention, getKnowledgeState } from '@/lib/vocabularyUtils';
import type { VocabEntry, KnowledgeState } from '@/types/vocabulary';

type TabType = 'words' | 'expressions';

function exportToCSV(entries: VocabEntry[]): void {
  const BOM = '\uFEFF';
  const header = 'Surface Form,Lemma,Language,Type,Encounters,Lookups,Knowledge State,Last Seen\n';
  const rows = entries.map(e => {
    const state = getKnowledgeState(e, Date.now());
    return [
      `"${e.surfaceForm}"`,
      `"${e.lemma || ''}"`,
      e.language,
      e.type,
      e.encounterCount,
      e.lookupCount,
      state,
      new Date(e.lastSeen).toISOString(),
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
  // Anki TSV: front\tback format — only export words with context (i.e. looked-up words)
  const withContext = entries.filter(e => e.lastContext);
  const rows = withContext.map(e => {
    const front = e.surfaceForm + (e.lemma && e.lemma !== e.surfaceForm ? ` (${e.lemma})` : '');
    const back = e.lastContext!;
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

function VocabRow({ entry, retention, familiarity }: { entry: VocabEntry; retention: number; familiarity: number }) {
  const state = getKnowledgeState(entry, Date.now());
  const stateColors: Record<KnowledgeState, string> = {
    unknown: 'badge-ghost',
    recognized: 'badge-warning',
    known: 'badge-success',
  };

  return (
    <tr className="hover">
      <td className="font-medium">{entry.surfaceForm}</td>
      <td className="text-base-content/60">{entry.lemma || '—'}</td>
      <td className="uppercase text-xs">{entry.language}</td>
      <td className="tabular-nums">{entry.encounterCount}</td>
      <td className="tabular-nums">{entry.lookupCount}</td>
      <td>
        <div className="flex flex-col gap-0.5 min-w-[80px]">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-base-content/50">F</span>
            <span>{familiarity}</span>
          </div>
          <progress className="progress progress-primary h-1 w-full" value={familiarity} max={100} />
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-base-content/50">R</span>
            <span>{Math.round(retention * 100)}%</span>
          </div>
        </div>
      </td>
      <td>
        <span className={`badge badge-xs ${stateColors[state]}`}>{state}</span>
      </td>
      <td className="text-base-content/50 text-xs">
        {new Date(entry.lastSeen).toLocaleDateString()}
      </td>
    </tr>
  );
}

function VocabCard({ entry, retention, familiarity }: { entry: VocabEntry; retention: number; familiarity: number }) {
  const state = getKnowledgeState(entry, Date.now());
  const stateColors: Record<KnowledgeState, string> = {
    unknown: 'badge-ghost',
    recognized: 'badge-warning',
    known: 'badge-success',
  };

  return (
    <div className="card card-compact bg-base-200 shadow-sm">
      <div className="card-body gap-1">
        <div className="flex items-baseline justify-between">
          <span className="font-medium">{entry.surfaceForm}</span>
          <div className="flex items-center gap-1.5">
            <span className={`badge badge-xs ${stateColors[state]}`}>{state}</span>
          </div>
        </div>
        {entry.lemma && entry.lemma !== entry.surfaceForm && (
          <span className="text-xs text-base-content/50">lemma: {entry.lemma}</span>
        )}
        <div className="flex gap-3 text-xs text-base-content/60">
          <span>{entry.encounterCount} encounters</span>
          <span>{entry.lookupCount} lookups</span>
          <span className="uppercase">{entry.language}</span>
        </div>
        <div className="flex flex-col gap-0.5 mt-1">
          <div className="flex items-center justify-between text-xs tabular-nums text-base-content/50">
            <span>Familiarity</span>
            <span>{familiarity} / 100</span>
          </div>
          <progress className="progress progress-primary h-1 w-full" value={familiarity} max={100} />
          <div className="flex items-center justify-between text-xs tabular-nums text-base-content/50">
            <span>Retention</span>
            <span>{Math.round(retention * 100)}%</span>
          </div>
        </div>
        {entry.lastContext && (
          <p className="text-xs text-base-content/50 italic line-clamp-2 mt-1">{entry.lastContext}</p>
        )}
      </div>
    </div>
  );
}

export default function VocabularyPage() {
  const router = useRouter();
  const [tab, setTab] = useState<TabType>('words');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<KnowledgeState | 'all'>('all');
  const [showExportMenu, setShowExportMenu] = useState(false);

  const vocabMap = useVocabularyStore(s => s.vocabMap);
  const initialized = useVocabularyStore(s => s.initialized);

  useEffect(() => {
    useVocabularyStore.getState().initialize();
  }, []);

  const allEntries = useMemo(() => {
    return Array.from(vocabMap.values());
  }, [vocabMap]);

  const languages = useMemo(() => {
    const langs = new Set(allEntries.map(e => e.language));
    return Array.from(langs).sort();
  }, [allEntries]);

  // Compute retention and familiarity for all entries at render time (time-dependent)
  const now = useMemo(() => Date.now(), [vocabMap]);
  const retentionMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of allEntries) {
      const key = `${entry.surfaceForm}_${entry.language}`;
      map.set(key, computeRetention(entry, now));
    }
    return map;
  }, [allEntries, now]);

  const familiarityMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of allEntries) {
      const key = `${entry.surfaceForm}_${entry.language}`;
      map.set(key, computeFamiliarity(entry));
    }
    return map;
  }, [allEntries]);

  const getRetention = (entry: VocabEntry) =>
    retentionMap.get(`${entry.surfaceForm}_${entry.language}`) ?? 0;

  const getFamiliarity = (entry: VocabEntry) =>
    familiarityMap.get(`${entry.surfaceForm}_${entry.language}`) ?? 0;

  const filteredEntries = useMemo(() => {
    return allEntries
      .filter(e => {
        if (tab === 'words' && e.type !== 'word') return false;
        if (tab === 'expressions' && e.type !== 'expression') return false;
        if (languageFilter !== 'all' && e.language !== languageFilter) return false;
        if (stateFilter !== 'all' && getKnowledgeState(e, now) !== stateFilter) return false;
        return true;
      })
      .sort((a, b) => b.lastSeen - a.lastSeen);
  }, [allEntries, tab, languageFilter, stateFilter]);

  // "Review soon" section: words with 0.2 < R < 0.4, sorted by R ascending
  const reviewSoonEntries = useMemo(() => {
    return allEntries
      .filter(e => {
        if (tab === 'words' && e.type !== 'word') return false;
        if (tab === 'expressions' && e.type !== 'expression') return false;
        if (languageFilter !== 'all' && e.language !== languageFilter) return false;
        const R = getRetention(e);
        return R > 0.2 && R < 0.4;
      })
      .sort((a, b) => getRetention(a) - getRetention(b));
  }, [allEntries, tab, languageFilter, retentionMap]);

  const stats = useMemo(() => {
    const total = allEntries.filter(e => e.type === (tab === 'words' ? 'word' : 'expression')).length;
    const known = allEntries.filter(e =>
      e.type === (tab === 'words' ? 'word' : 'expression') &&
      getKnowledgeState(e, now) === 'known'
    ).length;
    const recognized = allEntries.filter(e =>
      e.type === (tab === 'words' ? 'word' : 'expression') &&
      getKnowledgeState(e, now) === 'recognized'
    ).length;
    return { total, known, recognized };
  }, [allEntries, tab, now]);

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
    <div className="min-h-screen bg-base-100">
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
          /* Empty state */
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
              <StatsBadge label="recognized" count={stats.recognized} />
            </div>

            {/* Tabs + Filters */}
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
                value={stateFilter}
                onChange={e => setStateFilter(e.target.value as KnowledgeState | 'all')}
              >
                <option value="all">All states</option>
                <option value="unknown">Unknown</option>
                <option value="recognized">Recognized</option>
                <option value="known">Known</option>
              </select>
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
                      <span className="text-warning/60 tabular-nums">{Math.round(getRetention(entry) * 100)}%</span>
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
                    <th>Lemma</th>
                    <th>Language</th>
                    <th>Encounters</th>
                    <th>Lookups</th>
                    <th>F / R</th>
                    <th>State</th>
                    <th>Last Seen</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map(entry => (
                    <VocabRow key={`${entry.surfaceForm}_${entry.language}`} entry={entry} retention={getRetention(entry)} familiarity={getFamiliarity(entry)} />
                  ))}
                </tbody>
              </table>
              {filteredEntries.length === 0 && (
                <p className="text-center text-sm text-base-content/50 py-8">
                  No entries match your filters.
                </p>
              )}
            </div>

            {/* Mobile cards */}
            <div className="md:hidden space-y-2">
              {filteredEntries.map(entry => (
                <VocabCard key={`${entry.surfaceForm}_${entry.language}`} entry={entry} retention={getRetention(entry)} familiarity={getFamiliarity(entry)} />
              ))}
              {filteredEntries.length === 0 && (
                <p className="text-center text-sm text-base-content/50 py-8">
                  No entries match your filters.
                </p>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
