import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureSeededCategories } from '../../db/schema';
import type { Visit } from '../../types/lifetabs';
import { resolveDateBounds } from '../analytics/comparison.service';
import { upsertDomainsIncremental } from '../history/domainService';
import { updateDailyStatsIncremental } from '../analytics/daily-stats.service';
import {
  addCustomTopicForDomainInDB,
  buildInterestAnalysisFromDB,
  removeTopicForDomainInDB,
  renameTopicInDB,
  resetDomainOverrideInDB,
  runIncrementalIntelligenceProcessing,
  setDomainCategoryOverrideInDB,
  setDomainIntelligenceExcludedInDB,
  toggleTopicImportantInDB,
} from './intelligence-orchestrator.service';
import { analyzeInterestsFromRecords } from './interest-analysis.service';

function makeLocalTime(daysAgo: number, hour: number, minute = 0): number {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo,
    hour,
    minute,
    0,
    0
  ).getTime();
}

describe('Phase 4 interest analysis & Dexie intelligence orchestrator', () => {
  beforeEach(async () => {
    await db.transaction(
      'rw',
      [
        db.visits,
        db.domains,
        db.dailyStats,
        db.topics,
        db.pageTopics,
        db.categoryOverrides,
        db.topicOverrides,
        db.intelligenceMetadata,
      ],
      async () => {
        await db.visits.clear();
        await db.domains.clear();
        await db.dailyStats.clear();
        await db.topics.clear();
        await db.pageTopics.clear();
        await db.categoryOverrides.clear();
        await db.topicOverrides.clear();
        await db.intelligenceMetadata.clear();
      }
    );
    await ensureSeededCategories();
  });

  it('detects recurring, emerging, conservative declining interests, co-occurrences, and insufficient data', () => {
    const bounds = resolveDateBounds({ preset: '7d' });

    const tooFew = analyzeInterestsFromRecords({
      currentPageTopics: [],
      previousPageTopics: [],
      currentVisits: [],
      topicsCatalog: [],
      domainsCatalog: [],
      categoryOverrides: [],
      topicOverrides: [],
      bounds,
    });
    expect(tooFew.insufficientData).toBe(true);

    const now = Date.now();
    const curRecords = [
      // React + TypeScript recurring across 3 days and 2 domains (4 visits)
      {
        visitKey: 'r1',
        domain: 'react.dev',
        title: 'React Concurrent Rendering',
        visitTime: makeLocalTime(0, 10),
        primaryCategoryId: 'programming',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['react.dev'],
        isManualOverride: false,
        topicIds: ['react', 'typescript'],
        topicNames: ['React', 'TypeScript'],
        processedAt: now,
      },
      {
        visitKey: 'r2',
        domain: 'github.com',
        title: 'React TypeScript Repo',
        visitTime: makeLocalTime(1, 11),
        primaryCategoryId: 'programming',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['github.com'],
        isManualOverride: false,
        topicIds: ['react', 'typescript'],
        topicNames: ['React', 'TypeScript'],
        processedAt: now,
      },
      {
        visitKey: 'r3',
        domain: 'react.dev',
        title: 'React Hooks',
        visitTime: makeLocalTime(2, 12),
        primaryCategoryId: 'programming',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['react.dev'],
        isManualOverride: false,
        topicIds: ['react'],
        topicNames: ['React'],
        processedAt: now,
      },
      // Emerging AI Agents (4 visits now vs 1 previously)
      {
        visitKey: 'a1',
        domain: 'langchain.com',
        title: 'AI Agents 1',
        visitTime: makeLocalTime(0, 14),
        primaryCategoryId: 'ai-ml',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['langchain.com'],
        isManualOverride: false,
        topicIds: ['ai-agents', 'langchain'],
        topicNames: ['AI Agents', 'LangChain'],
        processedAt: now,
      },
      {
        visitKey: 'a2',
        domain: 'openai.com',
        title: 'AI Agents 2',
        visitTime: makeLocalTime(0, 15),
        primaryCategoryId: 'ai-ml',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['openai.com'],
        isManualOverride: false,
        topicIds: ['ai-agents'],
        topicNames: ['AI Agents'],
        processedAt: now,
      },
      {
        visitKey: 'a3',
        domain: 'anthropic.com',
        title: 'AI Agents 3',
        visitTime: makeLocalTime(1, 16),
        primaryCategoryId: 'ai-ml',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['anthropic.com'],
        isManualOverride: false,
        topicIds: ['ai-agents'],
        topicNames: ['AI Agents'],
        processedAt: now,
      },
      {
        visitKey: 'a4',
        domain: 'github.com',
        title: 'AI Agents 4',
        visitTime: makeLocalTime(2, 16),
        primaryCategoryId: 'ai-ml',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['github.com'],
        isManualOverride: false,
        topicIds: ['ai-agents'],
        topicNames: ['AI Agents'],
        processedAt: now,
      },
    ];

    const prevRecords = [
      // Small sample topic (1 visit) must NOT be falsely flagged as declining
      {
        visitKey: 'p-small',
        domain: 'booking.com',
        title: 'Travel Planning',
        visitTime: makeLocalTime(9, 10),
        primaryCategoryId: 'travel',
        confidence: 0.85,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['booking.com'],
        isManualOverride: false,
        topicIds: ['travel-planning'],
        topicNames: ['Travel Planning'],
        processedAt: now,
      },
      // Strong baseline topic (5 visits previously -> 0 now) IS flagged conservatively
      ...Array.from({ length: 5 }, (_, idx) => ({
        visitKey: `p-spring-${idx}`,
        domain: 'spring.io',
        title: 'Spring Boot',
        visitTime: makeLocalTime(10, 9 + idx),
        primaryCategoryId: 'programming',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['spring.io'],
        isManualOverride: false,
        topicIds: ['spring-boot'],
        topicNames: ['Spring Boot'],
        processedAt: now,
      })),
      // AI Agents baseline = 1 (now 4 -> +300% emerging)
      {
        visitKey: 'p-ai-1',
        domain: 'openai.com',
        title: 'AI Agents Intro',
        visitTime: makeLocalTime(11, 12),
        primaryCategoryId: 'ai-ml',
        confidence: 0.9,
        method: 'domain_and_title' as const,
        reason: 'rule',
        matchedSignals: ['openai.com'],
        isManualOverride: false,
        topicIds: ['ai-agents'],
        topicNames: ['AI Agents'],
        processedAt: now,
      },
    ];

    const report = analyzeInterestsFromRecords({
      currentPageTopics: curRecords,
      previousPageTopics: prevRecords,
      currentVisits: [],
      topicsCatalog: [],
      domainsCatalog: [],
      categoryOverrides: [],
      topicOverrides: [],
      bounds,
    });

    expect(report.insufficientData).toBe(false);
    expect(report.recurringInterests.some((t) => t.id === 'react')).toBe(true);
    expect(report.emergingInterests.some((t) => t.id === 'ai-agents')).toBe(true);
    expect(report.decliningInterests.some((t) => t.id === 'spring-boot')).toBe(true);
    expect(report.decliningInterests.some((t) => t.id === 'travel-planning')).toBe(false);
    expect(report.relatedTopicPairs[0]).toMatchObject({
      sourceId: 'react',
      targetId: 'typescript',
      coOccurrenceCount: 2,
    });
    expect(report.explorationBreadth.entropyScore).toBeGreaterThan(0);
  });

  it('persists incremental intelligence, respects user overrides/exclusions/edits, and stays idempotent', async () => {
    const visits: Visit[] = [
      {
        visitKey: 'v1',
        url: 'https://youtube.com/watch?v=1',
        normalizedUrl: 'https://youtube.com/watch?v=1',
        domain: 'youtube.com',
        title: 'Building AI agents with LangChain',
        visitTime: makeLocalTime(0, 9),
        transitionType: 'link',
        categoryId: 'entertainment',
        topicIds: [],
        isExcluded: false,
      },
      {
        visitKey: 'v2',
        url: 'https://github.com/modelcontextprotocol/servers',
        normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
        domain: 'github.com',
        title: 'Building an MCP server using TypeScript',
        visitTime: makeLocalTime(0, 10),
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
      {
        visitKey: 'v3',
        url: 'https://react.dev/reference/react',
        normalizedUrl: 'https://react.dev/reference/react',
        domain: 'react.dev',
        title: 'React Performance Optimization',
        visitTime: makeLocalTime(1, 11),
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
      {
        visitKey: 'v4',
        url: 'https://react.dev/learn',
        normalizedUrl: 'https://react.dev/learn',
        domain: 'react.dev',
        title: 'ReactJS Concurrent UI',
        visitTime: makeLocalTime(2, 12),
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
    ];

    await db.visits.bulkAdd(visits);
    await upsertDomainsIncremental(visits);
    await updateDailyStatsIncremental(visits);

    const firstRun = await runIncrementalIntelligenceProcessing();
    expect(firstRun.processedVisits).toBe(4);
    expect(await db.pageTopics.count()).toBe(4);
    const reactTopic = await db.topics.get('react');
    expect(reactTopic?.visitCount).toBe(2);

    // Second incremental run must be idempotent (zero duplicate topic counts)
    await runIncrementalIntelligenceProcessing();
    expect((await db.topics.get('react'))?.visitCount).toBe(2);

    // Category override updates domain, visits, dailyStats, and marks manual override
    await setDomainCategoryOverrideInDB('youtube.com', 'education');
    expect((await db.domains.get('youtube.com'))?.categoryId).toBe('education');
    const ytVisit = await db.visits.where('visitKey').equals('v1').first();
    expect(ytVisit?.categoryId).toBe('education');
    expect(ytVisit?.isManualCategory).toBe(true);
    expect(ytVisit?.classificationConfidence).toBe(1.0);

    // Custom topic + remove topic + rename + important star
    await addCustomTopicForDomainInDB('github.com', 'Local Extensions', 'programming');
    await removeTopicForDomainInDB('github.com', 'typescript');
    await renameTopicInDB('react.dev', 'frontend-development', 'UI Engineering');
    await toggleTopicImportantInDB('mcp', true);

    const ghPageTopic = await db.pageTopics.where('visitKey').equals('v2').first();
    expect(ghPageTopic?.topicIds).toContain('local-extensions');
    expect(ghPageTopic?.topicIds).not.toContain('typescript');
    expect((await db.topics.get('mcp'))?.important).toBe(true);
    expect((await db.topics.get('ui-engineering'))?.visitCount).toBe(1);
    expect((await db.topics.get('ui-engineering'))?.name).toBe('UI Engineering');

    // Excluding domain hides it from InterestAnalysisReport without deleting visits
    await setDomainIntelligenceExcludedInDB('youtube.com', true);
    const bounds = resolveDateBounds({ preset: '7d' });
    const reportAfterExclude = await buildInterestAnalysisFromDB(bounds, await db.visits.toArray());
    expect(reportAfterExclude.excludedDomains).toContain('youtube.com');
    expect(reportAfterExclude.domainFeedbackItems.some((d) => d.domain === 'youtube.com')).toBe(
      false
    );
    expect(await db.visits.where('domain').equals('youtube.com').count()).toBe(1);

    // Resetting override restores automatic classification
    await resetDomainOverrideInDB('youtube.com');
    expect(await db.categoryOverrides.get('youtube.com')).toBeUndefined();
    const restoredYt = await db.visits.where('visitKey').equals('v1').first();
    expect(restoredYt?.isManualCategory).toBe(false);
  });

  it('supports interrupted checkpoint resume and processes 10,000 visits under budget', async () => {
    const now = Date.now();
    const tenThousand: Visit[] = Array.from({ length: 10_000 }, (_, i) => {
      const domain = i % 3 === 0 ? 'github.com' : i % 3 === 1 ? 'openai.com' : 'react.dev';
      const title =
        i % 3 === 0
          ? 'TypeScript SDK'
          : i % 3 === 1
          ? 'Building AI agents with LangChain'
          : 'React Performance Optimization';
      return {
        visitKey: `scale-${i}`,
        url: `https://${domain}/p/${i}`,
        normalizedUrl: `https://${domain}/p/${i}`,
        domain,
        title,
        visitTime: now - (10_000 - i) * 1000,
        transitionType: 'link',
        categoryId: 'other',
        topicIds: [],
        isExcluded: false,
      };
    });

    await db.visits.bulkAdd(tenThousand);

    // Abort immediately after seeding visits to test clean resume
    const controller = new AbortController();
    controller.abort();
    const abortedRes = await runIncrementalIntelligenceProcessing({ signal: controller.signal });
    expect(abortedRes.processedVisits).toBe(0);

    const t0 = performance.now();
    const completed = await runIncrementalIntelligenceProcessing();
    const elapsedMs = performance.now() - t0;

    expect(completed.processedVisits).toBe(10_000);
    expect(await db.pageTopics.count()).toBe(10_000);
    expect(elapsedMs).toBeLessThan(15_000);
  }, 25_000);
});
