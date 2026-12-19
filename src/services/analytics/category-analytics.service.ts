import { INITIAL_CATEGORIES } from '../../db/schema';
import type { Category, CategoryBreakdownItem, Visit } from './analytics.types';

/**
 * Computes category distribution and safe period-over-period trends from actual visits.
 */
export function buildCategoryBreakdown(
  currentVisits: Visit[],
  previousVisits: Visit[],
  categories: Category[] = INITIAL_CATEGORIES,
  hasComparison = true
): CategoryBreakdownItem[] {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const currentCounts = new Map<string, number>();
  const previousCounts = new Map<string, number>();

  for (const v of currentVisits) {
    if (v.isExcluded) continue;
    const catId = v.categoryId || 'other';
    currentCounts.set(catId, (currentCounts.get(catId) ?? 0) + 1);
  }

  for (const v of previousVisits) {
    if (v.isExcluded) continue;
    const catId = v.categoryId || 'other';
    previousCounts.set(catId, (previousCounts.get(catId) ?? 0) + 1);
  }

  const totalCurrent = Math.max(1, currentVisits.filter((v) => !v.isExcluded).length);

  return Array.from(currentCounts.entries())
    .map(([categoryId, count]) => {
      const def =
        categoryMap.get(categoryId) ??
        INITIAL_CATEGORIES[INITIAL_CATEGORIES.length - 1];
      const prevCount = previousCounts.get(categoryId) ?? 0;

      let trendPercent: number | null = null;
      let trendLabel = '—';

      if (hasComparison) {
        if (prevCount === 0) {
          trendLabel = 'New in period';
        } else {
          trendPercent = Math.round(((count - prevCount) / prevCount) * 100);
          const sign = trendPercent > 0 ? '+' : '';
          trendLabel = `${sign}${trendPercent}%`;
        }
      }

      return {
        categoryId,
        name: def.name,
        color: def.color,
        visits: count,
        percentage: Math.round((count / totalCurrent) * 100),
        previousVisits: prevCount,
        trendPercent,
        trendLabel,
      };
    })
    .sort((a, b) => b.visits - a.visits);
}
