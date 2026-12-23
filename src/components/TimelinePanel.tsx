import { useRef, useState } from 'react';
import {
  Undo2,
  Redo2,
  Scissors,
  Trash2,
  Download,
  SlidersHorizontal,
  Film,
  Eraser,
  Music,
} from 'lucide-react';
import type { EditRegion, MediaAsset } from '../types/editor';
import { formatTimecode } from '../types/editor';

interface TimelinePanelProps {
  asset: MediaAsset | null;
  regions: EditRegion[];
  selectedRegionId: string | null;
  onSelectRegion: (id: string) => void;
  onUpdateRegion: (id: string, patch: Partial<EditRegion>, commit?: boolean) => void;
  onDeleteSelected: () => void;
  onSplitAtPlayhead: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onSeek: (time: number) => void;
  filmstrip: string[];
  livePreview: boolean;
  onToggleLivePreview: () => void;
  includeAudio: boolean;
  onToggleIncludeAudio: () => void;
  featherEnabled: boolean;
  onToggleFeatherEnabled: () => void;
  onExport: () => void;
  isExporting: boolean;
  exportProgress: number;
}

type ClipDrag =
  | { type: 'none' }
  | { type: 'move'; id: string; startX: number; origStart: number; origEnd: number }
  | { type: 'left'; id: string; startX: number; origStart: number; origEnd: number }
  | { type: 'right'; id: string; startX: number; origStart: number; origEnd: number };

const WAVEFORM_BARS = [
  24, 38, 52, 34, 60, 74, 48, 36, 54, 82, 68, 42, 30, 56, 70, 44,
  38, 62, 78, 52, 32, 48, 64, 86, 58, 40, 28, 50, 72, 62, 46, 36,
  54, 76, 66, 44, 28, 48, 62, 50, 36, 58, 80, 64, 42, 30, 46, 60,
];

export function TimelinePanel({
  asset,
  regions,
  selectedRegionId,
  onSelectRegion,
  onUpdateRegion,
  onDeleteSelected,
  onSplitAtPlayhead,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  currentTime,
  duration,
  isPlaying,
  onSeek,
  filmstrip,
  livePreview,
  onToggleLivePreview,
  includeAudio,
  onToggleIncludeAudio,
  featherEnabled,
  onToggleFeatherEnabled,
  onExport,
  isExporting,
  exportProgress,
}: TimelinePanelProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [clipDrag, setClipDrag] = useState<ClipDrag>({ type: 'none' });

  const isVideo = asset?.kind === 'video';
  const totalDur = isVideo ? Math.max(0.5, duration || asset.duration) : 10;
  const playheadPct = Math.max(0, Math.min(100, (currentTime / totalDur) * 100));

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el || !isVideo) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(frac * totalDur);
  };

  const handleClipPointerDown = (
    e: React.PointerEvent,
    region: EditRegion,
    mode: 'move' | 'left' | 'right'
  ) => {
    e.stopPropagation();
    onSelectRegion(region.id);
    if (!isVideo) return;
    onUpdateRegion(region.id, {}, true);
    setClipDrag({
      type: mode,
      id: region.id,
      startX: e.clientX,
      origStart: region.startTime,
      origEnd: region.endTime,
    });
    trackRef.current?.setPointerCapture(e.pointerId);
  };

  const handleTrackPointerMove = (e: React.PointerEvent) => {
    if (clipDrag.type === 'none' || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const dt = ((e.clientX - clipDrag.startX) / Math.max(1, rect.width)) * totalDur;
    const minSpan = 0.2;

    if (clipDrag.type === 'move') {
      const span = clipDrag.origEnd - clipDrag.origStart;
      const nextStart = Math.max(0, Math.min(totalDur - span, clipDrag.origStart + dt));
      onUpdateRegion(clipDrag.id, { startTime: nextStart, endTime: nextStart + span }, false);
    } else if (clipDrag.type === 'left') {
      const nextStart = Math.max(0, Math.min(clipDrag.origEnd - minSpan, clipDrag.origStart + dt));
      onUpdateRegion(clipDrag.id, { startTime: nextStart }, false);
    } else if (clipDrag.type === 'right') {
      const nextEnd = Math.min(totalDur, Math.max(clipDrag.origStart + minSpan, clipDrag.origEnd + dt));
      onUpdateRegion(clipDrag.id, { endTime: nextEnd }, false);
    }
  };

  const exportLabel = isExporting
    ? `${exportProgress}%`
    : isVideo
    ? 'Export Video'
    : 'Download PNG';

  // Still-image mode: ultra-minimal single bottom bar
  if (!isVideo) {
    return (
      <footer className="h-14 shrink-0 flex items-center justify-between gap-4 px-3 mx-2 mb-2 studio-panel rounded-xl select-none relative">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/10 disabled:opacity-30 transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/10 disabled:opacity-30 transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <span className="h-4 w-px bg-blue-300/12 mx-2" aria-hidden="true" />
          <button
            type="button"
            onClick={onToggleLivePreview}
            className={`h-8 px-2.5 rounded-lg text-[12px] font-medium transition-colors ${
              livePreview ? 'text-[#dbe8ff] bg-blue-500/14' : 'text-[#7f98bf] hover:text-white'
            }`}
          >
            Live preview
          </button>
          <button
            type="button"
            onClick={onToggleFeatherEnabled}
            className={`h-8 px-2.5 rounded-lg text-[12px] font-medium transition-colors ${
              featherEnabled ? 'text-[#dbe8ff] bg-blue-500/14' : 'text-[#7f98bf] hover:text-white'
            }`}
          >
            Feather edges
          </button>
        </div>

        <button
          type="button"
          disabled={!asset || isExporting}
          onClick={onExport}
          className="h-9 px-5 rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] active:bg-[#1d4ed8] disabled:opacity-45 text-white font-semibold text-[12px] flex items-center gap-2 transition-colors relative overflow-hidden"
        >
          {isExporting && (
            <div
              className="absolute inset-y-0 left-0 bg-white/20 motion-glide"
              style={{ width: `${exportProgress}%` }}
            />
          )}
          <Download className="w-3.5 h-3.5 relative z-10" />
          <span className="relative z-10 whitespace-nowrap">{exportLabel}</span>
        </button>
      </footer>
    );
  }

  // Video mode: sleek timeline with collapsible export options
  return (
    <section
      aria-label="Video timeline"
      className="h-[168px] shrink-0 flex gap-2 px-2 pb-2 select-none"
    >
      <div className="flex-1 min-w-0 studio-panel rounded-xl flex flex-col overflow-hidden">
        {/* Compact toolbar */}
        <div className="h-8 shrink-0 flex items-center justify-between px-3 border-b border-blue-300/10 bg-[#09162e]/80">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo"
              className="w-6 h-6 rounded flex items-center justify-center text-[#8ea5cc] hover:text-white disabled:opacity-30 transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo"
              className="w-6 h-6 rounded flex items-center justify-center text-[#8ea5cc] hover:text-white disabled:opacity-30 transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <span className="h-3.5 w-px bg-blue-300/12 mx-1" aria-hidden="true" />
            <button
              type="button"
              disabled={!selectedRegionId}
              onClick={onSplitAtPlayhead}
              title="Split at playhead"
              className="w-6 h-6 rounded flex items-center justify-center text-[#8ea5cc] hover:text-white disabled:opacity-30 transition-colors"
            >
              <Scissors className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!selectedRegionId}
              onClick={onDeleteSelected}
              title="Delete selected region"
              className="w-6 h-6 rounded flex items-center justify-center text-[#8ea5cc] hover:text-rose-300 disabled:opacity-30 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#7f98bf]">
            {formatTimecode(currentTime)} / {formatTimecode(totalDur)}
          </span>
        </div>

        {/* Track lanes */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="w-9 shrink-0 flex flex-col justify-between py-2 bg-[#08152e]/85 border-r border-blue-300/10 text-[#7f98bf]">
            <div className="h-6 flex items-center justify-center">
              <Eraser className="w-3.5 h-3.5 text-purple-300/75" />
            </div>
            <div className="h-5 flex items-center justify-center">
              <Music className="w-3.5 h-3.5 text-sky-300/70" />
            </div>
            <div className="h-11 flex items-center justify-center">
              <Film className="w-3.5 h-3.5 text-blue-300/80" />
            </div>
          </div>

          <div
            ref={trackRef}
            onClick={(e) => seekFromClientX(e.clientX)}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={() => setClipDrag({ type: 'none' })}
            className="flex-1 relative flex flex-col justify-between py-2 px-2 cursor-pointer"
          >
            {/* Purple watermark timing bars */}
            <div className="h-6 relative rounded bg-[#0a1833]/65">
              {regions.map((region) => {
                const leftPct = Math.max(0, (region.startTime / totalDur) * 100);
                const rightPct = Math.min(100, (region.endTime / totalDur) * 100);
                const widthPct = Math.max(4, rightPct - leftPct);
                const selected = region.id === selectedRegionId;
                return (
                  <div
                    key={region.id}
                    onPointerDown={(e) => handleClipPointerDown(e, region, 'move')}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute top-0.5 bottom-0.5 rounded flex items-center px-2 text-[10px] font-medium text-white truncate transition-opacity ${
                      clipDrag.type === 'none' ? 'motion-glide' : ''
                    } ${
                      region.enabled
                        ? selected
                          ? 'bg-[#8b5cf6] ring-1 ring-white/80'
                          : 'bg-[#7c3aed]/75 hover:bg-[#8b5cf6]'
                        : 'bg-slate-600/40 opacity-50'
                    }`}
                  >
                    <div
                      onPointerDown={(e) => handleClipPointerDown(e, region, 'left')}
                      className="w-1.5 h-full absolute left-0 top-0 cursor-ew-resize hover:bg-white/60 rounded-l"
                    />
                    <span className="truncate px-1">{region.label}</span>
                    <div
                      onPointerDown={(e) => handleClipPointerDown(e, region, 'right')}
                      className="w-1.5 h-full absolute right-0 top-0 cursor-ew-resize hover:bg-white/60 rounded-r"
                    />
                  </div>
                );
              })}
            </div>

            {/* Waveform */}
            <div className="h-5 rounded bg-[#0c3152]/65 px-1.5 flex items-center justify-between gap-[2px] overflow-hidden">
              {WAVEFORM_BARS.map((amp, i) => (
                <div
                  key={i}
                  style={{ height: `${includeAudio ? amp : 14}%` }}
                  className={`flex-1 rounded-full transition-all duration-200 ${
                    includeAudio ? 'bg-[#22d3ee]/65' : 'bg-[#38bdf8]/18'
                  }`}
                />
              ))}
            </div>

            {/* Filmstrip */}
            <div className="h-11 rounded overflow-hidden bg-[#08152e] border border-blue-300/14 flex">
              {filmstrip.length > 0 ? (
                filmstrip.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Frame ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="flex-1 min-w-0 h-full object-cover border-r border-black/25 last:border-r-0 pointer-events-none"
                  />
                ))
              ) : (
                <div className="w-full h-full flex items-center px-3 text-[11px] text-[#6d87b0]">
                  Loading frames…
                </div>
              )}
            </div>

            {/* Playhead with smooth glide when seeking */}
            <div
              style={{ left: `${playheadPct}%` }}
              className={`absolute inset-y-0 z-20 pointer-events-none -translate-x-1/2 ${
                isPlaying ? '' : 'motion-glide'
              }`}
            >
              <div className="w-2.5 h-2.5 bg-[#3b82f6] rounded-t-sm [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)] -ml-[4px]" />
              <div className="w-[2px] h-full bg-[#3b82f6] shadow-[0_0_8px_rgba(59,130,246,0.85)]" />
            </div>
          </div>
        </div>
      </div>

      {/* Minimal Export Card with collapsible options */}
      <div className="w-[176px] shrink-0 studio-panel rounded-xl p-3 flex flex-col justify-between gap-2 relative">
        <button
          type="button"
          disabled={!asset || isExporting}
          onClick={onExport}
          className="h-11 w-full rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] active:bg-[#1d4ed8] disabled:opacity-45 text-white font-semibold text-[12px] flex items-center justify-center gap-2 transition-colors relative overflow-hidden"
        >
          {isExporting && (
            <div
              className="absolute inset-y-0 left-0 bg-white/20 motion-glide"
              style={{ width: `${exportProgress}%` }}
            />
          )}
          <Download className="w-3.5 h-3.5 relative z-10" />
          <span className="relative z-10 whitespace-nowrap">{exportLabel}</span>
        </button>

        <div className="flex items-center justify-between text-[12px] text-[#c5d6f5]">
          <span>Live preview</span>
          <button
            type="button"
            role="switch"
            aria-checked={livePreview}
            onClick={onToggleLivePreview}
            className={`w-9 h-5 rounded-full transition-colors duration-200 relative ${
              livePreview ? 'bg-[#2563eb]' : 'bg-[#1a2f52]'
            }`}
          >
            <span
              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                livePreview ? 'translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setOptionsOpen((v) => !v)}
          className="h-7 rounded-md flex items-center justify-between px-2 text-[11px] text-[#8ea5cc] hover:text-white bg-[#091731] transition-colors"
        >
          <span>Options</span>
          <SlidersHorizontal className="w-3 h-3" />
        </button>

        {optionsOpen && (
          <div className="absolute bottom-[calc(100%+8px)] right-0 w-48 studio-panel rounded-xl p-3 shadow-2xl space-y-2.5 z-40">
            <label className="flex items-center justify-between text-[12px] text-[#c5d6f5] cursor-pointer">
              <span>Keep audio</span>
              <input
                type="checkbox"
                checked={includeAudio}
                onChange={onToggleIncludeAudio}
                className="accent-[#2563eb] w-3.5 h-3.5"
              />
            </label>
            <label className="flex items-center justify-between text-[12px] text-[#c5d6f5] cursor-pointer">
              <span>Feather edges</span>
              <input
                type="checkbox"
                checked={featherEnabled}
                onChange={onToggleFeatherEnabled}
                className="accent-[#2563eb] w-3.5 h-3.5"
              />
            </label>
          </div>
        )}
      </div>
    </section>
  );
}
