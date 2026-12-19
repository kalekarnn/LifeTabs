import type { DateFilterState, DateRangeBounds, PeriodComparison } from './analytics.types';

const DAY_MS = 24 * 60 * 60 * 1000;

function parseLocalDateStart(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

function parseLocalDateEnd(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

/**
 * Resolves local timezone-aware timestamps for the active range and its equal-length prior period.
 */
export function resolveDateBounds(
  filter: DateFilterState,
  nowMs = Date.now(),
  earliestVisitTime?: number
): DateRangeBounds {
  const now = new Date(nowMs);
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  switch (filter.preset) {
    case 'today':
      return {
        start: startOfToday,
        end: nowMs,
        prevStart: startOfToday - DAY_MS,
        prevEnd: startOfToday - 1,
        label: 'Today',
        comparisonLabel: 'yesterday',
        hasComparison: true,
        granularity: 'hourly',
      };

    case 'yesterday': {
      const yStart = startOfToday - DAY_MS;
      const yEnd = startOfToday - 1;
      return {
        start: yStart,
        end: yEnd,
        prevStart: yStart - DAY_MS,
        prevEnd: yStart - 1,
        label: 'Yesterday',
        comparisonLabel: 'prior day',
        hasComparison: true,
        granularity: 'hourly',
      };
    }

    case '7d': {
      const start = startOfToday - 6 * DAY_MS;
      return {
        start,
        end: nowMs,
        prevStart: start - 7 * DAY_MS,
        prevEnd: start - 1,
        label: 'Last 7 days',
        comparisonLabel: 'previous 7 days',
        hasComparison: true,
        granularity: 'daily',
      };
    }

    case '30d': {
      const start = startOfToday - 29 * DAY_MS;
      return {
        start,
        end: nowMs,
        prevStart: start - 30 * DAY_MS,
        prevEnd: start - 1,
        label: 'Last 30 days',
        comparisonLabel: 'previous 30 days',
        hasComparison: true,
        granularity: 'daily',
      };
    }

    case '90d': {
      const start = startOfToday - 89 * DAY_MS;
      return {
        start,
        end: nowMs,
        prevStart: start - 90 * DAY_MS,
        prevEnd: start - 1,
        label: 'Last 90 days',
        comparisonLabel: 'previous 90 days',
        hasComparison: true,
        granularity: 'daily',
      };
    }

    case 'custom': {
      const parsedStart = filter.customStart ? parseLocalDateStart(filter.customStart) : NaN;
      const parsedEnd = filter.customEnd ? parseLocalDateEnd(filter.customEnd) : NaN;
      const start = Number.isFinite(parsedStart) ? parsedStart : startOfToday - 6 * DAY_MS;
      const end = Number.isFinite(parsedEnd) ? Math.max(start, parsedEnd) : nowMs;
      const span = Math.max(DAY_MS, end - start + 1);
      const isSingleDay = end - start <= DAY_MS;
      return {
        start,
        end,
        prevStart: start - span,
        prevEnd: start - 1,
        label:
          filter.customStart && filter.customEnd
            ? `${filter.customStart} to ${filter.customEnd}`
            : 'Custom range',
        comparisonLabel: 'prior period',
        hasComparison: true,
        granularity: isSingleDay ? 'hourly' : 'daily',
      };
    }

    case 'all':
    default: {
      const start = earliestVisitTime && earliestVisitTime > 0 ? earliestVisitTime : 0;
      return {
        start,
        end: nowMs,
        prevStart: 0,
        prevEnd: 0,
        label: 'All imported history',
        comparisonLabel: '',
        hasComparison: false,
        granularity: 'daily',
      };
    }
  }
}

/**
 * Safely computes period-over-period comparison with zero division protection
 * and neutral, nonjudgmental phrasing.
 */
export function computeComparison(
  current: number,
  previous: number,
  comparisonLabel: string,
  hasComparison = true
): PeriodComparison {
  if (!hasComparison || !comparisonLabel) {
    return {
      current,
      previous: 0,
      delta: 0,
      percentChange: null,
      displayLabel: 'Full imported history',
    };
  }

  const delta = current - previous;
  if (previous === 0) {
    return {
      current,
      previous: 0,
      delta,
      percentChange: null,
      displayLabel:
        current === 0
          ? `0 vs ${comparisonLabel}`
          : `No recorded visits in ${comparisonLabel}`,
    };
  }

  const percentChange = Math.round((delta / previous) * 100);
  const sign = percentChange > 0 ? '+' : '';
  return {
    current,
    previous,
    delta,
    percentChange,
    displayLabel:
      delta === 0
        ? `Even with ${comparisonLabel}`
        : `${sign}${percentChange}% vs ${comparisonLabel}`,
  };
}
