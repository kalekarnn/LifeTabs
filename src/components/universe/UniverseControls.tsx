import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type {
  Category,
  DateRangePreset,
  UniverseActivityFilter,
  UniverseGraphFilter,
  UniverseNodeType,
} from '../../services/universe/universe.types';

interface UniverseControlsProps {
  filter: UniverseGraphFilter;
  categories: Category[];
  onChangeFilter: (partial: Partial<UniverseGraphFilter>) => void;
  onResetFilters: () => void;
}

const DATE_PRESETS: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom' },
];

const NODE_TYPE_OPTIONS: Array<{ value: UniverseNodeType; label: string }> = [
  { value: 'category', label: 'Categories' },
  { value: 'topic', label: 'Topics' },
  { value: 'subtopic', label: 'Subtopics' },
  { value: 'domain', label: 'Domains' },
  { value: 'page', label: 'Pages' },
  { value: 'memory', label: 'Memories' },
];

const ACTIVITY_OPTIONS: Array<{ value: UniverseActivityFilter; label: string }> = [
  { value: 'all', label: 'All activity' },
  { value: 'most_visited', label: 'Most visited' },
  { value: 'recently_visited', label: 'Recent (7d)' },
  { value: 'frequently_revisited', label: 'Frequently revisited' },
  { value: 'saved_and_pinned', label: 'Saved & pinned' },
];

export function UniverseControls({
  filter,
  categories,
  onChangeFilter,
  onResetFilters,
}: UniverseControlsProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const toggleNodeType = (t: UniverseNodeType) => {
    const exists = filter.includedNodeTypes.includes(t);
    const next = exists
      ? filter.includedNodeTypes.filter((x) => x !== t)
      : [...filter.includedNodeTypes, t];
    onChangeFilter({ includedNodeTypes: next });
  };

  const toggleCategory = (catId: string) => {
    const exists = filter.categoryIds.includes(catId);
    const next = exists
      ? filter.categoryIds.filter((c) => c !== catId)
      : [...filter.categoryIds, catId];
    onChangeFilter({ categoryIds: next });
  };

  const activeThresholdsCount =
    (filter.thresholds.minVisits > 1 ? 1 : 0) +
    (filter.thresholds.minTopicFrequency > 1 ? 1 : 0) +
    (filter.thresholds.minRelationshipStrength > 0 ? 1 : 0) +
    (filter.thresholds.maxNodes !== 180 ? 1 : 0) +
    filter.categoryIds.length;

  return (
    <section
      aria-label="Graph filters and thresholds"
      className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-4 py-3 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Date window + Activity focus */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-white/[0.07] bg-[#090A0F] p-0.5">
            {DATE_PRESETS.map((preset) => {
              const active = filter.dateRange.preset === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() =>
                    onChangeFilter({
                      dateRange: {
                        ...filter.dateRange,
                        preset: preset.value,
                      },
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.1] text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {filter.dateRange.preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Custom start date"
                value={filter.dateRange.customStart ?? ''}
                onChange={(e) =>
                  onChangeFilter({
                    dateRange: { ...filter.dateRange, preset: 'custom', customStart: e.target.value },
                  })
                }
                className="h-7 px-2 rounded border border-white/[0.08] bg-[#090A0F] text-[11px] font-mono text-zinc-200"
              />
              <span className="text-zinc-600 text-xs">–</span>
              <input
                type="date"
                aria-label="Custom end date"
                value={filter.dateRange.customEnd ?? ''}
                onChange={(e) =>
                  onChangeFilter({
                    dateRange: { ...filter.dateRange, preset: 'custom', customEnd: e.target.value },
                  })
                }
                className="h-7 px-2 rounded border border-white/[0.08] bg-[#090A0F] text-[11px] font-mono text-zinc-200"
              />
            </div>
          )}

          <select
            aria-label="Activity filter"
            value={filter.activityFilter}
            onChange={(e) =>
              onChangeFilter({
                activityFilter: e.target.value as UniverseActivityFilter,
              })
            }
            className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-[#090A0F] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500/60"
          >
            {ACTIVITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Node type toggles & Advanced button */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.07] bg-[#090A0F] p-0.5">
            {NODE_TYPE_OPTIONS.map((opt) => {
              const active = filter.includedNodeTypes.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleNodeType(opt.value)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-indigo-500/20 text-indigo-200'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showAdvanced || activeThresholdsCount > 0
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                : 'border-white/[0.08] bg-[#090A0F] text-zinc-300 hover:bg-white/[0.04]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              Thresholds{activeThresholdsCount > 0 ? ` (${activeThresholdsCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={onResetFilters}
            title="Reset graph filters"
            className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-[#090A0F] hover:bg-white/[0.05] text-xs text-zinc-400 hover:text-zinc-100 inline-flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {showAdvanced && (
        <div className="pt-3 border-t border-white/[0.06] space-y-3">
          {/* Categories multi-filter */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Categories filter</span>
              {filter.categoryIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({ categoryIds: [] })}
                  className="text-indigo-400 hover:text-indigo-300"
                >
                  Show all categories
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => {
                const selected = filter.categoryIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleCategory(cat.id)}
                    className={`px-2 py-1 rounded-md border text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                      selected
                        ? 'border-indigo-400/50 bg-indigo-500/15 text-zinc-100'
                        : 'border-white/[0.07] bg-[#090A0F] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Threshold Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Min visits</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {filter.thresholds.minVisits}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                step={1}
                value={filter.thresholds.minVisits}
                onChange={(e) =>
                  onChangeFilter({
                    thresholds: {
                      ...filter.thresholds,
                      minVisits: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-indigo-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Min topic frequency</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {filter.thresholds.minTopicFrequency}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={filter.thresholds.minTopicFrequency}
                onChange={(e) =>
                  onChangeFilter({
                    thresholds: {
                      ...filter.thresholds,
                      minTopicFrequency: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-indigo-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Min edge strength</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {Math.round(filter.thresholds.minRelationshipStrength * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={filter.thresholds.minRelationshipStrength}
                onChange={(e) =>
                  onChangeFilter({
                    thresholds: {
                      ...filter.thresholds,
                      minRelationshipStrength: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-indigo-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Max rendered nodes</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {filter.thresholds.maxNodes}
                </span>
              </div>
              <input
                type="range"
                min={40}
                max={500}
                step={20}
                value={filter.thresholds.maxNodes}
                onChange={(e) =>
                  onChangeFilter({
                    thresholds: {
                      ...filter.thresholds,
                      maxNodes: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-indigo-500"
              />
            </label>
          </div>
        </div>
      )}
    </section>
  );
}
