import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CategoryBreakdownItem, TimelinePoint } from '../../types/lifetabs';

interface ActivityChartsProps {
  timelineSeries: TimelinePoint[];
  timelineGranularity: 'hourly' | 'daily';
  periodLabel: string;
  categoryBreakdown: CategoryBreakdownItem[];
  selectedCategoryId: string | null;
  onSelectCategory: (categoryId: string | null) => void;
}

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  payload?: { name?: string; percentage?: number; visits?: number };
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadEntry[];
}

function TimelineTooltip({ active, label, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-white/[0.1] bg-[#12141E] px-3 py-2 shadow-xl">
      <p className="text-[11px] font-mono text-zinc-400 mb-1">{label}</p>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-zinc-300">Recorded visits</span>
        <span className="font-mono tabular-nums text-zinc-100">
          {payload[0]?.value ?? 0}
        </span>
      </div>
    </div>
  );
}

function DonutTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="rounded-lg border border-white/[0.1] bg-[#12141E] px-3 py-2 shadow-xl">
      <p className="text-xs font-medium text-zinc-100">{item.name}</p>
      <p className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
        {item.visits ?? 0} visits · {item.percentage ?? 0}%
      </p>
    </div>
  );
}

export function ActivityCharts({
  timelineSeries,
  timelineGranularity,
  periodLabel,
  categoryBreakdown,
  selectedCategoryId,
  onSelectCategory,
}: ActivityChartsProps) {
  const totalTimelineVisits = timelineSeries.reduce((sum, pt) => sum + pt.visits, 0);
  const peakSlot = timelineSeries.reduce<TimelinePoint | null>(
    (best, pt) => (!best || pt.visits > best.visits ? pt : best),
    null
  );

  const selectedCategory = categoryBreakdown.find((c) => c.categoryId === selectedCategoryId);
  const totalCategoryVisits = categoryBreakdown.reduce((sum, c) => sum + c.visits, 0);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Browsing Activity Timeline */}
      <div className="lg:col-span-7 rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 flex flex-col justify-between">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              {timelineGranularity === 'hourly'
                ? 'Hourly Browsing Timeline'
                : 'Daily Browsing Timeline'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {timelineGranularity === 'hourly'
                ? `Recorded visits across local hours · ${periodLabel}`
                : `Recorded visits per day · ${periodLabel}`}
            </p>
          </div>
          {peakSlot && peakSlot.visits > 0 && (
            <span className="text-xs font-mono text-zinc-400">
              Peak {peakSlot.label} · {peakSlot.visits} visits
            </span>
          )}
        </div>

        {totalTimelineVisits === 0 ? (
          <div className="h-60 flex items-center justify-center text-xs text-zinc-500">
            No visit timestamps recorded in this range.
          </div>
        ) : (
          <div
            className="h-60 w-full"
            role="img"
            aria-label={`Browsing timeline showing ${totalTimelineVisits} recorded visits across ${periodLabel}${
              peakSlot && peakSlot.visits > 0
                ? `, peaking at ${peakSlot.label} with ${peakSlot.visits} visits`
                : ''
            }.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={timelineSeries}
                margin={{ top: 6, right: 10, left: -24, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="visitAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="rgba(255,255,255,0.05)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  stroke="#52525B"
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  interval={timelineGranularity === 'hourly' ? 3 : 'preserveStartEnd'}
                />
                <YAxis
                  stroke="#52525B"
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip content={<TimelineTooltip />} />
                <Area
                  type="monotone"
                  dataKey="visits"
                  name="Visits"
                  stroke="#6366F1"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#visitAreaFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Category Distribution Donut + Click-to-Filter */}
      <div className="lg:col-span-5 rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 flex flex-col">
        <div className="flex items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Category Breakdown</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Select a category to filter activity
            </p>
          </div>
          {selectedCategoryId && (
            <button
              type="button"
              onClick={() => onSelectCategory(null)}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
            >
              Clear filter
            </button>
          )}
        </div>

        {categoryBreakdown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 py-12">
            No categorized visits in this range.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center flex-1">
            <div
              className="sm:col-span-5 h-44 relative"
              role="img"
              aria-label={`Category breakdown across ${categoryBreakdown.length} categories totaling ${totalCategoryVisits} visits.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryBreakdown}
                    dataKey="visits"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={46}
                    outerRadius={68}
                    paddingAngle={2}
                    stroke="none"
                    onClick={(entry) => {
                      const catId = (entry as { categoryId?: string })?.categoryId;
                      if (catId) {
                        onSelectCategory(selectedCategoryId === catId ? null : catId);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    {categoryBreakdown.map((cat) => {
                      const dimmed =
                        selectedCategoryId !== null && selectedCategoryId !== cat.categoryId;
                      return (
                        <Cell
                          key={cat.categoryId}
                          fill={cat.color}
                          fillOpacity={dimmed ? 0.25 : 0.95}
                        />
                      );
                    })}
                  </Pie>
                  <Tooltip content={<DonutTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-semibold font-mono tabular-nums text-zinc-100">
                  {selectedCategory ? selectedCategory.visits : totalCategoryVisits}
                </span>
                <span className="text-[10px] text-zinc-500 max-w-[76px] truncate">
                  {selectedCategory ? selectedCategory.name : 'visits'}
                </span>
              </div>
            </div>

            <div className="sm:col-span-7 space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {categoryBreakdown.map((cat) => {
                const isSelected = selectedCategoryId === cat.categoryId;
                return (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onClick={() => onSelectCategory(isSelected ? null : cat.categoryId)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors flex items-center justify-between gap-2 text-xs ${
                      isSelected
                        ? 'border-indigo-500/40 bg-indigo-500/10 text-zinc-100'
                        : 'border-transparent hover:bg-white/[0.04] text-zinc-300'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{cat.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-400 shrink-0">
                      {cat.visits} · {cat.percentage}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
