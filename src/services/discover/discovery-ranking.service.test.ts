import { describe, expect, it } from 'vitest';
import { DEFAULT_DISCOVERY_PREFERENCES } from '../../db/schema';
import type { DiscoveryCandidate, DiscoveryFeedback } from './discover.types';
import { buildFeedbackProfile } from './discovery-feedback.service';
import { rankAndFilterDiscoveries } from './discovery-ranking.service';

function makeCandidate(overrides: Partial<DiscoveryCandidate> & { id: string }): DiscoveryCandidate {
  const now = Date.now();
  return {
    type: 'TRENDING_TOPIC',
    section: 'trending',
    title: `Discovery ${overrides.id}`,
    subtitle: '4 visits across 2 domains',
    explanation: 'Grounded explanation',
    whyShown: 'Because threshold met',
    confidence: 'medium',
    confidenceScore: 68,
    relevanceScore: 0,
    generatedAt: now,
    updatedAt: now,
    expiresAt: now + 7 * 24 * 60 * 60 * 1000,
    periodStart: now - 7 * 24 * 60 * 60 * 1000,
    periodEnd: now,
    periodKey: '2026-12-07',
    relatedTopicIds: ['topic-a'],
    relatedTopicNames: ['Topic A'],
    relatedCategoryIds: ['programming'],
    relatedCategoryNames: ['Programming'],
    relatedDomains: ['github.com'],
    relatedMemoryIds: [],
    evidence: {
      metrics: [{ label: 'Visits', value: 4 }],
      samplePages: [],
      timeframeLabel: 'Last 7 days',
      ruleSummary: 'Threshold test',
    },
    actionTarget: { kind: 'topic', label: 'Explore', topicId: 'topic-a' },
    baseQualityScore: 65,
    entityKeys: [`topic:${overrides.id}`],
    ...overrides,
  };
}

describe('Phase 8 — Discovery Ranking, Deduplication & Feedback Weighting', () => {
  it('re-ranks candidates based on useful and not_relevant feedback signals', () => {
    const now = Date.now();
    const candA = makeCandidate({
      id: 'cand_a',
      type: 'NEW_TOPIC',
      relatedTopicIds: ['rust'],
      relatedCategoryIds: ['programming'],
      baseQualityScore: 65,
      entityKeys: ['topic:rust'],
    });
    const candB = makeCandidate({
      id: 'cand_b',
      type: 'TRENDING_TOPIC',
      relatedTopicIds: ['ai-agents'],
      relatedCategoryIds: ['ai-ml'],
      baseQualityScore: 65,
      entityKeys: ['topic:ai-agents'],
    });

    const feedback: DiscoveryFeedback[] = [
      {
        id: 'fb1',
        discoveryId: 'old_ai',
        discoveryType: 'TRENDING_TOPIC',
        feedbackType: 'useful',
        topicIds: ['ai-agents'],
        categoryIds: ['ai-ml'],
        createdAt: now - 1000,
      },
      {
        id: 'fb2',
        discoveryId: 'old_rust',
        discoveryType: 'NEW_TOPIC',
        feedbackType: 'not_relevant',
        topicIds: ['rust'],
        categoryIds: ['programming'],
        createdAt: now - 500,
      },
    ];

    const profile = buildFeedbackProfile(feedback);
    const ranked = rankAndFilterDiscoveries({
      candidates: [candA, candB],
      existingById: new Map(),
      feedbackProfile: profile,
      preferences: DEFAULT_DISCOVERY_PREFERENCES,
      nowMs: now,
    });

    expect(ranked.active.map((d) => d.id)).toEqual(['cand_b', 'cand_a']);
    expect(ranked.active[0].relevanceScore).toBeGreaterThan(ranked.active[1].relevanceScore);
  });

  it('filters disabled types, hidden categories, excluded domains, and deduplicates overlapping section entities', () => {
    const now = Date.now();
    const candidates: DiscoveryCandidate[] = [
      makeCandidate({
        id: 'dup_1',
        section: 'trending',
        relatedTopicIds: ['react'],
        entityKeys: ['topic:react'],
        baseQualityScore: 80,
      }),
      makeCandidate({
        id: 'dup_2',
        section: 'trending',
        relatedTopicIds: ['react'],
        entityKeys: ['topic:react'],
        baseQualityScore: 70,
      }),
      makeCandidate({
        id: 'hidden_cat',
        relatedCategoryIds: ['shopping'],
        entityKeys: ['topic:shoes'],
      }),
      makeCandidate({
        id: 'excluded_dom',
        relatedDomains: ['private.internal'],
        entityKeys: ['topic:intranet'],
      }),
      makeCandidate({
        id: 'disabled_type',
        type: 'MONTHLY_HIGHLIGHT',
        section: 'weekly_highlights',
        entityKeys: ['monthly:2026-12'],
      }),
    ];

    const ranked = rankAndFilterDiscoveries({
      candidates,
      existingById: new Map(),
      feedbackProfile: buildFeedbackProfile([]),
      preferences: {
        ...DEFAULT_DISCOVERY_PREFERENCES,
        hiddenCategories: ['shopping'],
        excludedDomains: ['private.internal'],
        enabledTypes: DEFAULT_DISCOVERY_PREFERENCES.enabledTypes.filter(
          (t) => t !== 'MONTHLY_HIGHLIGHT'
        ),
      },
      nowMs: now,
    });

    expect(ranked.active.map((d) => d.id)).toEqual(['dup_1']);
  });
});
