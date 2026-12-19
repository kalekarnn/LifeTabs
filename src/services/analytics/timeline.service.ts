import { toLocalDateKey } from '../../utils/url';
import type { DailyStats, DateRangeBounds, TimelinePoint, Visit } from './analytics.types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Generates gap-free hourly (local time) or daily timeline points from stored visits/dailyStats.
 */
export function buildTimelineSeries(
  bounds: DateRangeBounds,
  visits: Visit[],
  dailyStats: DailyStats[]
): TimelinePoint[] {
  if (bounds.granularity === 'hourly') {
    const counts = new Array<number>(24).fill(0);
    for (const v of visits) {
      if (v.isExcluded) continue;
      const hour = new Date(v.visitTime).getHours();
      counts[hour] += 1;
    }

    return counts.map((count, hour) => ({
      key: String(hour),
      label: `${String(hour).padStart(2, '0')}:00`,
      visits: count,
    }));
  }

  // Daily series: populate from dailyStats map (or fallback to counting visits by local date)
  const dayCounts = new Map<string, number>();
  if (dailyStats.length > 0) {
    for (const stat of dailyStats) {
      dayCounts.set(stat.date, stat.totalVisits);
    }
  } else {
    for (const v of visits) {
      if (v.isExcluded) continue;
      const key = toLocalDateKey(v.visitTime);
      dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
    }
  }

  const points: TimelinePoint[] = [];
  const startDate = new Date(bounds.start);
  const startDayMidnight = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate()
  ).getTime();

  const endDate = new Date(bounds.end);
  const endDayMidnight = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate()
  ).getTime();

  // Cap rendered daily points cleanly for "all" spans > 180 days by aggregating or iterating bounded days
  const totalDays = Math.max(
    1,
    Math.round((endDayMidnight - startDayMidnight) / DAY_MS) + 1
  );

  if (totalDays <= 180) {
    for (let ts = startDayMidnight; ts <= endDayMidnight; ts += DAY_MS) {
      const key = toLocalDateKey(ts);
      points.push({
        key,
        label: key.slice(5),
        visits: dayCounts.get(key) ?? 0,
      });
    }
    return points;
  }

  return Array.from(dayCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, count]) => ({
      key,
      label: key.slice(5),
      visits: count,
    }));
}
