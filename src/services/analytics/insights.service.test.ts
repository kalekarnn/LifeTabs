import { describe, expect, it } from 'vitest';
import type {
  CategoryBreakdownItem,
  DailyStats,
  DateRangeBounds,
  TopWebsiteItem,
  Visit,
} from './analytics.types';
import { generateStructuredInsights } from './insights.service';

function makeVisit(domain: string, categoryId: string, visitTime: number, idx: number): Visit {
  return {
    id: idx + 1,
    visitKey: `https://${domain}/${idx}::${visitTime}`,
    url: `https://${domain}/${idx}`,
    normalizedUrl: `https://${domain}/${idx}`,
    domain,
    title: `${domain} page ${idx}`,
    visitTime,
    transitionType: 'link',
    categoryId,
    topicIds: [],
    isExcluded: false,
  };
}

const DAILY_BOUNDS: DateRangeBounds = {
  start: new Date(2025, 4, 9, 0, 0, 0).getTime(),
  end: new Date(2025, 4, 15, 23, 59, 59).getTime(),
  prevStart: new Date(2025, 4, 2, 0, 0, 0).getTime(),
  prevEnd: new Date(2025, 4, 8, 23, 59, 59).getTime(),
  label: 'Last 7 days',
  comparisonLabel: 'previous 7 days',
  hasComparison: true,
  granularity: 'daily',
};

describe('insights.service', () => {
  it('returns no insights when fewer than 3 visits exist', () => {
    const now = Date.now();
    const result = generateStructuredInsights({
      visits: [makeVisit('github.com', 'programming', now, 0), makeVisit('arxiv.org', 'ai-ml', now, 1)],
      previousVisitsCount: 0,
      topDomains: [],
      newDomainsCount: 2,
      categoryBreakdown: [],
      dailyStats: [],
      bounds: DAILY_BOUNDS,
    });
    expect(result).toEqual([]);
  });

  it('generates grounded, deduplicated insights across categories, revisits, discoveries, and weekly patterns', () => {
    const visits: Visit[] = [
      makeVisit('github.com', 'programming', new Date(2025, 4, 12, 10).getTime(), 0),
      makeVisit('github.com', 'programming', new Date(2025, 4, 12, 11).getTime(), 1),
      makeVisit('github.com', 'programming', new Date(2025, 4, 13, 14).getTime(), 2),
      makeVisit('github.com', 'programming', new Date(2025, 4, 14, 15).getTime(), 3),
      makeVisit('arxiv.org', 'ai-ml', new Date(2025, 4, 14, 16).getTime(), 4),
      makeVisit('arxiv.org', 'ai-ml', new Date(2025, 4, 15, 9).getTime(), 5),
      makeVisit('arxiv.org', 'ai-ml', new Date(2025, 4, 15, 10).getTime(), 6),
      makeVisit('wikipedia.org', 'education', new Date(2025, 4, 15, 11).getTime(), 7),
    ];

    const topDomains: TopWebsiteItem[] = [
      {
        domain: 'github.com',
        displayName: 'GitHub',
        categoryId: 'programming',
        visitCount: 4,
        percentage: 50,
        firstVisitedAt: visits[0].visitTime,
        lastVisitedAt: visits[3].visitTime,
        isNewInPeriod: true,
      },
      {
        domain: 'arxiv.org',
        displayName: 'arXiv',
        categoryId: 'ai-ml',
        visitCount: 3,
        percentage: 38,
        firstVisitedAt: visits[4].visitTime,
        lastVisitedAt: visits[6].visitTime,
        isNewInPeriod: true,
      },
    ];

    const categoryBreakdown: CategoryBreakdownItem[] = [
      {
        categoryId: 'programming',
        name: 'Programming',
        color: '#6366F1',
        visits: 4,
        percentage: 50,
        previousVisits: 4,
        trendPercent: 0,
        trendLabel: 'Even with previous 7 days',
      },
      {
        categoryId: 'ai-ml',
        name: 'AI and Machine Learning',
        color: '#38BDF8',
        visits: 3,
        percentage: 38,
        previousVisits: 1,
        trendPercent: 200,
        trendLabel: '+200%',
      },
      {
        categoryId: 'education',
        name: 'Education',
        color: '#34D399',
        visits: 1,
        percentage: 13,
        previousVisits: 0,
        trendPercent: null,
        trendLabel: 'New',
      },
    ];

    const dailyStats: DailyStats[] = [
      {
        date: '2025-05-12',
        totalVisits: 2,
        uniqueDomains: 1,
        categoryDistribution: { programming: 2 },
        topDomains: [],
        hourlyDistribution: [],
      },
      {
        date: '2025-05-14',
        totalVisits: 2,
        uniqueDomains: 2,
        categoryDistribution: { programming: 1, 'ai-ml': 1 },
        topDomains: [],
        hourlyDistribution: [],
      },
      {
        date: '2025-05-15',
        totalVisits: 3,
        uniqueDomains: 2,
        categoryDistribution: { 'ai-ml': 2, education: 1 },
        topDomains: [],
        hourlyDistribution: [],
      },
    ];

    const insights = generateStructuredInsights({
      visits,
      previousVisitsCount: 5,
      topDomains,
      newDomainsCount: 3,
      categoryBreakdown,
      dailyStats,
      bounds: DAILY_BOUNDS,
    });

    expect(insights.length).toBeGreaterThan(0);
    expect(insights.length).toBeLessThanOrEqual(4);
    const ids = new Set(insights.map((i) => i.id));
    expect(ids.size).toBe(insights.length);
    expect(insights.some((i) => i.type === 'category_trend')).toBe(true);
    expect(insights.some((i) => i.type === 'revisit')).toBe(true);
    expect(insights.some((i) => i.type === 'emerging_interest')).toBe(true);
  });
});
