import {
  LayoutGrid,
  Film,
  Image as ImageIcon,
  Trash2,
  Download,
  Play,
  Plus,
} from 'lucide-react';
import type { HistoryEntry, HistoryFilter } from '../types/editor';
import { formatTimecode } from '../types/editor';
import { Disclosure } from './Disclosure';

interface HistorySidebarProps {
  open: boolean;
  entries: HistoryEntry[];
  pendingIds: Set<string>;
  storageWarning: string | null;
  filter: HistoryFilter;
  onFilterChange: (filter: HistoryFilter) => void;
  onRestoreEntry: (entry: HistoryEntry) => void;
  onDownloadEntry: (entry: HistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onLoadSample: (sampleId: 'alpine-image' | 'studio-product' | 'alpine-video') => void;
  onUploadClick: () => void;
  loadingSampleId: string | null;
}

export function HistorySidebar({
  open,
  entries,
  pendingIds,
  storageWarning,
  filter,
  onFilterChange,
  onRestoreEntry,
  onDownloadEntry,
  onDeleteEntry,
  onClearAll,
  onLoadSample,
  onUploadClick,
  loadingSampleId,
}: HistorySidebarProps) {
  if (!open) return null;

  const filtered = entries.filter((e) => (filter === 'all' ? true : e.kind === filter));

  return (
    <aside
      aria-label="Local history"
      className="w-[236px] shrink-0 flex flex-col studio-panel rounded-xl overflow-hidden m-2 mr-0"
    >
      {/* Clean filter tabs */}
      <div className="grid grid-cols-3 border-b border-blue-300/10 shrink-0">
        {(
          [
            { id: 'all', label: 'All', icon: LayoutGrid },
            { id: 'video', label: 'Video', icon: Film },
            { id: 'image', label: 'Image', icon: ImageIcon },
          ] as Array<{ id: HistoryFilter; label: string; icon: typeof LayoutGrid }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onFilterChange(tab.id)}
              className={`h-10 flex items-center justify-center gap-1.5 text-[11px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none ${
                active
                  ? 'border-[#3b82f6] text-white'
                  : 'border-transparent text-[#7f98bf] hover:text-[#dce8ff]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable job list + collapsed sample drawer */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        <button
          type="button"
          onClick={onUploadClick}
          className="h-8 rounded-lg border border-dashed border-blue-300/20 hover:border-blue-400/55 hover:bg-blue-500/8 text-[12px] font-medium text-[#c5d6f5] hover:text-white flex items-center justify-center gap-1.5 transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New file</span>
        </button>

        {storageWarning && (
          <p className="text-[11px] text-amber-200/85 bg-amber-500/10 border border-amber-400/20 rounded-lg px-2.5 py-2 leading-snug">
            {storageWarning}
          </p>
        )}

        {/* Saved jobs */}
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-[#8ea5cc]">
              Recent · {filtered.length}
            </span>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-[11px] text-[#7f98bf] hover:text-rose-300 transition-colors"
              >
                Clear
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="py-8 px-3 text-center">
              <p className="text-[12px] text-[#9eb4d6]">No saved exports yet</p>
              <p className="text-[11px] text-[#6d87b0] mt-1 leading-relaxed">
                Exports appear here automatically and stay on this device.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((entry) => {
                const isPending = pendingIds.has(entry.id);
                return (
                  <div
                    key={entry.id}
                    className={`group relative flex items-center gap-2 p-1.5 rounded-lg bg-[#091731]/80 border border-blue-300/10 hover:border-blue-400/45 transition-all duration-150 ${
                      isPending ? 'opacity-65' : 'opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onRestoreEntry(entry)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left focus-visible:outline-none"
                    >
                      <div className="relative w-12 h-9 rounded overflow-hidden bg-[#061024] shrink-0">
                        <img
                          src={entry.thumbnailDataUrl}
                          alt={entry.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {entry.kind === 'video' && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                            <Play className="w-2.5 h-2.5 text-white fill-current" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-[#e5eeff] truncate">
                          {entry.name}
                        </div>
                        <div className="text-[10px] text-[#7f98bf] truncate font-mono tabular-nums">
                          {isPending
                            ? 'Saving…'
                            : entry.kind === 'video' && entry.duration > 0
                            ? `${entry.actionSummary} · ${formatTimecode(entry.duration)}`
                            : entry.actionSummary}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      {entry.outputBlob && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDownloadEntry(entry);
                          }}
                          title="Download"
                          className="w-6 h-6 rounded hover:bg-[#2563eb] text-[#9eb4d6] hover:text-white flex items-center justify-center transition-colors"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteEntry(entry.id);
                        }}
                        title="Remove"
                        className="w-6 h-6 rounded hover:bg-rose-600/80 text-[#9eb4d6] hover:text-white flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Progressive disclosure for sample files */}
        <Disclosure title="Sample media" defaultOpen={entries.length === 0}>
          <div className="flex flex-col gap-1.5">
            {(
              [
                { id: 'alpine-image', label: 'Alpine Photo', meta: 'Watermark demo' },
                { id: 'studio-product', label: 'Studio Object', meta: 'Background demo' },
                { id: 'alpine-video', label: 'Motion Video', meta: 'WebM · 5s' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={loadingSampleId !== null}
                onClick={() => onLoadSample(s.id)}
                className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#091731] hover:bg-[#11264b] border border-blue-300/10 text-left transition-colors disabled:opacity-50"
              >
                <span className="text-[11px] font-medium text-[#dce8ff]">
                  {loadingSampleId === s.id ? 'Preparing…' : s.label}
                </span>
                <span className="text-[10px] text-[#7f98bf]">{s.meta}</span>
              </button>
            ))}
          </div>
        </Disclosure>
      </div>
    </aside>
  );
}
