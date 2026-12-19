import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { INITIAL_CATEGORIES } from '../../db/schema';
import {
  formatMonthLabel,
  formatShortDateLabel,
  getLocalMonthKey,
  parseLocalDateKey,
} from '../../services/journey/streak.service';
import type { ExplorationDay } from '../../types/lifetabs';
import { toLocalDateKey } from '../../utils/url';
import { Card, CardContent } from '../ui/Card';

interface ExplorationCalendarProps {
  days: ExplorationDay[];
  earliestCapturedDateKey: string | null;
  selectedDayKey: string | null;
  onSelectDay: (dateKey: string | null) => void;
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const INTENSITY_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#131620] border-white/[0.06] text-zinc-500 hover:border-white/[0.14]',
  1: 'bg-indigo-950/60 border-indigo-500/25 text-indigo-200 hover:border-indigo-400/50',
  2: 'bg-indigo-800/45 border-indigo-400/35 text-indigo-100 hover:border-indigo-300/60',
  3: 'bg-indigo-600/55 border-indigo-400/50 text-white hover:border-indigo-300/80',
  4: 'bg-emerald-500/45 border-emerald-400/60 text-emerald-50 hover:border-emerald-300/90',
};

const INTENSITY_LABELS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'No qualifying exploration',
  1: 'Light exploration',
  2: 'Steady exploration',
  3: 'Rich discovery',
  4: 'Deep knowledge day',
};

export function ExplorationCalendar({
  days,
  earliestCapturedDateKey,
  selectedDayKey,
  onSelectDay,
}: ExplorationCalendarProps) {
  const todayKey = toLocalDateKey(Date.now());
  const currentMonthKey = getLocalMonthKey(todayKey);
  const [activeMonthKey, setActiveMonthKey] = useState(currentMonthKey);

  const dayMap = useMemo(() => new Map(days.map((d) => [d.dateKey, d])), [days]);
  const categoryNameMap = useMemo(
    () => new Map(INITIAL_CATEGORIES.map((c) => [c.id, c.name])),
    []
  );

  const monthCells = useMemo(() => {
    const [y, m] = activeMonthKey.split('-').map((n) => Number.parseInt(n, 10));
    const firstOfMonth = new Date(y, (m || 1) - 1, 1, 12, 0, 0, 0);
    const daysInMonth = new Date(y, m || 1, 0, 12, 0, 0, 0).getDate();
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Mon=0 .. Sun=6

    const cells: Array<{
      dateKey: string | null;
      dayNum: number | null;
      record?: ExplorationDay;
      isFuture: boolean;
      isBeforeCollection: boolean;
    }> = [];

    for (let i = 0; i < startWeekday; i += 1) {
      cells.push({
        dateKey: null,
        dayNum: null,
        isFuture: false,
        isBeforeCollection: false,
      });
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
      const dateKey = `${activeMonthKey}-${String(dayNum).padStart(2, '0')}`;
      const isFuture = dateKey > todayKey;
      const isBeforeCollection =
        !isFuture &&
        earliestCapturedDateKey !== null &&
        dateKey < earliestCapturedDateKey &&
        !dayMap.has(dateKey);

      cells.push({
        dateKey,
        dayNum,
        record: dayMap.get(dateKey),
        isFuture,
        isBeforeCollection,
      });
    }

    return cells;
  }, [activeMonthKey, dayMap, earliestCapturedDateKey, todayKey]);

  const shiftMonth = (delta: number) => {
    const dt = parseLocalDateKey(`${activeMonthKey}-15`);
    dt.setMonth(dt.getMonth() + delta);
    const next = toLocalDateKey(dt.getTime()).slice(0, 7);
    if (next <= currentMonthKey) {
      setActiveMonthKey(next);
    }
  };

  const activeDayKey = selectedDayKey ?? todayKey;
  const activeDayRecord = dayMap.get(activeDayKey);

  const monthQualifyingCount = monthCells.filter((c) => c.record?.qualifyingActivity).length;

  return (
    <Card>
      <CardContent className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Exploration Calendar</h2>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Intensity reflects topic breadth, new discoveries, and saved memories — not raw tab counts.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400 font-mono tabular-nums mr-1">
              {monthQualifyingCount} active {monthQualifyingCount === 1 ? 'day' : 'days'}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="p-1.5 rounded-lg border border-white/[0.08] bg-[#141722] text-zinc-300 hover:text-white hover:border-white/[0.18] transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-medium text-zinc-200 min-w-[120px] text-center">
              {formatMonthLabel(activeMonthKey)}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              disabled={activeMonthKey >= currentMonthKey}
              aria-label="Next month"
              className="p-1.5 rounded-lg border border-white/[0.08] bg-[#141722] text-zinc-300 hover:text-white hover:border-white/[0.18] transition-colors disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Calendar Grid */}
          <div className="lg:col-span-7 space-y-2">
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAY_LABELS.map((wd) => (
                <div
                  key={wd}
                  className="text-[10px] font-medium text-zinc-500 text-center py-1"
                >
                  {wd}
                </div>
              ))}
              {monthCells.map((cell, idx) => {
                if (!cell.dateKey || cell.dayNum === null) {
                  return <div key={`blank-${idx}`} className="h-9" aria-hidden="true" />;
                }

                const score = cell.record?.explorationScore ?? 0;
                const isSelected = activeDayKey === cell.dateKey;
                const isToday = cell.dateKey === todayKey;

                const styleClass =
                  cell.isFuture || cell.isBeforeCollection
                    ? 'bg-transparent border-dashed border-white/[0.05] text-zinc-600'
                    : INTENSITY_STYLES[score];

                const statusText = cell.isFuture
                  ? 'Upcoming day'
                  : cell.isBeforeCollection
                  ? 'No history collected yet'
                  : INTENSITY_LABELS[score];

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    disabled={cell.isFuture}
                    onClick={() => onSelectDay(cell.dateKey)}
                    aria-label={`${formatShortDateLabel(cell.dateKey)}: ${statusText}`}
                    title={`${cell.dateKey} · ${statusText}`}
                    className={`h-9 rounded-md border text-[11px] font-mono tabular-nums transition-colors flex items-center justify-center relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-35 disabled:pointer-events-none ${styleClass} ${
                      isSelected ? 'ring-2 ring-indigo-400 ring-offset-1 ring-offset-[#0E1017]' : ''
                    }`}
                  >
                    <span>{cell.dayNum}</span>
                    {isToday && (
                      <span
                        className="absolute bottom-1 w-1 h-1 rounded-full bg-indigo-300"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Intensity Legend */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-[11px] text-zinc-500">
              <div className="flex items-center gap-2">
                <span>Less</span>
                {([0, 1, 2, 3, 4] as const).map((lvl) => (
                  <span
                    key={lvl}
                    title={INTENSITY_LABELS[lvl]}
                    className={`w-3.5 h-3.5 rounded border inline-block ${INTENSITY_STYLES[lvl]}`}
                  />
                ))}
                <span>Deep</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded border border-dashed border-white/[0.12] inline-block" />
                <span>Not collected / future</span>
              </div>
            </div>
          </div>

          {/* Selected Day Breakdown */}
          <div className="lg:col-span-5 rounded-xl border border-white/[0.07] bg-[#11131B] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-zinc-100">
                  {formatShortDateLabel(activeDayKey)}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">{activeDayKey}</p>
              </div>
              <span
                className={`text-[11px] font-medium ${
                  activeDayRecord?.qualifyingActivity ? 'text-emerald-400' : 'text-zinc-500'
                }`}
              >
                {activeDayRecord
                  ? INTENSITY_LABELS[activeDayRecord.explorationScore]
                  : earliestCapturedDateKey && activeDayKey < earliestCapturedDateKey
                  ? 'Before history collection'
                  : 'No qualifying exploration'}
              </span>
            </div>

            {activeDayRecord ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
                    <p className="text-[10px] text-zinc-500">Unique Topics</p>
                    <p className="text-sm font-semibold text-zinc-100 font-mono tabular-nums mt-0.5">
                      {activeDayRecord.uniqueTopicsCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
                    <p className="text-[10px] text-zinc-500">New Topics</p>
                    <p className="text-sm font-semibold text-emerald-300 font-mono tabular-nums mt-0.5">
                      {activeDayRecord.newTopicsCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
                    <p className="text-[10px] text-zinc-500">Categories</p>
                    <p className="text-sm font-semibold text-zinc-100 font-mono tabular-nums mt-0.5">
                      {activeDayRecord.categoriesExploredCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
                    <p className="text-[10px] text-zinc-500">Saved Memories</p>
                    <p className="text-sm font-semibold text-indigo-300 font-mono tabular-nums mt-0.5">
                      {activeDayRecord.savedMemoriesCount}
                    </p>
                  </div>
                </div>

                {activeDayRecord.categoryIds.length > 0 && (
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    <span className="text-zinc-500">Categories: </span>
                    {activeDayRecord.categoryIds
                      .map((cid) => categoryNameMap.get(cid) ?? cid)
                      .join(' · ')}
                  </p>
                )}

                {activeDayRecord.importedOnly && (
                  <p className="text-[11px] text-amber-300/90">
                    Derived from included historical imports for this date.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 leading-relaxed py-2">
                {earliestCapturedDateKey && activeDayKey < earliestCapturedDateKey
                  ? 'LifeTabs had not started collecting local history on this date.'
                  : 'No topic depth or saved memories met the streak threshold on this day.'}
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
