import { X, ShieldCheck, Keyboard, Cpu } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Space', desc: 'Play / pause video preview' },
  { key: 'Delete / Backspace', desc: 'Delete selected watermark region' },
  { key: 'Ctrl / Cmd + Z', desc: 'Undo last edit' },
  { key: 'Ctrl / Cmd + Shift + Z', desc: 'Redo edit' },
  { key: 'B', desc: 'Toggle Before / After split compare' },
  { key: '[  /  ]', desc: 'Set region start / end to playhead' },
];

export function HelpModal({ open, onClose }: HelpModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="autodeck-help-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl studio-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-blue-300/12">
          <h2 id="autodeck-help-title" className="text-[16px] font-semibold text-white">
            AUTODECK Guide & Privacy
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/12 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          <div className="flex gap-3">
            <Cpu className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-[13px] font-semibold text-white">100% On-Device Processing</h3>
              <p className="text-[12px] text-[#9bb1d4] mt-1 leading-relaxed">
                Every frame, cutout, blur, inpaint reconstruction, and export runs directly inside your browser using HTML5 Canvas and MediaRecorder. Your files never leave your computer.
              </p>
            </div>
          </div>

          <div className="flex gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-[13px] font-semibold text-white">Intended Use & Ownership</h3>
              <p className="text-[12px] text-[#9bb1d4] mt-1 leading-relaxed">
                AUTODECK is built for media you own or have explicit permission to edit—such as removing old brand watermarks, camera timestamps, screen-recording badges, or studio backdrops from your own footage.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-blue-300/12">
            <div className="flex items-center gap-2 mb-3">
              <Keyboard className="w-4 h-4 text-blue-400" />
              <h3 className="text-[13px] font-semibold text-white">Keyboard Shortcuts</h3>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {SHORTCUTS.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-between py-1.5 border-b border-blue-300/8 last:border-b-0 text-[12px]"
                >
                  <span className="text-[#a5badb]">{s.desc}</span>
                  <kbd className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#0a1833] border border-blue-300/20 text-[#dbe8ff]">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-blue-300/12 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-lg text-[12px] font-semibold bg-[#2563eb] hover:bg-[#3b82f6] text-white transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
