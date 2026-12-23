import { PanelLeftClose, PanelLeftOpen, Upload } from 'lucide-react';
import type { CompareMode, MediaAsset } from '../types/editor';
import { formatTimecode } from '../types/editor';

interface TopBarProps {
  asset: MediaAsset | null;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onUploadClick: () => void;
  compareMode: CompareMode;
  onCompareModeChange: (mode: CompareMode) => void;
}

export function TopBar({
  asset,
  historyOpen,
  onToggleHistory,
  onUploadClick,
  compareMode,
  onCompareModeChange,
}: TopBarProps) {
  return (
    <header className="h-12 shrink-0 flex items-center justify-between gap-6 px-4 bg-[#08152e]/95 border-b border-blue-300/10 select-none">
      {/* Left: History toggle + clean wordmark + quiet metadata */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onToggleHistory}
          title={historyOpen ? 'Hide history' : 'Show history'}
          aria-label={historyOpen ? 'Hide history' : 'Show history'}
          className="h-8 w-8 rounded-lg flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {historyOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
        </button>

        <span className="text-[14px] font-bold tracking-[0.08em] text-white whitespace-nowrap shrink-0">
          AUTODECK
        </span>

        {asset && (
          <div className="hidden lg:flex items-center gap-2 ml-3 text-[12px] text-[#7f98bf] min-w-0">
            <span className="text-[#c9daf8] font-medium truncate max-w-[190px]">{asset.name}</span>
            <span aria-hidden="true" className="text-blue-300/25">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
              {asset.width}×{asset.height}
            </span>
            {asset.kind === 'video' && (
              <>
                <span aria-hidden="true" className="text-blue-300/25">·</span>
                <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                  {formatTimecode(asset.duration)}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Right: Minimal Compare toggle + Upload */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div
          className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0b1a36] border border-blue-300/10"
          role="group"
          aria-label="Preview view"
        >
          {(
            [
              { id: 'cleaned', label: 'Clean' },
              { id: 'split', label: 'Split' },
              { id: 'original', label: 'Original' },
            ] as Array<{ id: CompareMode; label: string }>
          ).map((item) => {
            const active =
              compareMode === item.id ||
              (item.id === 'split' && compareMode === 'side-by-side');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onCompareModeChange(item.id)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-md transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  active
                    ? 'bg-[#2563eb] text-white'
                    : 'text-[#8ea5cc] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onUploadClick}
          className="h-8 px-3.5 rounded-lg flex items-center gap-1.5 text-[12px] font-semibold bg-[#2563eb] hover:bg-[#3b82f6] active:bg-[#1d4ed8] text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Upload</span>
        </button>
      </div>
    </header>
  );
}
