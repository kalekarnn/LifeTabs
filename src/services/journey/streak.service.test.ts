import { describe, expect, it } from 'vitest';
import type { SavedMemory, Visit } from '../../types/lifetabs';
import { toLocalDateKey } from '../../utils/url';
import { buildExplorationDays, calculateStreakSummary } from './streak.service';

function makeVisit(overrides: Partial<Visit> & { dayOffset?: number }): Visit {
  const now = new Date(2026, 6, 15, 14, 0, 0, 0); // Fixed noon local date
  now.setDate(now.getDate() - (overrides.dayOffset ?? 0));
  const visitTime = overrides.visitTime ?? now.getTime();
  const url = overrides.url ?? 'https://example.com/page';
  return {
    visitKey: `${url}::${visitTime}::${Math.random()}`,
    url,
    normalizedUrl: overrides.normalizedUrl ?? url,
    domain: overrides.domain ?? 'example.com',
    title: overrides.title ?? 'Example Page',
    visitTime,
    transitionType: 'link',
    categoryId: overrides.categoryId ?? 'programming',
    topicIds: overrides.topicIds ?? ['typescript'],
    isExcluded: overrides.isExcluded ?? false,
    isImported: overrides.isImported ?? false,
  };
}

describe('Phase 7 — Streak & Exploration Day Service', () => {
  it('does NOT qualify a day with 50 repeated raw visits to a single uncategorized URL', () => {
    const visits: Visit[] = Array.from({ length: 50 }, (_, idx) =>
      makeVisit({
        dayOffset: 0,
        visitTime: new Date(2026, 6, 15, 10, 0, idx).getTime(),
        url: 'https://single.example.com/feed',
        normalizedUrl: 'https://single.example.com/feed',
        domain: 'single.example.com',
        categoryId: 'other',
        topicIds: [],
      })
    );

    const { days } = buildExplorationDays({
      visits,
      savedMemories: [],
      excludedDomains: [],
      includeImportedInStreaks: false,
      nowMs: new Date(2026, 6, 15, 16, 0, 0, 0).getTime(),
    });

    expect(days).toHaveLength(1);
    expect(days[0].qualifyingActivity).toBe(false);
    expect(days[0].explorationScore).toBe(0);
  });

  it('qualifies consecutive calendar days with meaningful topics or saved memories and computes streaks', () => {
    const todayNoon = new Date(2026, 6, 15, 12, 0, 0, 0).getTime();
    const todayKey = toLocalDateKey(todayNoon);

    const visits: Visit[] = [
      makeVisit({ dayOffset: 0, url: 'https://a.dev/1', topicIds: ['typescript'] }),
      makeVisit({ dayOffset: 0, url: 'https://a.dev/2', topicIds: ['typescript'] }),
      makeVisit({ dayOffset: 1, url: 'https://b.dev/1', topicIds: ['react'] }),
      makeVisit({ dayOffset: 1, url: 'https://b.dev/2', topicIds: ['react'] }),
      makeVisit({ dayOffset: 2, url: 'https://c.dev/1', topicIds: ['ai-agents'] }),
      makeVisit({ dayOffset: 2, url: 'https://c.dev/2', topicIds: ['ai-agents'] }),
      // Gap at dayOffset 3
      makeVisit({ dayOffset: 4, url: 'https://d.dev/1', topicIds: ['dexie'] }),
      makeVisit({ dayOffset: 5, url: 'https://e.dev/1', topicIds: ['vite'] }),
      makeVisit({ dayOffset: 6, url: 'https://f.dev/1', topicIds: ['d3'] }),
      makeVisit({ dayOffset: 7, url: 'https://g.dev/1', topicIds: ['tailwind'] }),
    ];

    const savedMemories: SavedMemory[] = [
      {
        id: 'mem_1',
        titleSnapshot: 'Saved Research',
        normalizedUrl: 'https://saved.dev/paper',
        url: 'https://saved.dev/paper',
        domain: 'saved.dev',
        categoryId: 'ai-ml',
        topicIds: ['knowledge-graphs'],
        collectionIds: ['default'],
        firstVisitedAt: todayNoon,
        lastVisitedAt: todayNoon,
        visitCount: 1,
        savedAt: todayNoon,
        updatedAt: todayNoon,
        isPinned: false,
        deletedAt: null,
      },
    ];

    const { days } = buildExplorationDays({
      visits,
      savedMemories,
      excludedDomains: [],
      includeImportedInStreaks: false,
      nowMs: todayNoon,
    });

    const streak = calculateStreakSummary(days, {
      isPaused: false,
      todayKey,
    });

    expect(streak.currentStreak).toBe(3);
    expect(streak.longestStreak).toBe(4);
    expect(streak.todayQualified).toBe(true);
    expect(streak.totalQualifyingDays).toBe(7);
    expect(streak.statusMessage).toContain('3-day exploration streak active today');
  });

  it('excludes imported historical visits from streaks unless opted in', () => {
    const todayNoon = new Date(2026, 6, 15, 12, 0, 0, 0).getTime();
    const todayKey = toLocalDateKey(todayNoon);

    const visits: Visit[] = [
      makeVisit({ dayOffset: 0, url: 'https://imp.dev/1', topicIds: ['rust'], isImported: true }),
      makeVisit({ dayOffset: 1, url: 'https://imp.dev/2', topicIds: ['go'], isImported: true }),
      makeVisit({ dayOffset: 2, url: 'https://imp.dev/3', topicIds: ['python'], isImported: true }),
    ];

    const excludedRes = buildExplorationDays({
      visits,
      savedMemories: [],
      excludedDomains: [],
      includeImportedInStreaks: false,
      nowMs: todayNoon,
    });
    expect(excludedRes.days).toHaveLength(0);
    expect(excludedRes.excludedImportedCount).toBe(3);

    const includedRes = buildExplorationDays({
      visits,
      savedMemories: [],
      excludedDomains: [],
      includeImportedInStreaks: true,
      nowMs: todayNoon,
    });
    const streak = calculateStreakSummary(includedRes.days, {
      isPaused: false,
      todayKey,
    });
    expect(streak.currentStreak).toBe(3);
    expect(streak.longestStreak).toBe(3);
  });

  it('keeps broken streak messaging encouraging and calm when paused or resting', () => {
    const todayNoon = new Date(2026, 6, 15, 12, 0, 0, 0).getTime();
    const todayKey = toLocalDateKey(todayNoon);
    const visits = [
      makeVisit({ dayOffset: 5, url: 'https://a.dev/1', topicIds: ['typescript'] }),
      makeVisit({ dayOffset: 6, url: 'https://a.dev/2', topicIds: ['react'] }),
    ];

    const { days } = buildExplorationDays({
      visits,
      savedMemories: [],
      excludedDomains: [],
      includeImportedInStreaks: false,
      nowMs: todayNoon,
    });

    const broken = calculateStreakSummary(days, { isPaused: false, todayKey });
    expect(broken.currentStreak).toBe(0);
    expect(broken.longestStreak).toBe(2);
    expect(broken.statusMessage).toContain('Ready whenever you return');

    const paused = calculateStreakSummary(days, { isPaused: true, todayKey });
    expect(paused.statusMessage).toContain('paused');
  });
});
