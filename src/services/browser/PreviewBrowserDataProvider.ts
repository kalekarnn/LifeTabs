import { z } from 'zod';
import {
  DEFAULT_ASSISTANT_SETTINGS,
  DEFAULT_COLLECTION,
  DEFAULT_DISCOVERY_PREFERENCES,
  DEFAULT_SETTINGS,
  EMPTY_SYNC_STATE,
  INITIAL_CATEGORIES,
} from '../../db/schema';
import {
  ExtensionSettingsSchema,
  type ActiveTabContext,
  type ActivityPageQuery,
  type ActivityPageResult,
  type AssistantSettings,
  type AssistantWorkspaceData,
  type CategoryOverrideRecord,
  type CollectionStatus,
  type Conversation,
  type ConversationMessage,
  type DailyStats,
  type DashboardSnapshot,
  type DateFilterState,
  type DiscoverDashboardData,
  type Discovery,
  type DiscoveryFeedback,
  type DiscoveryFeedbackType,
  type DiscoveryPreferences,
  type Domain,
  type DomainDetailData,
  type ExtensionSettings,
  type ImportProgress,
  type JourneyDashboardData,
  type JourneyProgressPeriod,
  type MemoryCollection,
  type MemoryDetailData,
  type MemoryItem,
  type MemoryNote,
  type MemoryRediscoveryReport,
  type MemorySearchQuery,
  type MemorySearchResult,
  type MemoryTag,
  type MemoryTagRelation,
  type MemoryTagWithCount,
  type PageTopicRecord,
  type SaveMemoryInput,
  type SavedMemory,
  type Topic,
  type TopicOverrideRecord,
  type UniverseGraphData,
  type UniverseGraphFilter,
  type UniverseNodeDetail,
  type UserAchievement,
  type Visit,
} from '../../types/lifetabs';
import { toLocalDateKey } from '../../utils/url';
import { buildCategoryBreakdown } from '../analytics/category-analytics.service';
import { computeComparison, resolveDateBounds } from '../analytics/comparison.service';
import { buildTopWebsites } from '../analytics/domain-analytics.service';
import { generateStructuredInsights } from '../analytics/insights.service';
import { groupVisitsIntoSessions } from '../analytics/sessionService';
import { buildTimelineSeries } from '../analytics/timeline.service';
import { localIntelligenceProvider } from '../intelligence/LocalRuleBasedProvider';
import { getTopicDefinitionById, normalizeTopicTerm } from '../intelligence/topic-normalization.service';
import { applyMemoryFilters, sortMemoryItems } from '../memory/memory-filters.service';
import { normalizeSearchTokens, scoreMemoryCandidate } from '../memory/memory-ranking.service';
import { buildRediscoveryFromItems } from '../memory/memory-rediscovery.service';
import { scoreRelatedCandidates } from '../memory/memory-related.service';
import { cleanTagLabel, makeTagSlugId, normalizeTagName } from '../memory/memory-tags.service';
import { buildMemoryItemFromSaved } from '../memory/memory.service';
import { buildJourneyDashboardFromRecords } from '../journey/journey.service';
import { buildDiscoverDashboardFromRecords } from '../discover/discover.service';
import { applyFeedbackToDiscoveryRecord } from '../discover/discovery-feedback.service';
import { processAndFilterUrl, sanitizeTitle } from '../privacy/urlProcessor';
import {
  buildUniverseGraphFromRecords,
  buildUniverseNodeDetailFromRecords,
} from '../universe/universe-graph.service';
import type { UniverseBuildSourceRecords } from '../universe/universe.types';
import {
  askAssistantWithRecords,
  streamAssistantWithRecords,
  type AssistantStreamUpdate,
} from '../assistant/assistant.service';
import { deriveConversationTitle } from '../assistant/conversation.service';
import { generateSuggestedQuestions } from '../assistant/suggestions.service';
import type {
  BackupImportMode,
  BackupImportResult,
  BackupValidationResult,
  BrowserDataProvider,
  SyncStatusResponse,
} from './BrowserDataProvider';
import {
  parseAndNormalizeBackup,
  validateLifeTabsBackup,
} from '../backup/backup.service';

const PREVIEW_SETTINGS_KEY = 'lifetabs_preview_settings_v4';

interface SampleVisitSeed {
  url: string;
  domain: string;
  displayName: string;
  title: string;
  dayOffset: number;
  hourOfDay: number;
}

const SAMPLE_SEED_VISITS: SampleVisitSeed[] = [
  // Today (dayOffset 0)
  {
    url: 'https://github.com/modelcontextprotocol/servers',
    domain: 'github.com',
    displayName: 'GitHub',
    title: 'Building an MCP server using TypeScript',
    dayOffset: 0,
    hourOfDay: 9,
  },
  {
    url: 'https://github.com/facebook/react/releases',
    domain: 'github.com',
    displayName: 'GitHub',
    title: 'React performance optimization and Concurrent UI releases',
    dayOffset: 0,
    hourOfDay: 9,
  },
  {
    url: 'https://developer.chrome.com/docs/extensions/mv3/service_workers/',
    domain: 'developer.chrome.com',
    displayName: 'Chrome Docs',
    title: 'Extension Service Workers — Manifest V3 Reference',
    dayOffset: 0,
    hourOfDay: 10,
  },
  {
    url: 'https://arxiv.org/abs/2402.17764',
    domain: 'arxiv.org',
    displayName: 'arXiv',
    title: 'Building AI Agents with LangChain and Knowledge Graphs',
    dayOffset: 0,
    hourOfDay: 11,
  },
  {
    url: 'https://huggingface.co/blog/local-embeddings',
    domain: 'huggingface.co',
    displayName: 'Hugging Face',
    title: 'Lightweight Local Embeddings for AI Agents in Browsers',
    dayOffset: 0,
    hourOfDay: 11,
  },
  {
    url: 'https://dexie.org/docs/Tutorial/React',
    domain: 'dexie.org',
    displayName: 'Dexie',
    title: 'Dexie.js IndexedDB Schema Versioning with React and TypeScript',
    dayOffset: 0,
    hourOfDay: 14,
  },
  {
    url: 'https://figma.com/file/lifetabs-design-tokens',
    domain: 'figma.com',
    displayName: 'Figma',
    title: 'LifeTabs Obsidian Design System & Typography Scale',
    dayOffset: 0,
    hourOfDay: 15,
  },
  {
    url: 'https://news.ycombinator.com/item?id=40192831',
    domain: 'news.ycombinator.com',
    displayName: 'Hacker News',
    title: 'Why Local-First System Architecture Outlasts Cloud Wrappers',
    dayOffset: 0,
    hourOfDay: 16,
  },
  {
    url: 'https://recharts.org/en-US/api/PieChart',
    domain: 'recharts.org',
    displayName: 'Recharts',
    title: 'Recharts Data Visualization & React Chart Composition',
    dayOffset: 0,
    hourOfDay: 16,
  },
  // Yesterday (dayOffset 1)
  {
    url: 'https://github.com/langchain-ai/langgraph',
    domain: 'github.com',
    displayName: 'GitHub',
    title: 'LangChain and AI Agents Stateful Workflows in TypeScript',
    dayOffset: 1,
    hourOfDay: 10,
  },
  {
    url: 'https://linear.app/lifetabs/roadmap',
    domain: 'linear.app',
    displayName: 'Linear',
    title: 'LifeTabs — Phase 4 Product Strategy & Intelligence Roadmap',
    dayOffset: 1,
    hourOfDay: 11,
  },
  {
    url: 'https://spring.io/guides/gs/spring-boot/',
    domain: 'spring.io',
    displayName: 'Spring',
    title: 'Java Spring Boot Microservices Reference Guide',
    dayOffset: 1,
    hourOfDay: 14,
  },
  {
    url: 'https://wikipedia.org/wiki/Memex',
    domain: 'wikipedia.org',
    displayName: 'Wikipedia',
    title: 'Memex and Personal Knowledge Management',
    dayOffset: 1,
    hourOfDay: 19,
  },
  // Earlier this week & month
  {
    url: 'https://substack.com/home/post/calm-analytics',
    domain: 'substack.com',
    displayName: 'Substack',
    title: 'Designing Calm Analytics and System Architecture',
    dayOffset: 2,
    hourOfDay: 9,
  },
  {
    url: 'https://moneycontrol.com/mutual-funds',
    domain: 'moneycontrol.com',
    displayName: 'Moneycontrol',
    title: 'Understanding Mutual Funds and Index Allocation',
    dayOffset: 3,
    hourOfDay: 15,
  },
  {
    url: 'https://arxiv.org/abs/2310.06825',
    domain: 'arxiv.org',
    displayName: 'arXiv',
    title: 'Efficient Client-Side Vector Indexing & Machine Learning Benchmarks',
    dayOffset: 4,
    hourOfDay: 11,
  },
  {
    url: 'https://booking.com/switzerland-guide',
    domain: 'booking.com',
    displayName: 'Booking',
    title: 'Switzerland Travel Itinerary and Rail Pass Guide',
    dayOffset: 5,
    hourOfDay: 17,
  },
  {
    url: 'https://examine.com/summaries/sleep-architecture/',
    domain: 'examine.com',
    displayName: 'Examine',
    title: 'Circadian Rhythm & Sleep Architecture Research Summary',
    dayOffset: 8,
    hourOfDay: 20,
  },
  {
    url: 'https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API',
    domain: 'developer.mozilla.org',
    displayName: 'MDN',
    title: 'IndexedDB API — Local Storage & TypeScript Patterns',
    dayOffset: 11,
    hourOfDay: 13,
  },
  {
    url: 'https://notion.so/lifetabs/privacy-spec',
    domain: 'notion.so',
    displayName: 'Notion',
    title: 'Zero-Telemetry Product Strategy Specification',
    dayOffset: 15,
    hourOfDay: 10,
  },
  // Repeated visits for deterministic preview Rediscovery shelves
  {
    url: 'https://github.com/modelcontextprotocol/servers',
    domain: 'github.com',
    displayName: 'GitHub',
    title: 'Building an MCP server using TypeScript',
    dayOffset: 2,
    hourOfDay: 11,
  },
  {
    url: 'https://github.com/modelcontextprotocol/servers',
    domain: 'github.com',
    displayName: 'GitHub',
    title: 'Building an MCP server using TypeScript',
    dayOffset: 4,
    hourOfDay: 15,
  },
  {
    url: 'https://arxiv.org/abs/2402.17764',
    domain: 'arxiv.org',
    displayName: 'arXiv',
    title: 'Building AI Agents with LangChain and Knowledge Graphs',
    dayOffset: 3,
    hourOfDay: 13,
  },
  {
    url: 'https://arxiv.org/abs/2402.17764',
    domain: 'arxiv.org',
    displayName: 'arXiv',
    title: 'Building AI Agents with LangChain and Knowledge Graphs',
    dayOffset: 6,
    hourOfDay: 16,
  },
  {
    url: 'https://dexie.org/docs/Tutorial/React',
    domain: 'dexie.org',
    displayName: 'Dexie',
    title: 'Dexie.js IndexedDB Schema Versioning with React and TypeScript',
    dayOffset: 2,
    hourOfDay: 14,
  },
  // Forgotten gems (>14d old, >=3 visits)
  {
    url: 'https://d3js.org/d3-force/simulation',
    domain: 'd3js.org',
    displayName: 'D3.js',
    title: 'D3 Force-Directed Graph Simulation Reference',
    dayOffset: 18,
    hourOfDay: 10,
  },
  {
    url: 'https://d3js.org/d3-force/simulation',
    domain: 'd3js.org',
    displayName: 'D3.js',
    title: 'D3 Force-Directed Graph Simulation Reference',
    dayOffset: 21,
    hourOfDay: 14,
  },
  {
    url: 'https://d3js.org/d3-force/simulation',
    domain: 'd3js.org',
    displayName: 'D3.js',
    title: 'D3 Force-Directed Graph Simulation Reference',
    dayOffset: 24,
    hourOfDay: 16,
  },
];

export class PreviewBrowserDataProvider implements BrowserDataProvider {
  readonly mode = 'preview' as const;
  private clearedInSession = false;
  private previewPermissionGranted = true;
  private lastSyncedAt = Date.now() - 4 * 60 * 1000;
  private categoryOverrides = new Map<string, CategoryOverrideRecord>();
  private topicOverrides = new Map<string, TopicOverrideRecord>();
  private savedMemories = new Map<string, SavedMemory>();
  private memoryNotes = new Map<string, MemoryNote>();
  private memoryTags = new Map<string, MemoryTag>();
  private memoryTagRelations = new Map<string, MemoryTagRelation>();
  private memoryCollections = new Map<string, MemoryCollection>();
  private previewListeners = new Set<() => void>();
  private seededMemoriesInitialized = false;
  private previewUserAchievements = new Map<string, UserAchievement>();
  private previewJourneyResetAt = 0;
  private previewDiscoveries = new Map<string, Discovery>();
  private previewDiscoveryFeedback: DiscoveryFeedback[] = [];
  private previewDiscoveryPreferences: DiscoveryPreferences = {
    ...DEFAULT_DISCOVERY_PREFERENCES,
  };
  private previewDiscoverLastGeneratedAt = 0;
  private previewConversations = new Map<string, Conversation>();
  private previewConversationMessages = new Map<string, ConversationMessage[]>();
  private previewAssistantSettings: AssistantSettings = {
    ...DEFAULT_ASSISTANT_SETTINGS,
    privacyPreferences: { ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences },
  };
  private importedVisits: Visit[] = [];
  private replaceSeedWithImported = false;

  getEnvironmentLabel(): string {
    return 'AI Studio Preview (Deterministic Sample Data)';
  }

  private notifyPreviewListeners(): void {
    for (const listener of this.previewListeners) {
      listener();
    }
  }

  private ensureSeededPreviewMemories(): void {
    if (this.seededMemoriesInitialized || this.clearedInSession) return;
    this.seededMemoriesInitialized = true;

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    this.memoryCollections.set(DEFAULT_COLLECTION.id, { ...DEFAULT_COLLECTION });
    this.memoryCollections.set('col_ai_architecture', {
      id: 'col_ai_architecture',
      name: 'AI & Systems Architecture',
      description: 'Core reading on local-first AI agents and knowledge storage',
      createdAt: now - 10 * dayMs,
      updatedAt: now - 2 * dayMs,
    });

    const tagsSeed: MemoryTag[] = [
      {
        id: 'tag_ai-research',
        name: 'AI Research',
        normalizedName: 'ai research',
        createdAt: now - 10 * dayMs,
      },
      {
        id: 'tag_reference',
        name: 'Reference',
        normalizedName: 'reference',
        createdAt: now - 9 * dayMs,
      },
      {
        id: 'tag_project-ideas',
        name: 'Project Ideas',
        normalizedName: 'project ideas',
        createdAt: now - 8 * dayMs,
      },
    ];
    for (const t of tagsSeed) this.memoryTags.set(t.id, t);

    const sampleSettingsVisits = this.buildPreviewRecords([]).visits;
    const byUrl = new Map<string, Visit[]>();
    for (const v of sampleSettingsVisits) {
      const list = byUrl.get(v.normalizedUrl) ?? [];
      list.push(v);
      byUrl.set(v.normalizedUrl, list);
    }

    const seedDefs: Array<{
      id: string;
      url: string;
      isPinned: boolean;
      collectionIds: string[];
      savedDaysAgo: number;
      note: string;
      tagIds: string[];
    }> = [
      {
        id: 'mem_preview_mcp',
        url: 'https://github.com/modelcontextprotocol/servers',
        isPinned: true,
        collectionIds: ['default', 'col_ai_architecture'],
        savedDaysAgo: 4,
        note: 'Clean TypeScript server patterns for structured tool registration and local context providers.',
        tagIds: ['tag_reference', 'tag_project-ideas'],
      },
      {
        id: 'mem_preview_arxiv_agents',
        url: 'https://arxiv.org/abs/2402.17764',
        isPinned: true,
        collectionIds: ['default', 'col_ai_architecture'],
        savedDaysAgo: 6,
        note: 'Compare graph traversal memory retrieval vs keyword scoring for offline browser recall.',
        tagIds: ['tag_ai-research'],
      },
      {
        id: 'mem_preview_dexie',
        url: 'https://dexie.org/docs/Tutorial/React',
        isPinned: false,
        collectionIds: ['default'],
        savedDaysAgo: 2,
        note: 'Keep Dexie schema version upgrades deterministic when adding compound indexes.',
        tagIds: ['tag_reference'],
      },
      {
        id: 'mem_preview_d3_force',
        url: 'https://d3js.org/d3-force/simulation',
        isPinned: false,
        collectionIds: ['default'],
        savedDaysAgo: 18,
        note: 'Useful for force-directed topic constellation layout parameters.',
        tagIds: ['tag_project-ideas'],
      },
    ];

    for (const def of seedDefs) {
      const matches = byUrl.get(def.url) ?? [];
      const latest = matches[0];
      if (!latest) continue;
      const firstVisitedAt = matches.reduce((min, v) => Math.min(min, v.visitTime), latest.visitTime);
      const lastVisitedAt = matches.reduce((max, v) => Math.max(max, v.visitTime), latest.visitTime);
      const savedAt = now - def.savedDaysAgo * dayMs;

      this.savedMemories.set(def.id, {
        id: def.id,
        visitKey: latest.visitKey,
        titleSnapshot: latest.title,
        normalizedUrl: latest.normalizedUrl,
        url: latest.url,
        domain: latest.domain,
        categoryId: latest.categoryId,
        topicIds: latest.topicIds ?? [],
        collectionIds: def.collectionIds,
        firstVisitedAt,
        lastVisitedAt,
        visitCount: matches.length,
        savedAt,
        updatedAt: savedAt,
        isPinned: def.isPinned,
        deletedAt: null,
      });

      this.memoryNotes.set(def.id, {
        id: `note_${def.id}`,
        memoryId: def.id,
        content: def.note,
        createdAt: savedAt,
        updatedAt: savedAt,
      });

      for (const tagId of def.tagIds) {
        const relId = `${def.id}::${tagId}`;
        this.memoryTagRelations.set(relId, {
          id: relId,
          memoryId: def.id,
          tagId,
          createdAt: savedAt,
        });
      }
    }
  }

  private buildPreviewRecords(excludedDomains: string[]): {
    visits: Visit[];
    pageTopics: PageTopicRecord[];
    topicsCatalog: Topic[];
  } {
    if (this.clearedInSession) {
      return { visits: [], pageTopics: [], topicsCatalog: [] };
    }

    const excluded = new Set(excludedDomains.map((d) => d.toLowerCase()));
    const now = new Date();
    const currentHour = now.getHours();
    const ovList = Array.from(this.topicOverrides.values());
    const importantSet = new Set(
      ovList.filter((o) => o.action === 'important').map((o) => o.topicId)
    );
    const customSet = new Set(
      ovList.filter((o) => o.action === 'add').map((o) => o.topicId)
    );

    const visits: Visit[] = [];
    const pageTopics: PageTopicRecord[] = [];
    const topicCatalogMap = new Map<string, Topic>();

    SAMPLE_SEED_VISITS.filter((s) => !excluded.has(s.domain)).forEach((seed, index) => {
      const safeHour =
        seed.dayOffset === 0 ? Math.min(seed.hourOfDay, Math.max(0, currentHour)) : seed.hourOfDay;
      const d = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - seed.dayOffset,
        safeHour,
        (index * 11) % 55,
        0,
        0
      );
      const rawTime = d.getTime();
      const visitTime =
        seed.dayOffset === 0
          ? Math.min(rawTime, now.getTime() - (index + 1) * 1000)
          : rawTime;
      const visitKey = `${seed.url}::${Math.floor(visitTime / 1000)}`;
      const catOv = this.categoryOverrides.get(seed.domain);

      const classification = localIntelligenceProvider.classifyPage({
        domain: seed.domain,
        title: seed.title,
        url: seed.url,
        manualOverride: catOv
          ? {
              categoryId: catOv.categoryId,
              excludedFromIntelligence: catOv.excludedFromIntelligence,
              isConfirmed: catOv.isConfirmed,
            }
          : null,
      });

      const extracted = classification.excludedFromIntelligence
        ? []
        : localIntelligenceProvider.extractTopics({
            domain: seed.domain,
            title: seed.title,
            url: seed.url,
            categoryId: classification.categoryId,
            overrides: ovList,
          });

      const topicIds = extracted.map((t) => t.id);
      const topicNames = extracted.map((t) => t.name);

      for (const ext of extracted) {
        const prev = topicCatalogMap.get(ext.id);
        if (prev) {
          prev.visitCount += 1;
          prev.firstSeenAt = Math.min(prev.firstSeenAt ?? visitTime, visitTime);
          prev.lastSeenAt = Math.max(prev.lastSeenAt ?? visitTime, visitTime);
        } else {
          topicCatalogMap.set(ext.id, {
            id: ext.id,
            slug: ext.id,
            name: ext.name,
            categoryId: ext.categoryId,
            parentTopicId: ext.parentTopicId,
            keywords: [...ext.matchedTerms],
            visitCount: 1,
            important: importantSet.has(ext.id),
            isCustom: customSet.has(ext.id),
            firstSeenAt: visitTime,
            lastSeenAt: visitTime,
          });
        }
      }

      visits.push({
        id: index + 1,
        visitKey,
        url: seed.url,
        normalizedUrl: seed.url,
        domain: seed.domain,
        title: seed.title,
        visitTime,
        transitionType: 'link',
        categoryId: classification.categoryId,
        secondaryCategoryId: classification.secondaryCategoryId,
        topicIds,
        classificationConfidence: classification.confidence,
        classificationMethod: classification.method,
        classificationReason: classification.reason,
        isManualCategory: classification.isManualOverride,
        isExcluded: false,
      });

      pageTopics.push({
        id: index + 1,
        visitKey,
        domain: seed.domain,
        title: seed.title,
        visitTime,
        primaryCategoryId: classification.categoryId,
        secondaryCategoryId: classification.secondaryCategoryId,
        confidence: classification.confidence,
        method: classification.method,
        reason: classification.reason,
        matchedSignals: classification.matchedSignals,
        isManualOverride: classification.isManualOverride,
        topicIds,
        topicNames,
        primaryTopicId: topicIds[0],
        processedAt: classification.classifiedAt,
      });
    });

    if (this.importedVisits.length > 0) {
      if (this.replaceSeedWithImported) {
        visits.length = 0;
        pageTopics.length = 0;
        topicCatalogMap.clear();
      }
      const seenKeys = new Set(visits.map((v) => v.visitKey));
      for (const imp of this.importedVisits) {
        if (excluded.has(imp.domain) || seenKeys.has(imp.visitKey)) continue;
        seenKeys.add(imp.visitKey);
        const catOv = this.categoryOverrides.get(imp.domain);
        const classification = localIntelligenceProvider.classifyPage({
          domain: imp.domain,
          title: imp.title,
          url: imp.url,
          manualOverride: catOv
            ? {
                categoryId: catOv.categoryId,
                excludedFromIntelligence: catOv.excludedFromIntelligence,
                isConfirmed: catOv.isConfirmed,
              }
            : null,
        });
        const extracted = classification.excludedFromIntelligence
          ? []
          : localIntelligenceProvider.extractTopics({
              domain: imp.domain,
              title: imp.title,
              url: imp.url,
              categoryId: classification.categoryId,
              overrides: ovList,
            });
        const topicIds = extracted.map((t) => t.id);
        for (const ext of extracted) {
          const prev = topicCatalogMap.get(ext.id);
          if (prev) {
            prev.visitCount += 1;
            prev.firstSeenAt = Math.min(prev.firstSeenAt ?? imp.visitTime, imp.visitTime);
            prev.lastSeenAt = Math.max(prev.lastSeenAt ?? imp.visitTime, imp.visitTime);
          } else {
            topicCatalogMap.set(ext.id, {
              id: ext.id,
              slug: ext.id,
              name: ext.name,
              categoryId: ext.categoryId,
              parentTopicId: ext.parentTopicId,
              keywords: [...ext.matchedTerms],
              visitCount: 1,
              important: importantSet.has(ext.id),
              isCustom: customSet.has(ext.id),
              firstSeenAt: imp.visitTime,
              lastSeenAt: imp.visitTime,
            });
          }
        }
        const nextId = visits.length + 1;
        visits.push({
          ...imp,
          id: nextId,
          categoryId: classification.categoryId,
          secondaryCategoryId: classification.secondaryCategoryId,
          topicIds,
          classificationConfidence: classification.confidence,
          classificationMethod: classification.method,
          classificationReason: classification.reason,
          isManualCategory: classification.isManualOverride,
        });
        pageTopics.push({
          id: nextId,
          visitKey: imp.visitKey,
          domain: imp.domain,
          title: imp.title,
          visitTime: imp.visitTime,
          primaryCategoryId: classification.categoryId,
          secondaryCategoryId: classification.secondaryCategoryId,
          confidence: classification.confidence,
          method: classification.method,
          reason: classification.reason,
          matchedSignals: classification.matchedSignals,
          isManualOverride: classification.isManualOverride,
          topicIds,
          topicNames: extracted.map((t) => t.name),
          primaryTopicId: topicIds[0],
          processedAt: classification.classifiedAt,
        });
      }
    }

    return {
      visits,
      pageTopics,
      topicsCatalog: Array.from(topicCatalogMap.values()),
    };
  }

  private buildDomainRecordMap(visits: Visit[]): Map<string, Domain> {
    const map = new Map<string, Domain>();
    for (const v of visits) {
      const seed = SAMPLE_SEED_VISITS.find((s) => s.domain === v.domain);
      const existing = map.get(v.domain);
      if (existing) {
        existing.visitCount += 1;
        existing.firstVisitedAt = Math.min(existing.firstVisitedAt, v.visitTime);
        existing.lastVisitedAt = Math.max(existing.lastVisitedAt, v.visitTime);
      } else {
        map.set(v.domain, {
          id: v.domain,
          domain: v.domain,
          displayName: seed?.displayName ?? v.domain,
          categoryId: v.categoryId,
          firstVisitedAt: v.visitTime,
          lastVisitedAt: v.visitTime,
          visitCount: 1,
        });
      }
    }
    return map;
  }

  async getHistoryPermissionStatus(): Promise<boolean> {
    return this.previewPermissionGranted;
  }

  async requestHistoryPermission(): Promise<boolean> {
    this.previewPermissionGranted = true;
    return true;
  }

  async getSettings(): Promise<ExtensionSettings> {
    try {
      const raw = window.localStorage.getItem(PREVIEW_SETTINGS_KEY);
      if (raw) {
        const parsed = ExtensionSettingsSchema.partial().safeParse(JSON.parse(raw));
        if (parsed.success) {
          return { ...DEFAULT_SETTINGS, consentGranted: true, ...parsed.data };
        }
      }
    } catch {
      // Ignore storage failures
    }
    return { ...DEFAULT_SETTINGS, consentGranted: true };
  }

  async updateSettings(partial: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
    const current = await this.getSettings();
    const next = ExtensionSettingsSchema.parse({ ...current, ...partial });
    try {
      window.localStorage.setItem(PREVIEW_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures
    }
    return next;
  }

  async getCollectionStatus(): Promise<CollectionStatus> {
    const settings = await this.getSettings();
    if (!this.previewPermissionGranted || !settings.consentGranted) return 'permission_required';
    if (!settings.collectionEnabled) return 'disabled';
    if (settings.trackingPaused) return 'paused';
    return 'active';
  }

  async startInitialImport(
    importRangeDays: number,
    onProgress?: (progress: ImportProgress) => void,
    signal?: AbortSignal
  ): Promise<SyncStatusResponse> {
    this.previewPermissionGranted = true;
    this.clearedInSession = false;
    await this.updateSettings({
      consentGranted: true,
      collectionEnabled: true,
      importRangeDays,
    });

    const stages = [
      { percent: 25, processed: 6, imported: 6, text: 'Scanning preview history window...' },
      { percent: 65, processed: 14, imported: 14, text: 'Extracting topics and local classifications...' },
      {
        percent: 100,
        processed: SAMPLE_SEED_VISITS.length,
        imported: SAMPLE_SEED_VISITS.length,
        text: 'Completed preview dataset intelligence synchronization.',
      },
    ];

    for (const stage of stages) {
      if (signal?.aborted) {
        return {
          importedCount: stage.imported,
          processedCount: stage.processed,
          syncedAt: Date.now(),
          cancelled: true,
          message: 'Preview import cancelled.',
        };
      }
      onProgress?.({
        processed: stage.processed,
        imported: stage.imported,
        percent: stage.percent,
        statusText: stage.text,
        syncStatus: stage.percent === 100 ? 'completed' : 'running',
      });
      await new Promise((r) => setTimeout(r, 150));
    }

    this.lastSyncedAt = Date.now();
    return {
      importedCount: SAMPLE_SEED_VISITS.length,
      processedCount: SAMPLE_SEED_VISITS.length,
      syncedAt: this.lastSyncedAt,
      message: `Preview import completed (${SAMPLE_SEED_VISITS.length} sample visits).`,
    };
  }

  async syncHistory(): Promise<SyncStatusResponse> {
    this.clearedInSession = false;
    this.lastSyncedAt = Date.now();
    return {
      importedCount: SAMPLE_SEED_VISITS.length,
      processedCount: SAMPLE_SEED_VISITS.length,
      syncedAt: this.lastSyncedAt,
      message: 'Preview sample dataset refreshed.',
    };
  }

  async getDashboardSnapshot(dateFilter: DateFilterState): Promise<DashboardSnapshot> {
    const [settings, collectionStatus] = await Promise.all([
      this.getSettings(),
      this.getCollectionStatus(),
    ]);

    const { visits: allVisits, pageTopics: allPageTopics, topicsCatalog } =
      this.buildPreviewRecords(settings.excludedDomains);

    const earliestTime = allVisits.reduce(
      (min, v) => Math.min(min, v.visitTime),
      allVisits[0]?.visitTime ?? Date.now()
    );
    const bounds = resolveDateBounds(dateFilter, Date.now(), earliestTime);

    const currentVisits = allVisits
      .filter((v) => v.visitTime >= bounds.start && v.visitTime <= bounds.end)
      .sort((a, b) => b.visitTime - a.visitTime);

    const previousVisits = bounds.hasComparison
      ? allVisits.filter((v) => v.visitTime >= bounds.prevStart && v.visitTime <= bounds.prevEnd)
      : [];

    const currentPageTopics = allPageTopics
      .filter((p) => p.visitTime >= bounds.start && p.visitTime <= bounds.end)
      .sort((a, b) => b.visitTime - a.visitTime);

    const previousPageTopics = bounds.hasComparison
      ? allPageTopics.filter((p) => p.visitTime >= bounds.prevStart && p.visitTime <= bounds.prevEnd)
      : [];

    const domainMap = this.buildDomainRecordMap(allVisits);
    const { topDomains, newDomainsCount } = buildTopWebsites(currentVisits, domainMap, bounds);

    const prevDomainSet = new Set(previousVisits.map((v) => v.domain));
    let prevNewDomainsCount = 0;
    if (bounds.hasComparison) {
      for (const domName of prevDomainSet) {
        const rec = domainMap.get(domName);
        if (rec && rec.firstVisitedAt >= bounds.prevStart && rec.firstVisitedAt <= bounds.prevEnd) {
          prevNewDomainsCount += 1;
        }
      }
    }

    const categoryBreakdown = buildCategoryBreakdown(
      currentVisits,
      previousVisits,
      INITIAL_CATEGORIES,
      bounds.hasComparison
    );

    const dailyMap = new Map<
      string,
      { visits: number; domains: Set<string>; catDist: Record<string, number> }
    >();
    for (const v of currentVisits) {
      const key = toLocalDateKey(v.visitTime);
      let entry = dailyMap.get(key);
      if (!entry) {
        entry = { visits: 0, domains: new Set(), catDist: {} };
        dailyMap.set(key, entry);
      }
      entry.visits += 1;
      entry.domains.add(v.domain);
      entry.catDist[v.categoryId] = (entry.catDist[v.categoryId] ?? 0) + 1;
    }

    const dailyTrend: DailyStats[] = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, info]) => ({
        date,
        totalVisits: info.visits,
        uniqueDomains: info.domains.size,
        categoryDistribution: info.catDist,
        topDomains: [],
        hourlyDistribution: [],
      }));

    const timelineSeries = buildTimelineSeries(bounds, currentVisits, dailyTrend);
    const { sessions } = groupVisitsIntoSessions(currentVisits, settings.sessionGapMinutes);

    const intelligence = localIntelligenceProvider.analyzeInterests({
      currentPageTopics,
      previousPageTopics,
      currentVisits,
      topicsCatalog,
      domainsCatalog: Array.from(domainMap.values()),
      categoryOverrides: Array.from(this.categoryOverrides.values()),
      topicOverrides: Array.from(this.topicOverrides.values()),
      bounds,
    });

    const insights = generateStructuredInsights({
      visits: currentVisits,
      previousVisitsCount: previousVisits.length,
      topDomains,
      newDomainsCount,
      categoryBreakdown,
      dailyStats: dailyTrend,
      bounds,
      intelligence,
    });

    return {
      mode: 'preview',
      dateFilter,
      periodLabel: bounds.label,
      timelineGranularity: bounds.granularity,
      collectionStatus,
      hasHistoryPermission: this.previewPermissionGranted,
      totalStoredVisitsCount: allVisits.length,
      totalVisits: currentVisits.length,
      visitsComparison: computeComparison(
        currentVisits.length,
        previousVisits.length,
        bounds.comparisonLabel,
        bounds.hasComparison
      ),
      uniqueDomains: topDomains.length,
      domainsComparison: computeComparison(
        topDomains.length,
        prevDomainSet.size,
        bounds.comparisonLabel,
        bounds.hasComparison
      ),
      newDomainsCount,
      newDomainsComparison: computeComparison(
        newDomainsCount,
        prevNewDomainsCount,
        bounds.comparisonLabel,
        bounds.hasComparison
      ),
      mostVisitedDomain: topDomains[0] ?? null,
      topCategory: categoryBreakdown[0] ?? null,
      sessionsCount: sessions.length,
      sessions: sessions.slice(-10).reverse(),
      topDomains,
      categoryBreakdown,
      timelineSeries,
      dailyTrend,
      recentVisits: currentVisits.slice(0, 25),
      insights,
      intelligence,
      syncState: this.clearedInSession
        ? { ...EMPTY_SYNC_STATE }
        : {
            id: 'primary',
            lastSuccessfulSyncTimestamp: this.lastSyncedAt,
            lastImportedDate: this.lastSyncedAt,
            importRangeDays: settings.importRangeDays,
            syncStatus: 'completed',
            checkpointTimestamp: this.lastSyncedAt,
            totalProcessed: allVisits.length,
            totalImported: allVisits.length,
            initialImportComplete: true,
            lastError: null,
          },
    };
  }

  async queryRecentActivity(query: ActivityPageQuery): Promise<ActivityPageResult> {
    const settings = await this.getSettings();
    const { visits } = this.buildPreviewRecords(settings.excludedDomains);
    const allVisits = visits.sort((a, b) => b.visitTime - a.visitTime);
    const bounds = resolveDateBounds(query.range, Date.now());
    const searchLower = query.search?.trim().toLowerCase() ?? '';
    const cat = query.categoryId && query.categoryId !== 'all' ? query.categoryId : null;
    const dom = query.domain && query.domain !== 'all' ? query.domain.toLowerCase() : null;
    const topicFilter = query.topicId && query.topicId !== 'all' ? query.topicId : null;

    const filtered = allVisits.filter((v) => {
      if (v.visitTime < bounds.start || v.visitTime > bounds.end) return false;
      if (cat && v.categoryId !== cat) return false;
      if (dom && v.domain !== dom) return false;
      if (topicFilter && !(v.topicIds ?? []).includes(topicFilter)) return false;
      if (
        searchLower &&
        !v.title.toLowerCase().includes(searchLower) &&
        !v.domain.toLowerCase().includes(searchLower)
      ) {
        return false;
      }
      return true;
    });

    const items = filtered.slice(query.offset, query.offset + query.limit);
    return {
      items,
      totalMatching: filtered.length,
      hasMore: query.offset + items.length < filtered.length,
    };
  }

  async getDomainDetail(
    domainName: string,
    dateFilter: DateFilterState
  ): Promise<DomainDetailData | null> {
    const settings = await this.getSettings();
    const { visits, pageTopics, topicsCatalog } = this.buildPreviewRecords(settings.excludedDomains);
    const sorted = visits.sort((a, b) => b.visitTime - a.visitTime);
    const domainVisits = sorted.filter((v) => v.domain === domainName);
    if (domainVisits.length === 0) return null;

    const bounds = resolveDateBounds(dateFilter, Date.now());
    const periodTotal = sorted.filter(
      (v) => v.visitTime >= bounds.start && v.visitTime <= bounds.end
    ).length;
    const periodDomainVisits = domainVisits.filter(
      (v) => v.visitTime >= bounds.start && v.visitTime <= bounds.end
    );

    const dayCounts = new Map<string, number>();
    for (const v of domainVisits) {
      const key = toLocalDateKey(v.visitTime);
      dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
    }

    const domainMap = this.buildDomainRecordMap(sorted);
    const domainMeta = domainMap.get(domainName)!;
    const catDef =
      INITIAL_CATEGORIES.find((c) => c.id === domainMeta.categoryId) ??
      INITIAL_CATEGORIES[INITIAL_CATEGORIES.length - 1];
    const { sessions } = groupVisitsIntoSessions(domainVisits, settings.sessionGapMinutes);

    const domPageTopics = pageTopics.filter((p) => p.domain === domainName);
    const topicCatalogMap = new Map(topicsCatalog.map((t) => [t.id, t]));
    const topicCounts = new Map<string, { id: string; name: string; count: number }>();
    for (const pt of domPageTopics) {
      pt.topicIds.forEach((tid, idx) => {
        const cur = topicCounts.get(tid);
        if (cur) cur.count += 1;
        else {
          topicCounts.set(tid, {
            id: tid,
            name: topicCatalogMap.get(tid)?.name ?? pt.topicNames[idx] ?? tid,
            count: 1,
          });
        }
      });
    }

    const latestPt = domPageTopics[0];
    const catOv = this.categoryOverrides.get(domainName);

    return {
      domain: domainMeta,
      periodVisits: periodDomainVisits.length,
      totalStoredVisits: domainVisits.length,
      percentageOfPeriod:
        periodTotal > 0 ? Math.round((periodDomainVisits.length / periodTotal) * 100) : 0,
      dailyTrend: Array.from(dayCounts.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, visits]) => ({ date, label: date.slice(5), visits })),
      recentPages: domainVisits.slice(0, 15),
      relatedSessions: sessions.slice(-6).reverse(),
      categoryName: catDef.name,
      categoryColor: catDef.color,
      classification: latestPt
        ? {
            categoryId: domainMeta.categoryId,
            secondaryCategoryId: latestPt.secondaryCategoryId,
            confidence: latestPt.confidence,
            method: latestPt.method,
            matchedSignals: latestPt.matchedSignals,
            reason: latestPt.reason,
            classifiedAt: latestPt.processedAt,
            isManualOverride: latestPt.isManualOverride,
            excludedFromIntelligence: Boolean(catOv?.excludedFromIntelligence),
          }
        : undefined,
      topics: Array.from(topicCounts.values())
        .sort((a, b) => b.count - a.count)
        .map((t) => ({
          ...t,
          important: Boolean(topicCatalogMap.get(t.id)?.important),
          isCustom: Boolean(topicCatalogMap.get(t.id)?.isCustom),
        })),
    };
  }

  async updateDomainCategory(domain: string, categoryId: string): Promise<void> {
    const existing = this.categoryOverrides.get(domain);
    this.categoryOverrides.set(domain, {
      domain,
      categoryId,
      excludedFromIntelligence: existing?.excludedFromIntelligence ?? false,
      isConfirmed: false,
      updatedAt: Date.now(),
    });
  }

  async resetDomainOverride(domain: string): Promise<void> {
    this.categoryOverrides.delete(domain);
  }

  async setDomainIntelligenceExcluded(domain: string, excluded: boolean): Promise<void> {
    const existing = this.categoryOverrides.get(domain);
    this.categoryOverrides.set(domain, {
      domain,
      categoryId: existing?.categoryId ?? 'other',
      excludedFromIntelligence: excluded,
      isConfirmed: existing?.isConfirmed ?? false,
      updatedAt: Date.now(),
    });
  }

  async addCustomTopicForDomain(
    domain: string,
    topicName: string,
    categoryId?: string
  ): Promise<void> {
    const norm = normalizeTopicTerm(topicName, categoryId ?? 'other');
    if (!norm) return;
    const key = `${domain}::add::${norm.id}`;
    this.topicOverrides.set(key, {
      key,
      domain,
      topicId: norm.id,
      topicName: norm.name,
      categoryId: categoryId ?? norm.categoryId,
      action: 'add',
      updatedAt: Date.now(),
    });
    this.topicOverrides.delete(`${domain}::remove::${norm.id}`);
  }

  async removeTopicForDomain(domain: string, topicId: string): Promise<void> {
    const key = `${domain}::remove::${topicId}`;
    this.topicOverrides.set(key, {
      key,
      domain,
      topicId,
      action: 'remove',
      updatedAt: Date.now(),
    });
    this.topicOverrides.delete(`${domain}::add::${topicId}`);
  }

  async renameTopic(domain: string, oldTopicId: string, newTopicName: string): Promise<void> {
    const norm = normalizeTopicTerm(newTopicName, 'other');
    if (!norm) return;
    const scopeDomain = domain || '*';
    const key = `${scopeDomain}::rename::${oldTopicId}`;
    this.topicOverrides.set(key, {
      key,
      domain: scopeDomain,
      topicId: oldTopicId,
      topicName: norm.name,
      categoryId: norm.categoryId,
      action: 'rename',
      updatedAt: Date.now(),
    });
  }

  async toggleTopicImportant(topicId: string, important: boolean): Promise<void> {
    const key = `*::important::${topicId}`;
    if (important) {
      this.topicOverrides.set(key, {
        key,
        domain: '*',
        topicId,
        action: 'important',
        updatedAt: Date.now(),
      });
    } else {
      this.topicOverrides.delete(key);
    }
  }

  async reprocessIntelligence(): Promise<void> {
    // Preview mode recalculates dynamically from overrides on every snapshot read
  }

  private buildPreviewMemoryCatalog(excludedDomains: string[]): {
    allItems: MemoryItem[];
    savedByUrl: Map<string, MemoryItem>;
    importantTopics: Set<string>;
  } {
    this.ensureSeededPreviewMemories();
    const { visits, topicsCatalog } = this.buildPreviewRecords(excludedDomains);
    const catMap = new Map(INITIAL_CATEGORIES.map((c) => [c.id, { name: c.name, color: c.color }]));
    const topicNameMap = new Map(topicsCatalog.map((t) => [t.id, t.name]));
    const importantTopics = new Set(topicsCatalog.filter((t) => t.important).map((t) => t.id));

    const tagsByMemory = new Map<string, MemoryTag[]>();
    for (const rel of this.memoryTagRelations.values()) {
      const tag = this.memoryTags.get(rel.tagId);
      if (!tag) continue;
      const list = tagsByMemory.get(rel.memoryId) ?? [];
      list.push(tag);
      tagsByMemory.set(rel.memoryId, list);
    }

    const savedByUrl = new Map<string, MemoryItem>();
    for (const saved of this.savedMemories.values()) {
      if (saved.deletedAt) continue;
      const item = buildMemoryItemFromSaved(saved, {
        note: this.memoryNotes.get(saved.id) ?? null,
        tags: tagsByMemory.get(saved.id) ?? [],
        categoryMap: catMap,
        topicNameMap,
      });
      savedByUrl.set(saved.normalizedUrl, item);
    }

    const pageAgg = new Map<
      string,
      { latest: Visit; first: number; last: number; count: number; topics: Set<string> }
    >();
    for (const v of visits) {
      const cur = pageAgg.get(v.normalizedUrl);
      if (cur) {
        cur.count += 1;
        cur.first = Math.min(cur.first, v.visitTime);
        if (v.visitTime >= cur.last) {
          cur.last = v.visitTime;
          cur.latest = v;
        }
        for (const tid of v.topicIds ?? []) cur.topics.add(tid);
      } else {
        pageAgg.set(v.normalizedUrl, {
          latest: v,
          first: v.visitTime,
          last: v.visitTime,
          count: 1,
          topics: new Set(v.topicIds ?? []),
        });
      }
    }

    const allItems: MemoryItem[] = [];
    for (const [normUrl, agg] of pageAgg.entries()) {
      const saved = savedByUrl.get(normUrl);
      if (saved) {
        allItems.push({
          ...saved,
          visitCount: Math.max(saved.visitCount, agg.count),
          firstVisitedAt: Math.min(saved.firstVisitedAt, agg.first),
          lastVisitedAt: Math.max(saved.lastVisitedAt, agg.last),
        });
      } else {
        const v = agg.latest;
        const cat = catMap.get(v.categoryId) ?? { name: 'Other', color: '#94A3B8' };
        const tids = Array.from(agg.topics);
        allItems.push({
          id: `page::${normUrl}`,
          normalizedUrl: normUrl,
          url: v.url,
          title: v.title,
          domain: v.domain,
          categoryId: v.categoryId,
          categoryName: cat.name,
          categoryColor: cat.color,
          topicIds: tids,
          topicNames: tids.map(
            (tid) => topicNameMap.get(tid) ?? getTopicDefinitionById(tid)?.name ?? tid
          ),
          firstVisitedAt: agg.first,
          lastVisitedAt: agg.last,
          visitCount: agg.count,
          isSaved: false,
          isPinned: false,
          note: null,
          tags: [],
          collectionIds: [],
        });
      }
    }

    for (const [normUrl, saved] of savedByUrl.entries()) {
      if (!pageAgg.has(normUrl)) {
        allItems.push(saved);
      }
    }

    return { allItems, savedByUrl, importantTopics };
  }

  async queryMemories(query: MemorySearchQuery): Promise<MemorySearchResult> {
    const settings = await this.getSettings();
    const { allItems, savedByUrl } = this.buildPreviewMemoryCatalog(settings.excludedDomains);
    const activeSaved = Array.from(savedByUrl.values());
    const totalSavedCount = activeSaved.length;
    const totalPinnedCount = activeSaved.filter((m) => m.isPinned).length;

    const filtered = applyMemoryFilters(allItems, query);
    const rawSearch = query.search?.trim() ?? '';
    const tokens = normalizeSearchTokens(rawSearch);
    const hasSearch = tokens.length > 0;

    const matched = hasSearch
      ? filtered
          .map((item) => {
            const res = scoreMemoryCandidate(item, rawSearch, tokens);
            return res.score > 0
              ? { ...item, relevanceScore: res.score, matchedFields: res.matchedFields }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
      : filtered;

    const sorted = sortMemoryItems(matched, query.sortBy ?? 'relevance', hasSearch);
    const offset = Math.max(0, query.offset ?? 0);
    const limit = Math.max(1, Math.min(100, query.limit ?? 24));
    const pageSlice = sorted.slice(offset, offset + limit);

    return {
      items: pageSlice,
      totalMatching: sorted.length,
      hasMore: offset + pageSlice.length < sorted.length,
      totalSavedCount,
      totalPinnedCount,
      totalHistoryPagesCount: allItems.length,
    };
  }

  async getMemoryDetail(normalizedUrl: string): Promise<MemoryDetailData | null> {
    const settings = await this.getSettings();
    const { allItems } = this.buildPreviewMemoryCatalog(settings.excludedDomains);
    const item = allItems.find((i) => i.normalizedUrl === normalizedUrl);
    if (!item) return null;

    const relatedMemories = scoreRelatedCandidates(item, allItems, 6);
    const collections = await this.listMemoryCollections();
    return { item, relatedMemories, collections };
  }

  async getMemoryRediscovery(): Promise<MemoryRediscoveryReport> {
    const settings = await this.getSettings();
    const { allItems, importantTopics } = this.buildPreviewMemoryCatalog(settings.excludedDomains);
    return buildRediscoveryFromItems(allItems, importantTopics);
  }

  async listMemoryTags(): Promise<MemoryTagWithCount[]> {
    this.ensureSeededPreviewMemories();
    const counts = new Map<string, number>();
    for (const rel of this.memoryTagRelations.values()) {
      counts.set(rel.tagId, (counts.get(rel.tagId) ?? 0) + 1);
    }
    return Array.from(this.memoryTags.values())
      .map((t) => ({ ...t, usageCount: counts.get(t.id) ?? 0 }))
      .sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name));
  }

  async listMemoryCollections(): Promise<MemoryCollection[]> {
    this.ensureSeededPreviewMemories();
    if (!this.memoryCollections.has(DEFAULT_COLLECTION.id)) {
      this.memoryCollections.set(DEFAULT_COLLECTION.id, { ...DEFAULT_COLLECTION });
    }
    return Array.from(this.memoryCollections.values()).sort((a, b) => a.createdAt - b.createdAt);
  }

  async saveMemory(input: SaveMemoryInput): Promise<MemoryItem> {
    this.ensureSeededPreviewMemories();
    const processed = processAndFilterUrl(input.normalizedUrl || input.url || '', []);
    const canonicalUrl = processed.accepted ? processed.normalizedUrl : input.normalizedUrl;
    const domain = (input.domain || (processed.accepted ? processed.domain : 'unknown'))
      .trim()
      .toLowerCase();
    const cleanTitle = sanitizeTitle(input.title, domain);
    const now = Date.now();

    const existing = Array.from(this.savedMemories.values()).find(
      (m) => m.normalizedUrl === canonicalUrl
    );
    const memoryId =
      existing?.id ?? `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    const record: SavedMemory = {
      id: memoryId,
      visitKey: input.visitKey ?? existing?.visitKey,
      titleSnapshot: cleanTitle || existing?.titleSnapshot || domain,
      normalizedUrl: canonicalUrl,
      url: input.url ?? existing?.url ?? canonicalUrl,
      domain,
      faviconUrl: input.faviconUrl ?? existing?.faviconUrl,
      categoryId: existing?.categoryId ?? input.categoryId ?? 'other',
      topicIds: Array.from(new Set([...(existing?.topicIds ?? []), ...(input.topicIds ?? [])])),
      collectionIds:
        input.collectionIds && input.collectionIds.length > 0
          ? Array.from(new Set(input.collectionIds))
          : existing?.collectionIds?.length
          ? existing.collectionIds
          : ['default'],
      firstVisitedAt: existing
        ? Math.min(existing.firstVisitedAt, input.firstVisitedAt ?? now)
        : input.firstVisitedAt ?? now,
      lastVisitedAt: existing
        ? Math.max(existing.lastVisitedAt, input.lastVisitedAt ?? now)
        : input.lastVisitedAt ?? now,
      visitCount: existing ? Math.max(existing.visitCount, input.visitCount ?? 1) : input.visitCount ?? 1,
      savedAt: existing?.savedAt ?? now,
      updatedAt: now,
      isPinned: input.isPinned ?? existing?.isPinned ?? false,
      deletedAt: null,
    };

    this.savedMemories.set(memoryId, record);

    if (input.noteContent !== undefined) {
      await this.saveMemoryNote(memoryId, input.noteContent);
    }
    if (input.tags?.length) {
      for (const tag of input.tags) {
        await this.addTagToMemory(memoryId, tag);
      }
    }

    this.notifyPreviewListeners();
    const { allItems } = this.buildPreviewMemoryCatalog([]);
    return allItems.find((i) => i.normalizedUrl === canonicalUrl) ?? buildMemoryItemFromSaved(record, {});
  }

  async togglePinMemory(memoryId: string, isPinned: boolean): Promise<void> {
    const existing = this.savedMemories.get(memoryId);
    if (!existing) return;
    this.savedMemories.set(memoryId, { ...existing, isPinned, updatedAt: Date.now() });
    this.notifyPreviewListeners();
  }

  async unsaveMemory(memoryId: string): Promise<void> {
    this.savedMemories.delete(memoryId);
    this.memoryNotes.delete(memoryId);
    for (const [relId, rel] of this.memoryTagRelations.entries()) {
      if (rel.memoryId === memoryId) {
        this.memoryTagRelations.delete(relId);
      }
    }
    this.notifyPreviewListeners();
  }

  async deleteMemoryPermanently(memoryId: string): Promise<void> {
    await this.unsaveMemory(memoryId);
  }

  async saveMemoryNote(memoryId: string, content: string): Promise<void> {
    const trimmed = content.trim();
    if (!trimmed) {
      await this.deleteMemoryNote(memoryId);
      return;
    }
    const existing = this.memoryNotes.get(memoryId);
    const now = Date.now();
    this.memoryNotes.set(memoryId, {
      id: existing?.id ?? `note_${memoryId}`,
      memoryId,
      content: trimmed,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    const mem = this.savedMemories.get(memoryId);
    if (mem) {
      this.savedMemories.set(memoryId, { ...mem, updatedAt: now });
    }
    this.notifyPreviewListeners();
  }

  async deleteMemoryNote(memoryId: string): Promise<void> {
    this.memoryNotes.delete(memoryId);
    const mem = this.savedMemories.get(memoryId);
    if (mem) {
      this.savedMemories.set(memoryId, { ...mem, updatedAt: Date.now() });
    }
    this.notifyPreviewListeners();
  }

  async addTagToMemory(memoryId: string, tagName: string): Promise<void> {
    this.ensureSeededPreviewMemories();
    const label = cleanTagLabel(tagName);
    const normalizedName = normalizeTagName(label);
    if (!normalizedName) return;

    let tag = Array.from(this.memoryTags.values()).find(
      (t) => t.normalizedName === normalizedName
    );
    if (!tag) {
      tag = {
        id: makeTagSlugId(normalizedName),
        name: label,
        normalizedName,
        createdAt: Date.now(),
      };
      this.memoryTags.set(tag.id, tag);
    }

    const relId = `${memoryId}::${tag.id}`;
    if (!this.memoryTagRelations.has(relId)) {
      this.memoryTagRelations.set(relId, {
        id: relId,
        memoryId,
        tagId: tag.id,
        createdAt: Date.now(),
      });
    }
    this.notifyPreviewListeners();
  }

  async removeTagFromMemory(memoryId: string, tagId: string): Promise<void> {
    this.memoryTagRelations.delete(`${memoryId}::${tagId}`);
    this.notifyPreviewListeners();
  }

  async renameMemoryTag(tagId: string, newName: string): Promise<void> {
    const label = cleanTagLabel(newName);
    const normalizedName = normalizeTagName(label);
    if (!normalizedName) return;
    const current = this.memoryTags.get(tagId);
    if (!current) return;

    const conflict = Array.from(this.memoryTags.values()).find(
      (t) => t.normalizedName === normalizedName && t.id !== tagId
    );
    if (conflict) {
      for (const [relId, rel] of Array.from(this.memoryTagRelations.entries())) {
        if (rel.tagId === tagId) {
          this.memoryTagRelations.delete(relId);
          const mergedId = `${rel.memoryId}::${conflict.id}`;
          if (!this.memoryTagRelations.has(mergedId)) {
            this.memoryTagRelations.set(mergedId, {
              id: mergedId,
              memoryId: rel.memoryId,
              tagId: conflict.id,
              createdAt: rel.createdAt,
            });
          }
        }
      }
      this.memoryTags.delete(tagId);
    } else {
      this.memoryTags.set(tagId, { ...current, name: label, normalizedName });
    }
    this.notifyPreviewListeners();
  }

  async deleteUnusedMemoryTag(tagId: string): Promise<boolean> {
    const used = Array.from(this.memoryTagRelations.values()).some((r) => r.tagId === tagId);
    if (used) return false;
    this.memoryTags.delete(tagId);
    this.notifyPreviewListeners();
    return true;
  }

  async createMemoryCollection(name: string, description = ''): Promise<MemoryCollection> {
    this.ensureSeededPreviewMemories();
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Collection name cannot be empty.');
    const existing = Array.from(this.memoryCollections.values()).find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) return existing;

    const now = Date.now();
    const col: MemoryCollection = {
      id: `col_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}_${now.toString(36)}`,
      name: trimmed,
      description: description.trim(),
      createdAt: now,
      updatedAt: now,
    };
    this.memoryCollections.set(col.id, col);
    this.notifyPreviewListeners();
    return col;
  }

  async toggleMemoryCollection(
    memoryId: string,
    collectionId: string,
    assigned: boolean
  ): Promise<void> {
    const current = this.savedMemories.get(memoryId);
    if (!current) return;
    const set = new Set(current.collectionIds ?? ['default']);
    if (assigned) set.add(collectionId);
    else set.delete(collectionId);
    this.savedMemories.set(memoryId, {
      ...current,
      collectionIds: set.size > 0 ? Array.from(set) : ['default'],
      updatedAt: Date.now(),
    });
    this.notifyPreviewListeners();
  }

  async exportMemoriesJson(): Promise<string> {
    this.ensureSeededPreviewMemories();
    const activeMemories = Array.from(this.savedMemories.values()).filter((m) => !m.deletedAt);
    const activeIds = new Set(activeMemories.map((m) => m.id));
    return JSON.stringify(
      {
        version: '0.5.0',
        exportedAt: new Date().toISOString(),
        collections: Array.from(this.memoryCollections.values()),
        savedMemories: activeMemories,
        notes: Array.from(this.memoryNotes.values()).filter((n) => activeIds.has(n.memoryId)),
        tags: Array.from(this.memoryTags.values()),
        tagRelations: Array.from(this.memoryTagRelations.values()).filter((r) =>
          activeIds.has(r.memoryId)
        ),
      },
      null,
      2
    );
  }

  async importMemoriesJson(
    rawJson: string
  ): Promise<{ importedMemories: number; importedTags: number }> {
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawJson);
    } catch {
      throw new Error('Invalid JSON file. Please select a valid LifeTabs memory export.');
    }

    const schema = z.object({
      collections: z.array(z.any()).default([]),
      savedMemories: z.array(z.any()).default([]),
      notes: z.array(z.any()).default([]),
      tags: z.array(z.any()).default([]),
      tagRelations: z.array(z.any()).default([]),
    });
    const parsed = schema.safeParse(parsedRaw);
    if (!parsed.success) {
      throw new Error('JSON file does not match LifeTabs memory archive structure.');
    }

    this.ensureSeededPreviewMemories();
    let importedMemories = 0;
    let importedTags = 0;

    for (const col of parsed.data.collections as MemoryCollection[]) {
      if (col?.id && !this.memoryCollections.has(col.id)) {
        this.memoryCollections.set(col.id, col);
      }
    }
    const tagRemap = new Map<string, string>();
    for (const tag of parsed.data.tags as MemoryTag[]) {
      if (!tag?.id || !tag.normalizedName) continue;
      const existing = Array.from(this.memoryTags.values()).find(
        (t) => t.normalizedName === tag.normalizedName
      );
      if (existing) {
        tagRemap.set(tag.id, existing.id);
      } else {
        this.memoryTags.set(tag.id, tag);
        tagRemap.set(tag.id, tag.id);
        importedTags += 1;
      }
    }
    const memRemap = new Map<string, string>();
    for (const mem of parsed.data.savedMemories as SavedMemory[]) {
      if (!mem?.id || !mem.normalizedUrl) continue;
      const existing = Array.from(this.savedMemories.values()).find(
        (m) => m.normalizedUrl === mem.normalizedUrl
      );
      if (existing) {
        memRemap.set(mem.id, existing.id);
      } else {
        this.savedMemories.set(mem.id, { ...mem, deletedAt: null });
        memRemap.set(mem.id, mem.id);
        importedMemories += 1;
      }
    }
    for (const note of parsed.data.notes as MemoryNote[]) {
      if (!note?.memoryId || !note.content?.trim()) continue;
      const targetId = memRemap.get(note.memoryId) ?? note.memoryId;
      if (!this.memoryNotes.has(targetId)) {
        this.memoryNotes.set(targetId, {
          ...note,
          id: `note_${targetId}`,
          memoryId: targetId,
        });
      }
    }
    for (const rel of parsed.data.tagRelations as MemoryTagRelation[]) {
      if (!rel?.memoryId || !rel.tagId) continue;
      const targetMem = memRemap.get(rel.memoryId) ?? rel.memoryId;
      const targetTag = tagRemap.get(rel.tagId) ?? rel.tagId;
      const relId = `${targetMem}::${targetTag}`;
      if (!this.memoryTagRelations.has(relId)) {
        this.memoryTagRelations.set(relId, {
          id: relId,
          memoryId: targetMem,
          tagId: targetTag,
          createdAt: rel.createdAt ?? Date.now(),
        });
      }
    }

    this.notifyPreviewListeners();
    return { importedMemories, importedTags };
  }

  private buildUniverseSourceRecords(excludedDomains: string[]): UniverseBuildSourceRecords {
    this.ensureSeededPreviewMemories();
    const { visits, topicsCatalog } = this.buildPreviewRecords(excludedDomains);
    const domainMap = this.buildDomainRecordMap(visits);

    return {
      visits,
      domains: Array.from(domainMap.values()),
      categories: INITIAL_CATEGORIES,
      topics: topicsCatalog,
      categoryOverrides: Array.from(this.categoryOverrides.values()),
      topicOverrides: Array.from(this.topicOverrides.values()),
      savedMemories: Array.from(this.savedMemories.values()),
      memoryNotes: Array.from(this.memoryNotes.values()),
      memoryTags: Array.from(this.memoryTags.values()),
      memoryTagRelations: Array.from(this.memoryTagRelations.values()),
      excludedDomains,
    };
  }

  async getUniverseGraph(filter: UniverseGraphFilter): Promise<UniverseGraphData> {
    const settings = await this.getSettings();
    const source = this.buildUniverseSourceRecords(settings.excludedDomains);
    return buildUniverseGraphFromRecords(source, filter);
  }

  async getUniverseNodeDetail(
    nodeId: string,
    filter: UniverseGraphFilter
  ): Promise<UniverseNodeDetail | null> {
    const settings = await this.getSettings();
    const source = this.buildUniverseSourceRecords(settings.excludedDomains);
    return buildUniverseNodeDetailFromRecords(nodeId, source, filter);
  }

  async getJourneyDashboard(period: JourneyProgressPeriod): Promise<JourneyDashboardData> {
    this.ensureSeededPreviewMemories();
    const settings = await this.getSettings();
    const { visits, topicsCatalog } = this.buildPreviewRecords(settings.excludedDomains);

    const firstEval = this.previewUserAchievements.size === 0;
    const result = buildJourneyDashboardFromRecords({
      visits,
      savedMemories: Array.from(this.savedMemories.values()),
      topicsCatalog,
      existingUserAchievements: this.previewUserAchievements,
      settings,
      journeyResetAt: this.previewJourneyResetAt,
      progressPeriod: period,
      preserveExistingUnlocks: !settings.journeyPaused || this.previewUserAchievements.size === 0,
    });

    if (!settings.journeyPaused || this.previewUserAchievements.size === 0) {
      for (const ua of result.userAchievementsToPersist) {
        // Keep one freshly unlocked badge visible in preview until dismissed; mark earlier ones seen
        this.previewUserAchievements.set(ua.achievementId, ua);
      }
      if (firstEval) {
        const unlocked = result.userAchievementsToPersist.filter((u) => u.status === 'unlocked');
        if (unlocked.length > 1) {
          for (let i = 0; i < unlocked.length - 1; i += 1) {
            this.previewUserAchievements.set(unlocked[i].achievementId, {
              ...unlocked[i],
              notificationSeen: true,
            });
          }
          const seenSet = new Set(unlocked.slice(0, -1).map((u) => u.achievementId));
          const updatedAchievements = result.achievements.map((a) =>
            seenSet.has(a.definition.id) ? { ...a, notificationSeen: true } : a
          );
          const { userAchievementsToPersist: _ignored, ...rest } = result;
          return {
            ...rest,
            achievements: updatedAchievements,
            newlyUnlockedAchievements: settings.journeyNotificationsEnabled
              ? updatedAchievements.filter((a) => a.status === 'unlocked' && !a.notificationSeen)
              : [],
          };
        }
      }
    }

    const { userAchievementsToPersist: _ignored, ...dashboard } = result;
    return dashboard;
  }

  async acknowledgeJourneyNotifications(achievementIds: string[]): Promise<void> {
    const now = Date.now();
    for (const id of achievementIds) {
      const existing = this.previewUserAchievements.get(id);
      if (existing) {
        this.previewUserAchievements.set(id, {
          ...existing,
          notificationSeen: true,
          updatedAt: now,
        });
      }
    }
  }

  async resetJourneyStats(): Promise<void> {
    this.previewJourneyResetAt = Date.now() + 1;
    this.previewUserAchievements.clear();
    this.notifyPreviewListeners();
  }

  async getDiscoverDashboard(_forceRefresh = false): Promise<DiscoverDashboardData> {
    this.ensureSeededPreviewMemories();
    const settings = await this.getSettings();
    const mergedPrefs: DiscoveryPreferences = {
      ...this.previewDiscoveryPreferences,
      excludedDomains: Array.from(
        new Set([
          ...this.previewDiscoveryPreferences.excludedDomains,
          ...settings.excludedDomains,
        ])
      ),
    };
    const { visits, pageTopics, topicsCatalog } = this.buildPreviewRecords(
      mergedPrefs.excludedDomains
    );
    const domainMap = this.buildDomainRecordMap(visits);
    const nowMs = Date.now();
    this.previewDiscoverLastGeneratedAt = nowMs;

    const result = buildDiscoverDashboardFromRecords(
      {
        visits,
        pageTopics,
        topicsCatalog,
        domainsCatalog: Array.from(domainMap.values()),
        categories: INITIAL_CATEGORIES,
        categoryOverrides: Array.from(this.categoryOverrides.values()),
        topicOverrides: Array.from(this.topicOverrides.values()),
        savedMemories: Array.from(this.savedMemories.values()),
        milestones: [],
        feedbackRecords: this.previewDiscoveryFeedback,
        existingDiscoveries: Array.from(this.previewDiscoveries.values()),
        preferences: mergedPrefs,
        nowMs,
      },
      { lastGeneratedAt: this.previewDiscoverLastGeneratedAt }
    );

    for (const d of [...result.discoveries, ...result.dismissedDiscoveries]) {
      this.previewDiscoveries.set(d.id, d);
    }
    return result;
  }

  async submitDiscoveryFeedback(
    discoveryId: string,
    feedbackType: DiscoveryFeedbackType
  ): Promise<DiscoverDashboardData> {
    const existing = this.previewDiscoveries.get(discoveryId);
    const nowMs = Date.now();
    if (existing) {
      const updated = applyFeedbackToDiscoveryRecord(existing, feedbackType, nowMs);
      this.previewDiscoveries.set(discoveryId, updated);
      this.previewDiscoveryFeedback.push({
        id: `preview_fb_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        discoveryId,
        discoveryType: existing.type,
        feedbackType,
        topicIds: [...existing.relatedTopicIds],
        categoryIds: [...existing.relatedCategoryIds],
        createdAt: nowMs,
      });
    }
    return this.getDiscoverDashboard(true);
  }

  async markDiscoveriesRead(discoveryIds: string[]): Promise<void> {
    const nowMs = Date.now();
    for (const id of discoveryIds) {
      const existing = this.previewDiscoveries.get(id);
      if (existing && existing.status === 'unread') {
        this.previewDiscoveries.set(id, { ...existing, status: 'read', updatedAt: nowMs });
      }
    }
  }

  async getDiscoveryPreferences(): Promise<DiscoveryPreferences> {
    return { ...this.previewDiscoveryPreferences };
  }

  async updateDiscoveryPreferences(
    partial: Partial<DiscoveryPreferences>
  ): Promise<DiscoveryPreferences> {
    this.previewDiscoveryPreferences = {
      ...this.previewDiscoveryPreferences,
      ...partial,
      id: 'primary',
      updatedAt: Date.now(),
    };
    return { ...this.previewDiscoveryPreferences };
  }

  async clearDiscoveryHistory(): Promise<DiscoverDashboardData> {
    this.previewDiscoveries.clear();
    this.previewDiscoveryFeedback = [];
    return this.getDiscoverDashboard(true);
  }

  private buildPreviewAssistantRecords(settings: ExtensionSettings) {
    this.ensureSeededPreviewMemories();
    const { visits, pageTopics, topicsCatalog } = this.buildPreviewRecords(settings.excludedDomains);
    const domainMap = this.buildDomainRecordMap(visits);
    const { allItems } = this.buildPreviewMemoryCatalog(settings.excludedDomains);
    const topicNameMap = new Map(topicsCatalog.map((t) => [t.id, t.name]));
    const catNameMap = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c.name]));

    const savedSummaries = allItems
      .filter((item) => item.isSaved)
      .map((item) => ({
        domain: item.domain,
        categoryId: item.categoryId,
        categoryName: item.categoryName || (catNameMap.get(item.categoryId) ?? 'Other'),
        topicNames: item.topicIds.map((tid) => topicNameMap.get(tid) ?? tid),
        title: item.title,
        lastVisitedAt: item.lastVisitedAt,
      }));

    return {
      records: {
        visits,
        pageTopics,
        topicsCatalog,
        domainsCatalog: Array.from(domainMap.values()),
        categories: INITIAL_CATEGORIES,
        categoryOverrides: Array.from(this.categoryOverrides.values()),
        topicOverrides: Array.from(this.topicOverrides.values()),
        savedMemories: Array.from(this.savedMemories.values()),
        memoryNotes: Array.from(this.memoryNotes.values()),
        memoryTags: Array.from(this.memoryTags.values()),
        memoryTagRelations: Array.from(this.memoryTagRelations.values()),
        memoryCollections: Array.from(this.memoryCollections.values()),
        extensionSettings: settings,
        assistantSettings: this.previewAssistantSettings,
        nowMs: Date.now(),
      },
      savedSummaries,
    };
  }

  async getAssistantWorkspace(conversationId?: string | null): Promise<AssistantWorkspaceData> {
    const settings = await this.getSettings();
    const { records, savedSummaries } = this.buildPreviewAssistantRecords(settings);
    const conversations = Array.from(this.previewConversations.values()).sort(
      (a, b) => b.lastMessageAt - a.lastMessageAt
    );
    const activeConversationId =
      conversationId && conversations.some((c) => c.id === conversationId)
        ? conversationId
        : conversations[0]?.id ?? null;

    const messages = activeConversationId
      ? [...(this.previewConversationMessages.get(activeConversationId) ?? [])]
      : [];

    const suggestions = generateSuggestedQuestions({
      visits: records.visits,
      topicsCatalog: records.topicsCatalog,
      savedMemories: savedSummaries,
      excludedDomains: settings.excludedDomains,
      dismissedIds: this.previewAssistantSettings.dismissedSuggestionIds,
      nowMs: records.nowMs,
    });

    return {
      conversations,
      activeConversationId,
      messages,
      suggestions,
      settings: {
        ...this.previewAssistantSettings,
        privacyPreferences: { ...this.previewAssistantSettings.privacyPreferences },
      },
      hasAnyHistory: records.visits.length > 0 || savedSummaries.length > 0,
    };
  }

  async createAssistantConversation(title = 'New Conversation'): Promise<Conversation> {
    const now = Date.now();
    const convo: Conversation = {
      id: `conv_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || 'New Conversation',
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      messageCount: 0,
    };
    this.previewConversations.set(convo.id, convo);
    this.previewConversationMessages.set(convo.id, []);
    return convo;
  }

  async renameAssistantConversation(
    conversationId: string,
    title: string
  ): Promise<Conversation | null> {
    const existing = this.previewConversations.get(conversationId);
    if (!existing) return null;
    const trimmed = title.trim().slice(0, 80);
    if (!trimmed) return existing;
    const updated: Conversation = {
      ...existing,
      title: trimmed,
      updatedAt: Date.now(),
    };
    this.previewConversations.set(conversationId, updated);
    return updated;
  }

  async deleteAssistantConversation(conversationId: string): Promise<void> {
    this.previewConversations.delete(conversationId);
    this.previewConversationMessages.delete(conversationId);
  }

  async clearAssistantConversations(): Promise<void> {
    this.previewConversations.clear();
    this.previewConversationMessages.clear();
  }

  async askAssistant(
    question: string,
    conversationId?: string | null
  ): Promise<{
    conversationId: string;
    userMessage: ConversationMessage;
    assistantMessage: ConversationMessage;
  }> {
    const settings = await this.getSettings();
    const { records } = this.buildPreviewAssistantRecords(settings);
    const now = Date.now();

    let convo = conversationId ? this.previewConversations.get(conversationId) : undefined;
    if (!convo) {
      convo = {
        id: conversationId || `conv_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: deriveConversationTitle(question),
        createdAt: now,
        updatedAt: now,
        lastMessageAt: now + 1,
        messageCount: 0,
      };
    } else if (convo.messageCount === 0 && convo.title === 'New Conversation') {
      convo = { ...convo, title: deriveConversationTitle(question) };
    }

    const existingMessages = [...(this.previewConversationMessages.get(convo.id) ?? [])];
    const generated = await askAssistantWithRecords({
      question,
      records,
      priorMessages: existingMessages,
    });

    const userMessage: ConversationMessage = {
      ...generated.userMessage,
      id: `msg_u_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      conversationId: convo.id,
    };
    const assistantMessage: ConversationMessage = {
      ...generated.assistantMessage,
      id: `msg_a_${(now + 1).toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      conversationId: convo.id,
    };

    const nextMessages = [...existingMessages, userMessage, assistantMessage];
    this.previewConversationMessages.set(convo.id, nextMessages);
    this.previewConversations.set(convo.id, {
      ...convo,
      updatedAt: assistantMessage.createdAt,
      lastMessageAt: assistantMessage.createdAt,
      messageCount: nextMessages.length,
    });

    return { conversationId: convo.id, userMessage, assistantMessage };
  }

  async askAssistantStream(
    question: string,
    conversationId?: string | null,
    options?: {
      signal?: AbortSignal;
      onEvent?: (update: AssistantStreamUpdate) => void;
    }
  ): Promise<{
    conversationId: string;
    userMessage: ConversationMessage;
    assistantMessage: ConversationMessage;
  } | null> {
    const settings = await this.getSettings();
    const { records } = this.buildPreviewAssistantRecords(settings);
    const now = Date.now();

    let convo = conversationId ? this.previewConversations.get(conversationId) : undefined;
    if (!convo) {
      convo = {
        id: conversationId || `conv_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: deriveConversationTitle(question),
        createdAt: now,
        updatedAt: now,
        lastMessageAt: now + 1,
        messageCount: 0,
      };
    } else if (convo.messageCount === 0 && convo.title === 'New Conversation') {
      convo = { ...convo, title: deriveConversationTitle(question) };
    }

    const existingMessages = [...(this.previewConversationMessages.get(convo.id) ?? [])];
    const generated = await streamAssistantWithRecords({
      question,
      records,
      priorMessages: existingMessages,
      signal: options?.signal,
      onEvent: options?.onEvent,
    });

    if (!generated) return null;

    const userMessage: ConversationMessage = {
      ...generated.userMessage,
      id: `msg_u_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      conversationId: convo.id,
    };
    const assistantMessage: ConversationMessage = {
      ...generated.assistantMessage,
      id: `msg_a_${(now + 1).toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      conversationId: convo.id,
    };

    const nextMessages = [...existingMessages, userMessage, assistantMessage];
    this.previewConversationMessages.set(convo.id, nextMessages);
    this.previewConversations.set(convo.id, {
      ...convo,
      updatedAt: assistantMessage.createdAt,
      lastMessageAt: assistantMessage.createdAt,
      messageCount: nextMessages.length,
    });

    return { conversationId: convo.id, userMessage, assistantMessage };
  }

  async regenerateAssistantAnswer(conversationId: string): Promise<ConversationMessage | null> {
    const convo = this.previewConversations.get(conversationId);
    const messages = [...(this.previewConversationMessages.get(conversationId) ?? [])];
    if (!convo || messages.length === 0) return null;

    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return null;

    const userQuestion = messages[lastUserIdx].content;
    const priorMessages = messages.slice(0, lastUserIdx);
    const trailingAssistant =
      messages.length - 1 > lastUserIdx && messages[messages.length - 1].role === 'assistant'
        ? messages[messages.length - 1]
        : null;

    const settings = await this.getSettings();
    const { records } = this.buildPreviewAssistantRecords(settings);
    const generated = await askAssistantWithRecords({
      question: userQuestion,
      records,
      priorMessages,
    });

    const replacement: ConversationMessage = {
      ...generated.assistantMessage,
      id: trailingAssistant?.id ?? `msg_a_${Date.now().toString(36)}`,
      conversationId,
      createdAt: trailingAssistant?.createdAt ?? Date.now(),
    };

    const updatedMessages = trailingAssistant
      ? [...messages.slice(0, -1), replacement]
      : [...messages, replacement];
    this.previewConversationMessages.set(conversationId, updatedMessages);
    this.previewConversations.set(conversationId, {
      ...convo,
      updatedAt: Date.now(),
      lastMessageAt: Math.max(convo.lastMessageAt, replacement.createdAt),
      messageCount: updatedMessages.length,
    });
    return replacement;
  }

  async getAssistantSettings(): Promise<AssistantSettings> {
    return {
      ...this.previewAssistantSettings,
      privacyPreferences: { ...this.previewAssistantSettings.privacyPreferences },
    };
  }

  async updateAssistantSettings(partial: Partial<AssistantSettings>): Promise<AssistantSettings> {
    const next: AssistantSettings = {
      ...DEFAULT_ASSISTANT_SETTINGS,
      ...this.previewAssistantSettings,
      ...partial,
      id: 'primary',
      privacyPreferences: {
        ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences,
        ...this.previewAssistantSettings.privacyPreferences,
        ...(partial.privacyPreferences ?? {}),
        excludeSensitiveAndExcludedDomains: true,
      },
      dismissedSuggestionIds:
        partial.dismissedSuggestionIds ?? this.previewAssistantSettings.dismissedSuggestionIds ?? [],
      updatedAt: Date.now(),
    };
    if (!next.cloudAiEnabled) {
      next.mode = 'local';
      next.provider = 'local';
    }
    this.previewAssistantSettings = next;
    return this.getAssistantSettings();
  }

  async dismissAssistantSuggestion(suggestionId: string): Promise<AssistantSettings> {
    const nextIds = Array.from(
      new Set([...(this.previewAssistantSettings.dismissedSuggestionIds ?? []), suggestionId])
    );
    return this.updateAssistantSettings({ dismissedSuggestionIds: nextIds });
  }

  async getActiveTabContext(): Promise<ActiveTabContext | null> {
    return {
      title: 'Building an MCP server using TypeScript',
      url: 'https://github.com/modelcontextprotocol/servers',
      domain: 'github.com',
    };
  }

  async openExtensionPage(page: 'dashboard' | 'options' | 'newtab'): Promise<void> {
    window.dispatchEvent(new CustomEvent('lifetabs:preview-surface', { detail: page }));
  }

  subscribeToUpdates(): () => void {
    return () => {};
  }

  async exportLocalData(): Promise<string> {
    this.ensureSeededPreviewMemories();
    const settings = await this.getSettings();
    const { visits, topicsCatalog } = this.buildPreviewRecords(settings.excludedDomains);
    const domainMap = this.buildDomainRecordMap(visits);
    const { sessions } = groupVisitsIntoSessions(visits, settings.sessionGapMinutes);
    return JSON.stringify(
      {
        version: '1.0.0',
        mode: 'preview-sample-export',
        exportedAt: new Date().toISOString(),
        settings,
        topics: topicsCatalog,
        categoryOverrides: Array.from(this.categoryOverrides.values()),
        topicOverrides: Array.from(this.topicOverrides.values()),
        domains: Array.from(domainMap.values()),
        sessions,
        visits,
        savedMemories: Array.from(this.savedMemories.values()),
        memoryNotes: Array.from(this.memoryNotes.values()),
        memoryTags: Array.from(this.memoryTags.values()),
        memoryTagRelations: Array.from(this.memoryTagRelations.values()),
        memoryCollections: Array.from(this.memoryCollections.values()),
        discoveries: Array.from(this.previewDiscoveries.values()),
        discoveryFeedback: this.previewDiscoveryFeedback,
        discoveryPreferences: this.previewDiscoveryPreferences,
        conversations: Array.from(this.previewConversations.values()),
        conversationMessages: Array.from(this.previewConversationMessages.values()).flat(),
        assistantSettings: this.previewAssistantSettings,
      },
      null,
      2
    );
  }

  async validateBackupImport(json: string): Promise<BackupValidationResult> {
    return validateLifeTabsBackup(json);
  }

  async importLocalData(json: string, mode: BackupImportMode): Promise<BackupImportResult> {
    const parsed = parseAndNormalizeBackup(json);
    if (!parsed.validation.valid) {
      throw new Error(parsed.validation.errors.join(' '));
    }

    this.clearedInSession = false;
    this.ensureSeededPreviewMemories();

    if (mode === 'replace') {
      this.replaceSeedWithImported = true;
      this.importedVisits = [];
      this.categoryOverrides.clear();
      this.topicOverrides.clear();
      this.savedMemories.clear();
      this.memoryNotes.clear();
      this.memoryTags.clear();
      this.memoryTagRelations.clear();
      this.memoryCollections.clear();
      this.memoryCollections.set(DEFAULT_COLLECTION.id, {
        ...DEFAULT_COLLECTION,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      this.previewUserAchievements.clear();
      this.previewDiscoveries.clear();
      this.previewDiscoveryFeedback = [];
      this.previewConversations.clear();
      this.previewConversationMessages.clear();
    }

    // Collections
    let importedCollections = 0;
    const colIdMap = new Map<string, string>();
    for (const c of this.memoryCollections.values()) {
      colIdMap.set(c.id, c.id);
    }
    for (const col of parsed.memoryCollections) {
      const existingByName = Array.from(this.memoryCollections.values()).find(
        (c) => c.name.toLowerCase() === col.name.toLowerCase() || c.id === col.id
      );
      if (existingByName) {
        colIdMap.set(col.id, existingByName.id);
      } else {
        this.memoryCollections.set(col.id, col);
        colIdMap.set(col.id, col.id);
        importedCollections += 1;
      }
    }

    // Tags
    let importedTags = 0;
    const tagIdRemap = new Map<string, string>();
    for (const tag of parsed.memoryTags) {
      const existing = Array.from(this.memoryTags.values()).find(
        (t) => t.normalizedName === tag.normalizedName
      );
      if (existing) {
        tagIdRemap.set(tag.id, existing.id);
      } else {
        this.memoryTags.set(tag.id, tag);
        tagIdRemap.set(tag.id, tag.id);
        importedTags += 1;
      }
    }

    // Visits
    const existingVisitKeys = new Set(this.importedVisits.map((v) => v.visitKey));
    let importedVisits = 0;
    for (const v of parsed.visits) {
      if (!existingVisitKeys.has(v.visitKey)) {
        existingVisitKeys.add(v.visitKey);
        this.importedVisits.push(v);
        importedVisits += 1;
      }
    }

    for (const ov of parsed.categoryOverrides) {
      this.categoryOverrides.set(ov.domain, ov);
    }
    for (const tov of parsed.topicOverrides) {
      this.topicOverrides.set(tov.key, tov);
    }

    // Saved memories
    let importedMemories = 0;
    const memIdRemap = new Map<string, string>();
    for (const mem of parsed.savedMemories) {
      const existing = Array.from(this.savedMemories.values()).find(
        (m) => m.normalizedUrl === mem.normalizedUrl
      );
      const mappedCols = Array.from(
        new Set(mem.collectionIds.map((cid) => colIdMap.get(cid) ?? cid))
      );
      if (existing) {
        memIdRemap.set(mem.id, existing.id);
        this.savedMemories.set(existing.id, {
          ...existing,
          isPinned: existing.isPinned || mem.isPinned,
          deletedAt: existing.deletedAt === null ? null : mem.deletedAt ?? null,
          collectionIds: Array.from(new Set([...existing.collectionIds, ...mappedCols])),
          updatedAt: Math.max(existing.updatedAt, mem.updatedAt),
        });
      } else {
        memIdRemap.set(mem.id, mem.id);
        this.savedMemories.set(mem.id, {
          ...mem,
          collectionIds: mappedCols.length > 0 ? mappedCols : ['default'],
        });
        importedMemories += 1;
      }
    }

    let importedNotes = 0;
    for (const note of parsed.memoryNotes) {
      const targetMemId = memIdRemap.get(note.memoryId) ?? note.memoryId;
      if (!this.memoryNotes.has(targetMemId)) {
        this.memoryNotes.set(targetMemId, { ...note, memoryId: targetMemId });
        importedNotes += 1;
      }
    }

    for (const rel of parsed.memoryTagRelations) {
      const targetMemId = memIdRemap.get(rel.memoryId) ?? rel.memoryId;
      const targetTagId = tagIdRemap.get(rel.tagId) ?? rel.tagId;
      const relId = `${targetMemId}::${targetTagId}`;
      this.memoryTagRelations.set(relId, {
        id: relId,
        memoryId: targetMemId,
        tagId: targetTagId,
        createdAt: rel.createdAt,
      });
    }

    for (const d of parsed.discoveries) {
      this.previewDiscoveries.set(d.id, d);
    }
    if (parsed.discoveryFeedback.length > 0) {
      this.previewDiscoveryFeedback = [
        ...this.previewDiscoveryFeedback,
        ...parsed.discoveryFeedback,
      ];
    }
    if (parsed.discoveryPreferences) {
      this.previewDiscoveryPreferences = parsed.discoveryPreferences;
    }

    let importedConversations = 0;
    for (const c of parsed.conversations) {
      if (!this.previewConversations.has(c.id)) {
        importedConversations += 1;
      }
      this.previewConversations.set(c.id, c);
    }
    for (const msg of parsed.conversationMessages) {
      const arr = this.previewConversationMessages.get(msg.conversationId) ?? [];
      if (!arr.some((m) => m.id === msg.id)) {
        arr.push(msg);
        arr.sort((a, b) => a.createdAt - b.createdAt);
        this.previewConversationMessages.set(msg.conversationId, arr);
      }
    }
    if (parsed.assistantSettings) {
      this.previewAssistantSettings = parsed.assistantSettings;
    }
    if (parsed.settings) {
      const cur = await this.getSettings();
      await this.updateSettings(
        mode === 'replace'
          ? { ...parsed.settings, consentGranted: true }
          : {
              excludedDomains: Array.from(
                new Set([...cur.excludedDomains, ...parsed.settings.excludedDomains])
              ),
            }
      );
    }

    this.notifyPreviewListeners();
    return {
      mode,
      importedVisits,
      importedDomains: parsed.domains.length,
      importedMemories,
      importedNotes,
      importedTags,
      importedCollections,
      importedConversations,
      skippedUnsafeCount: parsed.validation.skippedUnsafeCount,
    };
  }

  async clearLocalData(): Promise<void> {
    this.clearedInSession = true;
    this.seededMemoriesInitialized = false;
    this.importedVisits = [];
    this.replaceSeedWithImported = false;
    this.previewJourneyResetAt = 0;
    this.categoryOverrides.clear();
    this.topicOverrides.clear();
    this.savedMemories.clear();
    this.memoryNotes.clear();
    this.memoryTags.clear();
    this.memoryTagRelations.clear();
    this.memoryCollections.clear();
    this.previewUserAchievements.clear();
    this.previewDiscoveries.clear();
    this.previewDiscoveryFeedback = [];
    this.previewConversations.clear();
    this.previewConversationMessages.clear();
    this.previewAssistantSettings = {
      ...DEFAULT_ASSISTANT_SETTINGS,
      privacyPreferences: { ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences },
    };
  }
}
