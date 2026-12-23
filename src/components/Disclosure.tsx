import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface DisclosureProps {
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}

export function Disclosure({
  title,
  summary,
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
  children,
}: DisclosureProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? internalOpen;

  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) setInternalOpen(next);
    onToggle?.(next);
  };

  return (
    <div className="border-t border-blue-300/10 pt-2.5">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="w-full flex items-center justify-between gap-2 py-1 text-left group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400 rounded"
      >
        <span className="text-[11px] font-medium text-[#9eb4d6] group-hover:text-white transition-colors">
          {title}
        </span>
        <span className="flex items-center gap-1.5 min-w-0">
          {!isOpen && summary && (
            <span className="text-[10px] font-mono tabular-nums text-[#6d87b0] truncate max-w-[110px]">
              {summary}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-[#6d87b0] group-hover:text-[#c5d6f5] transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      <div className="disclosure-body" data-open={isOpen}>
        <div className="disclosure-inner">
          <div className="pt-2.5 pb-1 space-y-3">{children}</div>
        </div>
      </div>
    </div>
  );
}
