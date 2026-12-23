import {
  Eraser,
  Layers,
  Paintbrush,
  Crop,
  HelpCircle,
} from 'lucide-react';
import type { ToolMode } from '../types/editor';

interface ToolRailProps {
  activeTool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onOpenHelp: () => void;
}

// Grouped cleanly by workflow: Remove (box), Mask (brush), Background, Crop
// Blur, Cover, Mosaic, and Clone live progressively inside the Remove inspector.
const TOOLS: Array<{ id: ToolMode; match: ToolMode[]; label: string; icon: typeof Eraser }> = [
  { id: 'inpaint', match: ['select', 'inpaint', 'blur', 'cover'], label: 'Remove overlay', icon: Eraser },
  { id: 'mask', match: ['mask'], label: 'Mask brush', icon: Paintbrush },
  { id: 'background', match: ['background'], label: 'Background', icon: Layers },
  { id: 'crop', match: ['crop'], label: 'Crop frame', icon: Crop },
];

export function ToolRail({
  activeTool,
  onSelectTool,
  onOpenHelp,
}: ToolRailProps) {
  return (
    <aside
      aria-label="Editing tools"
      className="w-14 shrink-0 flex flex-col items-center justify-between py-3 bg-[#08152e]/95 border-r border-blue-300/10 select-none"
    >
      <div className="flex flex-col items-center gap-2 w-full px-2">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = tool.match.includes(activeTool);
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              title={tool.label}
              aria-label={tool.label}
              aria-pressed={active}
              className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                active
                  ? 'bg-[#2563eb] text-white shadow-[0_0_14px_rgba(37,99,235,0.4)]'
                  : 'text-[#8ea5cc] hover:text-white hover:bg-blue-400/10'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.1 : 1.75} />
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onOpenHelp}
        title="Guide & shortcuts"
        aria-label="Guide & shortcuts"
        className="w-10 h-10 rounded-lg flex items-center justify-center text-[#7f98bf] hover:text-white hover:bg-blue-400/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <HelpCircle className="w-[18px] h-[18px]" strokeWidth={1.75} />
      </button>
    </aside>
  );
}
