import { ChevronRight } from 'lucide-react';
import { INITIAL_CATEGORIES } from '../../db/schema';
import { sortTopWebsites } from '../../services/analytics/domain-analytics.service';
import type { DomainSortKey, TopWebsiteItem } from '../../types/lifetabs';
import { formatRelativeTime } from '../shared/Formatters';

interface TopWebsitesPanelProps {
  domains: TopWebsiteItem[];
  sortBy: DomainSortKey;
  onChangeSort: (sort: DomainSortKey) => void;
  selectedCategoryId: string | null;
  searchQuery: string;
  onOpenDomain: (domain: string) => void;
}

const CATEGORY_MAP = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c]));

export function TopWebsitesPanel({
  domains,
  sortBy,
  onChangeSort,
  selectedCategoryId,
  searchQuery,
  onOpenDomain,
}: TopWebsitesPanelProps) {
  const query = searchQuery.trim().toLowerCase();

  const filtered = domains.filter((d) => {
    if (selectedCategoryId && d.categoryId !== selectedCategoryId) return false;
    if (
      query &&
      !d.domain.toLowerCase().includes(query) &&
      !d.displayName.toLowerCase().includes(query)
    ) {
      return false;
    }
    return true;
  });

  const sorted = sortTopWebsites(filtered, sortBy);

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] overflow-hidden flex flex-col">
      <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">Top Websites</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {sorted.length} {sorted.length === 1 ? 'domain' : 'domains'} · Select a row to inspect
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="sr-only">Sort websites by</span>
          <select
            value={sortBy}
            onChange={(e) => onChangeSort(e.target.value as DomainSortKey)}
            aria-label="Sort websites by"
            className="h-8 px-2.5 rounded-lg bg-[#11131B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="most_visited">Most Visited</option>
            <option value="recently_visited">Recently Visited</option>
            <option value="newly_discovered">Newly Discovered</option>
          </select>
        </label>
      </div>

      <div className="divide-y divide-white/[0.05]">
        {sorted.length === 0 ? (
          <p className="px-5 py-10 text-xs text-zinc-500 text-center">
            No domains match the current filters.
          </p>
        ) : (
          sorted.slice(0, 10).map((dom) => {
            const cat = CATEGORY_MAP.get(dom.categoryId);
            const monogram = dom.displayName.slice(0, 2).toUpperCase();
            return (
              <button
                key={dom.domain}
                type="button"
                onClick={() => onOpenDomain(dom.domain)}
                className="w-full text-left px-5 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors group"
              >
                <div className="min-w-0 flex items-center gap-3">
                  <div
                    className="w-8 h-8 rounded-lg bg-[#141722] border border-white/[0.08] flex items-center justify-center text-[11px] font-mono font-semibold shrink-0"
                    style={{ color: cat?.color ?? '#94A3B8' }}
                    aria-hidden="true"
                  >
                    {monogram}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-medium text-zinc-100 group-hover:text-indigo-300 transition-colors truncate">
                        {dom.displayName}
                      </span>
                      {dom.isNewInPeriod && (
                        <span className="text-[10px] font-mono text-emerald-400 shrink-0">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                      {dom.domain} · {cat?.name ?? 'Other'} · {formatRelativeTime(dom.lastVisitedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-xs font-mono tabular-nums text-zinc-200">
                      {dom.visitCount} {dom.visitCount === 1 ? 'visit' : 'visits'}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {dom.percentage}%
                    </p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-colors" />
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
