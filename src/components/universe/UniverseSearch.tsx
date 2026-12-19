import { Bookmark, Globe, Hash, Layers, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { searchUniverseNodes } from '../../services/universe/universe-interaction.service';
import type { UniverseNode, UniverseNodeType } from '../../services/universe/universe.types';

interface UniverseSearchProps {
  nodes: UniverseNode[];
  onSelectHit: (node: UniverseNode) => void;
}

function getTypeIcon(type: UniverseNodeType) {
  switch (type) {
    case 'category':
      return Layers;
    case 'topic':
    case 'subtopic':
      return Hash;
    case 'domain':
      return Globe;
    case 'memory':
      return Bookmark;
    default:
      return Sparkles;
  }
}

export function UniverseSearch({ nodes, onSelectHit }: UniverseSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const hits = useMemo(() => searchUniverseNodes(nodes, query, 12), [nodes, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const choose = (node: UniverseNode) => {
    onSelectHit(node);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full sm:w-80">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open || hits.length === 0) {
              if (e.key === 'Escape') setOpen(false);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % hits.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((prev) => (prev - 1 + hits.length) % hits.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const chosen = hits[activeIndex];
              if (chosen) choose(chosen.node);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder="Find topic, domain, page, memory..."
          aria-label="Search knowledge graph nodes"
          className="w-full h-9 pl-8 pr-8 rounded-lg border border-white/[0.08] bg-[#0E1017] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500/60"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setOpen(false);
            }}
            aria-label="Clear graph search"
            className="absolute right-2.5 text-zinc-500 hover:text-zinc-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && query.trim().length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 rounded-lg border border-white/[0.1] bg-[#0E1017] shadow-2xl overflow-hidden z-40 max-h-80 overflow-y-auto"
        >
          {hits.length === 0 ? (
            <div className="px-3.5 py-4 text-xs text-zinc-500 text-center">
              No matching nodes in the current filtered graph.
            </div>
          ) : (
            hits.map((hit, idx) => {
              const Icon = getTypeIcon(hit.node.type);
              const isActive = idx === activeIndex;
              return (
                <button
                  key={hit.node.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => choose(hit.node)}
                  className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2.5 border-b border-white/[0.04] last:border-b-0 transition-colors ${
                    isActive ? 'bg-indigo-500/15 text-white' : 'hover:bg-white/[0.04] text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: hit.node.categoryColor }}
                    />
                    <Icon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{hit.node.label}</div>
                      <div className="text-[11px] text-zinc-500 truncate">
                        {hit.node.type} · {hit.node.categoryName} · {hit.matchReason}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0">
                    {hit.node.visitCount}v
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
