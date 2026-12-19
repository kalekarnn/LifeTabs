import { Info } from 'lucide-react';
import { useState } from 'react';

export function UniverseLegend() {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#0B0C12]/90 backdrop-blur-md text-[11px] text-zinc-400 shadow-lg max-w-sm">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-1.5 flex items-center justify-between gap-3 text-zinc-300 hover:text-white transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Info className="w-3.5 h-3.5 text-indigo-400" />
          <span>Graph Legend</span>
        </span>
        <span className="text-[10px] text-zinc-500">{expanded ? 'Hide' : 'Show'}</span>
      </button>

      {expanded && (
        <div className="px-3 pb-2.5 pt-1.5 border-t border-white/[0.06] space-y-2">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-indigo-400 bg-indigo-500/20 inline-block shrink-0" />
              <span>Category hub</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full border border-sky-400 bg-sky-500/25 inline-block shrink-0" />
              <span>Topic</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full border border-dashed border-emerald-400 bg-emerald-500/15 inline-block shrink-0" />
              <span>Subtopic</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-[3px] border border-violet-400 bg-violet-500/20 inline-block shrink-0" />
              <span>Domain</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-zinc-400 inline-block shrink-0 ml-0.5 mr-0.5" />
              <span>Visited page</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rotate-45 border border-amber-400 bg-amber-500/35 inline-block shrink-0 ml-0.5" />
              <span>Saved / Pinned memory</span>
            </div>
          </div>

          <div className="pt-1 border-t border-white/[0.05] text-[10px] text-zinc-500 leading-relaxed">
            Node size scales with visit relevance. Edge opacity reflects shared pages or taxonomy strength. Drag nodes to rearrange, scroll to zoom, click to inspect.
          </div>
        </div>
      )}
    </div>
  );
}
