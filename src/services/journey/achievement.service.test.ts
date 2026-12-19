import { describe, expect, it } from 'vitest';
import type { SavedMemory, UserAchievement, Visit } from '../../types/lifetabs';
import { toLocalDateKey } from '../../utils/url';
import { computeAchievementSignals, evaluateAchievements } from './achievement.service';
import { buildExplorationDays, calculateStreakSummary } from './streak.service';

function makeVisit(dayOffset: number, domain: string, url: string, categoryId: string, topicIds: string[]): Visit {
  const dt = new Date(2026, 6, 15, 12, 0, 0, 0);
  dt.setDate(dt.getDate() - dayOffset);
  const visitTime = dt.getTime();
  return {
    visitKey: `${url}::${visitTime}::${Math.random()}`,
    url,
    normalizedUrl: url,
    domain,
    title: `${domain} ${topicIds.join(' ')}`,
    visitTime,
    transitionType: 'link',
    categoryId,
    topicIds,
    isExcluded: false,
    isImported: false,
  };
}

describe('Phase 7 — Achievement Rules & Idempotency', () => {
  it('evaluates all 5 achievement categories and preserves unlocked timestamps & notification flags idempotently', () => {
    const nowMs = new Date(2026, 6, 15, 12, 0, 0, 0).getTime();
    const todayKey = toLocalDateKey(nowMs);

    const visits: Visit[] = [
      // Deep topic (5 distinct pages on typescript across 2 domains) + cross-topic links
      makeVisit(0, 'typescriptlang.org', 'https://typescriptlang.org/docs/1', 'programming', ['typescript', 'react']),
      makeVisit(0, 'typescriptlang.org', 'https://typescriptlang.org/docs/2', 'programming', ['typescript', 'vite']),
      makeVisit(1, 'github.com', 'https://github.com/ts/3', 'programming', ['typescript', 'ai-agents']),
      makeVisit(1, 'github.com', 'https://github.com/ts/4', 'programming', ['typescript', 'dexie']),
      makeVisit(2, 'react.dev', 'https://react.dev/5', 'programming', ['typescript', 'react']),
      // Diversity across >= 3 categories
      makeVisit(2, 'arxiv.org', 'https://arxiv.org/abs/1', 'ai-ml', ['llm', 'rag']),
      makeVisit(2, 'moneycontrol.com', 'https://moneycontrol.com/funds', 'finance', ['investing']),
      makeVisit(2, 'examine.com', 'https://examine.com/sleep', 'health-fitness', ['sleep']),
    ];

    const savedMemories: SavedMemory[] = [
      {
        id: 'mem_1',
        titleSnapshot: 'TS Handbook',
        normalizedUrl: 'https://typescriptlang.org/docs/1',
        url: 'https://typescriptlang.org/docs/1',
        domain: 'typescriptlang.org',
        categoryId: 'programming',
        topicIds: ['typescript'],
        collectionIds: ['default'],
        firstVisitedAt: nowMs,
        lastVisitedAt: nowMs,
        visitCount: 1,
        savedAt: nowMs,
        updatedAt: nowMs,
        isPinned: true,
        deletedAt: null,
      },
    ];

    const { days } = buildExplorationDays({
      visits,
      savedMemories,
      excludedDomains: [],
      includeImportedInStreaks: false,
      nowMs,
    });
    const streak = calculateStreakSummary(days, { isPaused: false, todayKey });
    const signals = computeAchievementSignals({
      visits,
      savedMemories,
      explorationDays: days,
      streak,
      excludedDomains: [],
      includeImportedInJourney: false,
    });

    const firstEval = evaluateAchievements({
      signals,
      existingRecords: new Map<string, UserAchievement>(),
      nowMs: 1000,
    });

    const unlockedIds = new Set(
      firstEval.viewItems.filter((i) => i.status === 'unlocked').map((i) => i.definition.id)
    );
    expect(unlockedIds.has('disc_first_topic')).toBe(true); // Discovery
    expect(unlockedIds.has('learn_deep_dive')).toBe(true); // Learning (5 pages on typescript)
    expect(unlockedIds.has('div_multi_domain')).toBe(true); // Diversity (>= 3 categories)
    expect(unlockedIds.has('mem_first_memory')).toBe(true); // Memory
    expect(unlockedIds.has('cons_three_day')).toBe(true); // Consistency (days 0, 1, 2)
    expect(firstEval.newlyUnlocked.length).toBe(unlockedIds.size);

    // Mark notification seen on all unlocked achievements and re-evaluate later
    const seenMap = new Map<string, UserAchievement>(
      firstEval.userAchievements.map((u) => [
        u.achievementId,
        { ...u, notificationSeen: u.status === 'unlocked' },
      ])
    );

    const secondEval = evaluateAchievements({
      signals,
      existingRecords: seenMap,
      nowMs: 999999,
    });

    const firstTopicItem = secondEval.viewItems.find((i) => i.definition.id === 'disc_first_topic')!;
    expect(firstTopicItem.unlockedAt).toBe(1000);
    expect(firstTopicItem.notificationSeen).toBe(true);
    expect(secondEval.newlyUnlocked).toHaveLength(0);
  });
});
