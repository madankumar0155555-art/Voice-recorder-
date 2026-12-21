import { ArrowUpDown, Loader2, Mic, Search, Sparkles, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Folder, RecorderSettings, Recording, SortDirection, SortField } from '../types/recorder';
import {
  filterAndSortRecordings,
  findTranscriptMatchSnippet,
  formatBytes,
  formatDuration,
  formatRecordingDate,
} from '../utils/audioUtils';
import { RecordingDetailPanel } from './RecordingDetailPanel';

interface LibraryViewProps {
  recordings: Recording[];
  folders: Folder[];
  settings: RecorderSettings;
  selectedId: string | null;
  activeFolderFilter: string | 'all' | 'favorites' | 'unfiled';
  onSelectRecording: (id: string | null) => void;
  onChangeFolderFilter: (filter: string | 'all' | 'favorites' | 'unfiled') => void;
  onUpdateRecording: (updated: Recording, newBlob?: Blob) => Promise<void>;
  onDeleteRecording: (id: string) => Promise<void>;
  onGrantAIConsent: () => void;
  onStartRecordNav: () => void;
}

export function LibraryView({
  recordings,
  folders,
  settings,
  selectedId,
  activeFolderFilter,
  onSelectRecording,
  onChangeFolderFilter,
  onUpdateRecording,
  onDeleteRecording,
  onGrantAIConsent,
  onStartRecordNav,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const [aiSearchLoading, setAiSearchLoading] = useState(false);
  const [aiMatchIds, setAiMatchIds] = useState<string[] | null>(null);
  const [aiSearchError, setAiSearchError] = useState<string | null>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    recordings.forEach((r) => r.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [recordings]);

  const filteredRecordings = useMemo(() => {
    if (aiMatchIds !== null && query.trim()) {
      const idSet = new Set(aiMatchIds);
      return filterAndSortRecordings(
        recordings.filter((r) => idSet.has(r.id)),
        { query: '', folderId: activeFolderFilter, tag: tagFilter, sortField, sortDirection },
      );
    }
    return filterAndSortRecordings(recordings, {
      query,
      folderId: activeFolderFilter,
      tag: tagFilter,
      sortField,
      sortDirection,
    });
  }, [recordings, query, activeFolderFilter, tagFilter, sortField, sortDirection, aiMatchIds]);

  const selectedRecording = useMemo(
    () => recordings.find((r) => r.id === selectedId) || null,
    [recordings, selectedId],
  );

  const activeDesktopRecording = selectedRecording || filteredRecordings[0] || null;

  const runAISearch = async () => {
    const q = query.trim();
    if (!q) return;
    setAiSearchLoading(true);
    setAiSearchError(null);
    try {
      const items = recordings.map((r) => ({
        id: r.id,
        title: r.title,
        text: [r.transcript || '', r.aiInsights?.summary || '', r.tags.join(' ')].join(' ').trim(),
      }));
      const res = await fetch('/api/ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'AI spoken-word search failed.');
      setAiMatchIds(Array.isArray(data.matchingIds) ? data.matchingIds : []);
    } catch (err) {
      setAiSearchError(err instanceof Error ? err.message : 'AI search failed.');
      setAiMatchIds(null);
    } finally {
      setAiSearchLoading(false);
    }
  };

  const filterButtons: Array<{ id: string | 'all' | 'favorites' | 'unfiled'; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'favorites', label: 'Favourites' },
    ...folders.map((f) => ({ id: f.id, label: f.name })),
    { id: 'unfiled', label: 'Unfiled' },
  ];

  const folderNameMap = useMemo(() => {
    const map = new Map<string, string>();
    folders.forEach((f) => map.set(f.id, f.name));
    return map;
  }, [folders]);

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      {/* Header & Search Toolbar */}
      <div className={`${selectedId ? 'hidden lg:block' : 'block'} mb-6`}>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F4F1]">
              Library
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#62625D] dark:text-[#9A9CA2] tabular-nums">
              {filteredRecordings.length} of {recordings.length} recording{recordings.length === 1 ? '' : 's'}
              {aiMatchIds !== null && query.trim() ? ' · AI spoken-word matches' : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-80">
              <Search className="w-4 h-4 text-[#787872] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (aiMatchIds !== null) setAiMatchIds(null);
                  setAiSearchError(null);
                }}
                placeholder="Search titles, tags, or transcripts"
                aria-label="Search recordings and spoken words"
                className="w-full min-h-[42px] pl-9 pr-8 rounded-xl text-sm bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1] placeholder:text-[#8E8E88] focus:outline-none focus:ring-2 focus:ring-[#D93829]/40"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setAiMatchIds(null);
                    setAiSearchError(null);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#787872] hover:text-[#141413] dark:hover:text-[#F4F4F1]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {query.trim() && (
              <button
                type="button"
                onClick={() => void runAISearch()}
                disabled={aiSearchLoading}
                title="Smart semantic search across transcripts"
                className="min-h-[42px] px-3 rounded-xl text-xs font-medium bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {aiSearchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                AI Match
              </button>
            )}
          </div>
        </div>

        {aiSearchError && (
          <p className="mt-2 text-xs text-[#C02F21] dark:text-[#F87171]">{aiSearchError}</p>
        )}

        {/* Filter & Sort Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
            {filterButtons.map((btn) => {
              const active = activeFolderFilter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onChangeFolderFilter(btn.id)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413]'
                      : 'bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] text-[#52524E] dark:text-[#B4B6BC] hover:text-[#141413] dark:hover:text-[#F4F4F1]'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {allTags.length > 0 && (
              <select
                aria-label="Filter by tag"
                value={tagFilter || ''}
                onChange={(e) => setTagFilter(e.target.value || null)}
                className="min-h-[36px] pl-2.5 pr-7 rounded-xl text-xs bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] text-[#3F3F3B] dark:text-[#D4D6DA]"
              >
                <option value="">All tags</option>
                {allTags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Sort recordings"
              value={sortField}
              onChange={(e) => setSortField(e.target.value as SortField)}
              className="min-h-[36px] pl-2.5 pr-7 rounded-xl text-xs bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] text-[#3F3F3B] dark:text-[#D4D6DA]"
            >
              <option value="date">Date</option>
              <option value="duration">Duration</option>
              <option value="name">Name</option>
              <option value="size">File size</option>
            </select>

            <button
              type="button"
              onClick={() => setSortDirection((d) => (d === 'desc' ? 'asc' : 'desc'))}
              aria-label={`Sort direction ${sortDirection === 'desc' ? 'descending' : 'ascending'}`}
              className="min-h-[36px] min-w-[36px] rounded-xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] text-[#3F3F3B] dark:text-[#D4D6DA] flex items-center justify-center hover:bg-[#F3F3EF] dark:hover:bg-[#22242A]"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split View: Recordings List + Active Recording Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* List Column */}
        <div
          className={`lg:col-span-5 xl:col-span-5 ${
            selectedId ? 'hidden lg:block' : 'block'
          }`}
        >
          {filteredRecordings.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#F3F3EF] dark:bg-[#22242A] mx-auto flex items-center justify-center">
                <Mic className="w-5 h-5 text-[#62625D] dark:text-[#9A9CA2]" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-[#141413] dark:text-[#F4F4F1]">
                {recordings.length === 0 ? 'No recordings yet' : 'No matching recordings'}
              </h2>
              <p className="mt-1 text-sm text-[#62625D] dark:text-[#9A9CA2]">
                {recordings.length === 0
                  ? 'Start a voice recording to build your private audio library.'
                  : 'Try adjusting your search query, folder filter, or tag.'}
              </p>
              {recordings.length === 0 && (
                <button
                  type="button"
                  onClick={onStartRecordNav}
                  className="mt-5 min-h-[44px] px-5 rounded-xl text-sm font-medium bg-[#D93829] dark:bg-[#F05243] text-white hover:opacity-95 transition-opacity"
                >
                  Start Recording
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] divide-y divide-[#ECECE7] dark:divide-[#23252A] overflow-hidden">
              {filteredRecordings.map((rec) => {
                const isSelected = activeDesktopRecording?.id === rec.id;
                const snippet = query.trim() ? findTranscriptMatchSnippet(rec, query) : null;
                const folderName = rec.folderId ? folderNameMap.get(rec.folderId) : null;

                return (
                  <div
                    key={rec.id}
                    className={`flex items-start justify-between gap-2 px-4 sm:px-5 py-4 transition-colors ${
                      isSelected
                        ? 'bg-[#F3F3EE] dark:bg-[#202229]'
                        : 'hover:bg-[#F9F9F6] dark:hover:bg-[#1C1E23]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRecording(rec.id)}
                      className="flex-1 min-w-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] rounded-lg"
                    >
                      <p className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1] truncate">
                        {rec.title}
                      </p>
                      <p className="mt-1 text-xs text-[#62625D] dark:text-[#9A9CA2] font-mono tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>{formatDuration(rec.durationSec)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(rec.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">{formatRecordingDate(rec.createdAt)}</span>
                      </p>
                      {(rec.language || folderName || rec.tags.length > 0) && (
                        <p className="mt-1 text-xs text-[#787872] dark:text-[#84878E] truncate">
                          {[
                            rec.language,
                            folderName,
                            ...rec.tags.filter(
                              (t) => t.toLowerCase() !== (rec.language || '').toLowerCase(),
                            ).slice(0, 2),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                      {snippet && (
                        <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F3B] dark:text-[#D4D6DA] bg-white/80 dark:bg-[#111215] rounded-lg px-2.5 py-1.5">
                          {snippet}
                        </p>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateRecording({
                          ...rec,
                          isFavorite: !rec.isFavorite,
                          updatedAt: Date.now(),
                        })
                      }
                      aria-label={rec.isFavorite ? `Remove ${rec.title} from favourites` : `Add ${rec.title} to favourites`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          rec.isFavorite
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[#A0A09A] dark:text-[#5F626A]'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Detail Studio Column */}
        <div
          className={`lg:col-span-7 xl:col-span-7 ${
            selectedId ? 'block' : 'hidden lg:block'
          }`}
        >
          {activeDesktopRecording ? (
            <RecordingDetailPanel
              recording={activeDesktopRecording}
              folders={folders}
              settings={settings}
              onUpdateRecording={onUpdateRecording}
              onDeleteRecording={onDeleteRecording}
              onGrantAIConsent={onGrantAIConsent}
              onBackMobile={() => onSelectRecording(null)}
            />
          ) : (
            <div className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-12 text-center">
              <p className="text-sm text-[#62625D] dark:text-[#9A9CA2]">
                Select a recording to play, edit, transcribe, or translate.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
