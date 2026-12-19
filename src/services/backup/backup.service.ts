import { z } from 'zod';
import {
  DEFAULT_ASSISTANT_SETTINGS,
  DEFAULT_COLLECTION,
  DEFAULT_DISCOVERY_PREFERENCES,
  DEFAULT_SETTINGS,
  db,
  ensureSeededCategories,
  ensureSeededCollections,
} from '../../db/schema';
import {
  ExtensionSettingsSchema,
  type AssistantSettings,
  type BrowsingSession,
  type CategoryOverrideRecord,
  type Conversation,
  type ConversationMessage,
  type Discovery,
  type DiscoveryFeedback,
  type DiscoveryPreferences,
  type Domain,
  type ExplorationDay,
  type ExtensionSettings,
  type JourneyEvent,
  type JourneyMilestone,
  type MemoryCollection,
  type MemoryNote,
  type MemoryTag,
  type MemoryTagRelation,
  type SavedMemory,
  type Topic,
  type TopicOverrideRecord,
  type UserAchievement,
  type Visit,
} from '../../types/lifetabs';
import { isSafeHttpUrl } from '../../utils/url';
import { invalidateMemorySearchCache } from '../memory/memory-search.service';
import { processAndFilterUrl, sanitizeTitle } from '../privacy/urlProcessor';

export type BackupImportMode = 'merge' | 'replace';

export interface BackupSummaryCounts {
  visits: number;
  domains: number;
  sessions: number;
  topics: number;
  savedMemories: number;
  memoryNotes: number;
  memoryTags: number;
  memoryCollections: number;
  discoveries: number;
  conversations: number;
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  version: string;
  exportedAt: string | null;
  sourceMode: string | null;
  skippedUnsafeCount: number;
  summary: BackupSummaryCounts;
}

export interface BackupImportResult {
  mode: BackupImportMode;
  importedVisits: number;
  importedDomains: number;
  importedMemories: number;
  importedNotes: number;
  importedTags: number;
  importedCollections: number;
  importedConversations: number;
  skippedUnsafeCount: number;
}

const VisitBackupSchema = z
  .object({
    visitKey: z.string().min(1).max(600).optional(),
    chromeVisitId: z.string().max(120).optional(),
    url: z.string().min(1).max(4096),
    normalizedUrl: z.string().min(1).max(4096).optional(),
    domain: z.string().min(1).max(255).optional(),
    title: z.string().max(512).optional(),
    visitTime: z.number().finite(),
    transitionType: z.string().max(64).optional(),
    categoryId: z.string().max(64).optional(),
    topicIds: z.array(z.string().max(120)).optional(),
    sessionId: z.string().max(120).optional(),
    isExcluded: z.boolean().optional(),
    classificationConfidence: z.number().finite().min(0).max(1).optional(),
    classificationMethod: z
      .enum([
        'manual_override',
        'confirmed_history',
        'domain_and_title',
        'domain_rule',
        'title_keyword',
        'fallback',
      ])
      .optional(),
    classificationReason: z.string().max(400).optional(),
    secondaryCategoryId: z.string().max(64).optional(),
    isManualCategory: z.boolean().optional(),
    isImported: z.boolean().optional(),
  })
  .passthrough();

const DomainBackupSchema = z
  .object({
    id: z.string().min(1).max(255).optional(),
    domain: z.string().min(1).max(255),
    displayName: z.string().max(255).optional(),
    faviconUrl: z.string().max(2048).optional(),
    categoryId: z.string().max(64).optional(),
    firstVisitedAt: z.number().finite().optional(),
    lastVisitedAt: z.number().finite().optional(),
    visitCount: z.number().int().min(0).optional(),
  })
  .passthrough();

const SavedMemoryBackupSchema = z
  .object({
    id: z.string().min(1).max(200).optional(),
    visitKey: z.string().max(600).optional(),
    titleSnapshot: z.string().max(512).optional(),
    title: z.string().max(512).optional(),
    normalizedUrl: z.string().min(1).max(4096).optional(),
    url: z.string().min(1).max(4096),
    domain: z.string().max(255).optional(),
    faviconUrl: z.string().max(2048).optional(),
    categoryId: z.string().max(64).optional(),
    topicIds: z.array(z.string().max(120)).optional(),
    collectionIds: z.array(z.string().max(120)).optional(),
    firstVisitedAt: z.number().finite().optional(),
    lastVisitedAt: z.number().finite().optional(),
    visitCount: z.number().int().min(1).optional(),
    savedAt: z.number().finite().optional(),
    updatedAt: z.number().finite().optional(),
    isPinned: z.boolean().optional(),
    deletedAt: z.number().finite().nullable().optional(),
  })
  .passthrough();

const MemoryNoteBackupSchema = z
  .object({
    id: z.string().min(1).max(200),
    memoryId: z.string().min(1).max(200),
    content: z.string().max(20000),
    createdAt: z.number().finite().optional(),
    updatedAt: z.number().finite().optional(),
  })
  .passthrough();

const MemoryTagBackupSchema = z
  .object({
    id: z.string().min(1).max(160),
    name: z.string().min(1).max(80),
    normalizedName: z.string().min(1).max(80).optional(),
    color: z.string().max(32).optional(),
    createdAt: z.number().finite().optional(),
  })
  .passthrough();

const MemoryTagRelationBackupSchema = z
  .object({
    id: z.string().min(1).max(320).optional(),
    memoryId: z.string().min(1).max(200),
    tagId: z.string().min(1).max(160),
    createdAt: z.number().finite().optional(),
  })
  .passthrough();

const MemoryCollectionBackupSchema = z
  .object({
    id: z.string().min(1).max(160),
    name: z.string().min(1).max(120),
    description: z.string().max(500).optional(),
    createdAt: z.number().finite().optional(),
    updatedAt: z.number().finite().optional(),
  })
  .passthrough();

const TopicBackupSchema = z
  .object({
    id: z.string().min(1).max(120),
    slug: z.string().max(120).optional(),
    name: z.string().min(1).max(120),
    categoryId: z.string().max(64).optional(),
    parentTopicId: z.string().max(120).optional(),
    keywords: z.array(z.string().max(120)).optional(),
    visitCount: z.number().int().min(0).optional(),
    important: z.boolean().optional(),
    isCustom: z.boolean().optional(),
    firstSeenAt: z.number().finite().optional(),
    lastSeenAt: z.number().finite().optional(),
  })
  .passthrough();

const SessionBackupSchema = z
  .object({
    id: z.string().min(1).max(160),
    startTime: z.number().finite(),
    endTime: z.number().finite(),
    visitCount: z.number().int().min(0),
    domains: z.array(z.string().max(255)),
    primaryCategory: z.string().max(64),
  })
  .passthrough();

const CategoryOverrideBackupSchema = z
  .object({
    domain: z.string().min(1).max(255),
    categoryId: z.string().min(1).max(64),
    excludedFromIntelligence: z.boolean(),
    isConfirmed: z.boolean(),
    updatedAt: z.number().finite(),
  })
  .passthrough();

const TopicOverrideBackupSchema = z
  .object({
    key: z.string().min(1).max(320),
    domain: z.string().min(1).max(255),
    topicId: z.string().min(1).max(120),
    topicName: z.string().max(120).optional(),
    categoryId: z.string().max(64).optional(),
    action: z.enum(['add', 'remove', 'rename', 'important']),
    updatedAt: z.number().finite(),
  })
  .passthrough();

export const LifeTabsBackupArchiveSchema = z
  .object({
    version: z.string().max(32).optional(),
    mode: z.string().max(64).optional(),
    exportedAt: z.string().max(64).optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
    visits: z.array(VisitBackupSchema).optional(),
    domains: z.array(DomainBackupSchema).optional(),
    sessions: z.array(SessionBackupSchema).optional(),
    topics: z.array(TopicBackupSchema).optional(),
    categoryOverrides: z.array(CategoryOverrideBackupSchema).optional(),
    topicOverrides: z.array(TopicOverrideBackupSchema).optional(),
    savedMemories: z.array(SavedMemoryBackupSchema).optional(),
    memoryNotes: z.array(MemoryNoteBackupSchema).optional(),
    memoryTags: z.array(MemoryTagBackupSchema).optional(),
    memoryTagRelations: z.array(MemoryTagRelationBackupSchema).optional(),
    memoryCollections: z.array(MemoryCollectionBackupSchema).optional(),
    userAchievements: z.array(z.record(z.string(), z.unknown())).optional(),
    journeyMilestones: z.array(z.record(z.string(), z.unknown())).optional(),
    journeyEvents: z.array(z.record(z.string(), z.unknown())).optional(),
    explorationDays: z.array(z.record(z.string(), z.unknown())).optional(),
    discoveries: z.array(z.record(z.string(), z.unknown())).optional(),
    discoveryFeedback: z.array(z.record(z.string(), z.unknown())).optional(),
    discoveryPreferences: z.union([z.array(z.record(z.string(), z.unknown())), z.record(z.string(), z.unknown())]).optional(),
    conversations: z.array(z.record(z.string(), z.unknown())).optional(),
    conversationMessages: z.array(z.record(z.string(), z.unknown())).optional(),
    assistantSettings: z.union([z.array(z.record(z.string(), z.unknown())), z.record(z.string(), z.unknown())]).optional(),
  })
  .passthrough();

const RECOGNIZED_BACKUP_KEYS = [
  'settings',
  'visits',
  'domains',
  'sessions',
  'topics',
  'categoryOverrides',
  'topicOverrides',
  'savedMemories',
  'memoryNotes',
  'memoryTags',
  'memoryTagRelations',
  'memoryCollections',
  'userAchievements',
  'journeyMilestones',
  'journeyEvents',
  'explorationDays',
  'discoveries',
  'discoveryFeedback',
  'discoveryPreferences',
  'conversations',
  'conversationMessages',
  'assistantSettings',
] as const;

export interface ParsedNormalizedBackup {
  validation: BackupValidationResult;
  settings: ExtensionSettings | null;
  visits: Visit[];
  domains: Domain[];
  sessions: BrowsingSession[];
  topics: Topic[];
  categoryOverrides: CategoryOverrideRecord[];
  topicOverrides: TopicOverrideRecord[];
  savedMemories: SavedMemory[];
  memoryNotes: MemoryNote[];
  memoryTags: MemoryTag[];
  memoryTagRelations: MemoryTagRelation[];
  memoryCollections: MemoryCollection[];
  userAchievements: UserAchievement[];
  journeyMilestones: JourneyMilestone[];
  journeyEvents: JourneyEvent[];
  explorationDays: ExplorationDay[];
  discoveries: Discovery[];
  discoveryFeedback: DiscoveryFeedback[];
  discoveryPreferences: DiscoveryPreferences | null;
  conversations: Conversation[];
  conversationMessages: ConversationMessage[];
  assistantSettings: AssistantSettings | null;
}

const EMPTY_SUMMARY: BackupSummaryCounts = {
  visits: 0,
  domains: 0,
  sessions: 0,
  topics: 0,
  savedMemories: 0,
  memoryNotes: 0,
  memoryTags: 0,
  memoryCollections: 0,
  discoveries: 0,
  conversations: 0,
};

export function parseAndNormalizeBackup(rawJson: string): ParsedNormalizedBackup {
  const emptyFail = (errors: string[]): ParsedNormalizedBackup => ({
    validation: {
      valid: false,
      errors,
      warnings: [],
      version: 'unknown',
      exportedAt: null,
      sourceMode: null,
      skippedUnsafeCount: 0,
      summary: { ...EMPTY_SUMMARY },
    },
    settings: null,
    visits: [],
    domains: [],
    sessions: [],
    topics: [],
    categoryOverrides: [],
    topicOverrides: [],
    savedMemories: [],
    memoryNotes: [],
    memoryTags: [],
    memoryTagRelations: [],
    memoryCollections: [],
    userAchievements: [],
    journeyMilestones: [],
    journeyEvents: [],
    explorationDays: [],
    discoveries: [],
    discoveryFeedback: [],
    discoveryPreferences: null,
    conversations: [],
    conversationMessages: [],
    assistantSettings: null,
  });

  if (!rawJson || !rawJson.trim()) {
    return emptyFail(['Backup file is empty.']);
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return emptyFail(['Invalid JSON file. Could not parse backup contents.']);
  }

  if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
    return emptyFail(['Backup JSON must be an object exported from LifeTabs.']);
  }

  const obj = parsedRaw as Record<string, unknown>;
  const hasAnyRecognizedKey = RECOGNIZED_BACKUP_KEYS.some((key) => key in obj);
  if (!hasAnyRecognizedKey) {
    return emptyFail([
      'Unrecognized archive format. Expected a LifeTabs backup JSON file containing visits, memories, or settings.',
    ]);
  }

  const schemaResult = LifeTabsBackupArchiveSchema.safeParse(obj);
  if (!schemaResult.success) {
    const errors = schemaResult.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'archive'}: ${issue.message}`);
    return emptyFail(errors);
  }

  const data = schemaResult.data;
  const warnings: string[] = [];
  let skippedUnsafeCount = 0;

  let normalizedSettings: ExtensionSettings | null = null;
  if (data.settings) {
    const settingsParsed = ExtensionSettingsSchema.partial().safeParse(data.settings);
    if (settingsParsed.success) {
      normalizedSettings = {
        ...DEFAULT_SETTINGS,
        ...settingsParsed.data,
      };
    } else {
      warnings.push('Settings contained unrecognized fields and were normalized to defaults.');
      normalizedSettings = { ...DEFAULT_SETTINGS };
    }
  }

  const excludedDomains = normalizedSettings?.excludedDomains ?? DEFAULT_SETTINGS.excludedDomains;

  // Sanitize & normalize visits
  const visits: Visit[] = [];
  const seenVisitKeys = new Set<string>();
  for (const rawVisit of data.visits ?? []) {
    if (!isSafeHttpUrl(rawVisit.url)) {
      skippedUnsafeCount += 1;
      continue;
    }
    const processed = processAndFilterUrl(rawVisit.url, excludedDomains);
    if (!processed.accepted) {
      skippedUnsafeCount += 1;
      continue;
    }
    const normalizedUrl =
      rawVisit.normalizedUrl && isSafeHttpUrl(rawVisit.normalizedUrl)
        ? processed.normalizedUrl
        : processed.normalizedUrl;
    const visitKey =
      rawVisit.visitKey?.trim() || `${normalizedUrl}::${Math.floor(rawVisit.visitTime / 1000)}`;
    if (seenVisitKeys.has(visitKey)) continue;
    seenVisitKeys.add(visitKey);

    visits.push({
      visitKey,
      chromeVisitId: rawVisit.chromeVisitId,
      url: rawVisit.url,
      normalizedUrl,
      domain: processed.domain,
      title: sanitizeTitle(rawVisit.title, processed.domain),
      visitTime: rawVisit.visitTime,
      transitionType: rawVisit.transitionType ?? 'link',
      categoryId: rawVisit.categoryId ?? 'other',
      topicIds: Array.isArray(rawVisit.topicIds) ? rawVisit.topicIds : [],
      sessionId: rawVisit.sessionId,
      isExcluded: Boolean(rawVisit.isExcluded),
      classificationConfidence: rawVisit.classificationConfidence,
      classificationMethod: rawVisit.classificationMethod,
      classificationReason: rawVisit.classificationReason,
      secondaryCategoryId: rawVisit.secondaryCategoryId,
      isManualCategory: rawVisit.isManualCategory,
      isImported: rawVisit.isImported,
    });
  }

  // Sanitize & deduplicate domains
  const domainMap = new Map<string, Domain>();
  for (const rawDom of data.domains ?? []) {
    const cleanDomain = rawDom.domain.trim().toLowerCase().replace(/^www\./, '');
    if (!cleanDomain) continue;
    const check = processAndFilterUrl(`https://${cleanDomain}/`, excludedDomains);
    if (!check.accepted) {
      skippedUnsafeCount += 1;
      continue;
    }
    domainMap.set(cleanDomain, {
      id: rawDom.id ?? cleanDomain,
      domain: cleanDomain,
      displayName: rawDom.displayName?.trim() || cleanDomain,
      faviconUrl:
        rawDom.faviconUrl && isSafeHttpUrl(rawDom.faviconUrl) ? rawDom.faviconUrl : undefined,
      categoryId: rawDom.categoryId ?? 'other',
      firstVisitedAt: rawDom.firstVisitedAt ?? Date.now(),
      lastVisitedAt: rawDom.lastVisitedAt ?? Date.now(),
      visitCount: rawDom.visitCount ?? 1,
    });
  }
  for (const visit of visits) {
    if (!domainMap.has(visit.domain)) {
      domainMap.set(visit.domain, {
        id: visit.domain,
        domain: visit.domain,
        displayName: visit.domain,
        categoryId: visit.categoryId || 'other',
        firstVisitedAt: visit.visitTime,
        lastVisitedAt: visit.visitTime,
        visitCount: 1,
      });
    }
  }
  const domains = Array.from(domainMap.values());

  // Sanitize & deduplicate saved memories
  const savedMemories: SavedMemory[] = [];
  const seenMemoryUrls = new Set<string>();
  const now = Date.now();
  for (const rawMem of data.savedMemories ?? []) {
    if (!isSafeHttpUrl(rawMem.url)) {
      skippedUnsafeCount += 1;
      continue;
    }
    const processed = processAndFilterUrl(rawMem.url, excludedDomains);
    if (!processed.accepted) {
      skippedUnsafeCount += 1;
      continue;
    }
    if (seenMemoryUrls.has(processed.normalizedUrl)) continue;
    seenMemoryUrls.add(processed.normalizedUrl);

    const memoryId =
      rawMem.id?.trim() ||
      `mem_imp_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const savedAt = rawMem.savedAt ?? now;
    savedMemories.push({
      id: memoryId,
      visitKey: rawMem.visitKey,
      titleSnapshot: sanitizeTitle(rawMem.titleSnapshot ?? rawMem.title, processed.domain),
      normalizedUrl: processed.normalizedUrl,
      url: rawMem.url,
      domain: processed.domain,
      faviconUrl:
        rawMem.faviconUrl && isSafeHttpUrl(rawMem.faviconUrl) ? rawMem.faviconUrl : undefined,
      categoryId: rawMem.categoryId ?? 'other',
      topicIds: Array.isArray(rawMem.topicIds) ? rawMem.topicIds : [],
      collectionIds:
        Array.isArray(rawMem.collectionIds) && rawMem.collectionIds.length > 0
          ? rawMem.collectionIds
          : ['default'],
      firstVisitedAt: rawMem.firstVisitedAt ?? savedAt,
      lastVisitedAt: rawMem.lastVisitedAt ?? savedAt,
      visitCount: rawMem.visitCount ?? 1,
      savedAt,
      updatedAt: rawMem.updatedAt ?? savedAt,
      isPinned: Boolean(rawMem.isPinned),
      deletedAt: rawMem.deletedAt ?? null,
    });
  }

  const validMemoryIds = new Set(savedMemories.map((m) => m.id));
  const memoryNotes: MemoryNote[] = (data.memoryNotes ?? [])
    .filter((n) => n.content.trim().length > 0 && (validMemoryIds.size === 0 || validMemoryIds.has(n.memoryId)))
    .map((n) => ({
      id: n.id,
      memoryId: n.memoryId,
      content: n.content,
      createdAt: n.createdAt ?? now,
      updatedAt: n.updatedAt ?? now,
    }));

  const memoryTags: MemoryTag[] = (data.memoryTags ?? []).map((t) => ({
    id: t.id,
    name: t.name.trim(),
    normalizedName: (t.normalizedName ?? t.name).trim().toLowerCase(),
    color: t.color,
    createdAt: t.createdAt ?? now,
  }));

  const memoryTagRelations: MemoryTagRelation[] = (data.memoryTagRelations ?? []).map((r) => ({
    id: r.id ?? `${r.memoryId}::${r.tagId}`,
    memoryId: r.memoryId,
    tagId: r.tagId,
    createdAt: r.createdAt ?? now,
  }));

  const memoryCollections: MemoryCollection[] = (data.memoryCollections ?? []).map((c) => ({
    id: c.id,
    name: c.name.trim(),
    description: c.description ?? '',
    createdAt: c.createdAt ?? now,
    updatedAt: c.updatedAt ?? now,
  }));

  const topics: Topic[] = (data.topics ?? []).map((t) => ({
    id: t.id,
    slug: t.slug ?? t.id,
    name: t.name,
    categoryId: t.categoryId ?? 'other',
    parentTopicId: t.parentTopicId,
    keywords: Array.isArray(t.keywords) ? t.keywords : [],
    visitCount: t.visitCount ?? 0,
    important: Boolean(t.important),
    isCustom: Boolean(t.isCustom),
    firstSeenAt: t.firstSeenAt,
    lastSeenAt: t.lastSeenAt,
  }));

  const sessions: BrowsingSession[] = (data.sessions ?? []).map((s) => ({
    id: s.id,
    startTime: s.startTime,
    endTime: s.endTime,
    visitCount: s.visitCount,
    domains: s.domains,
    primaryCategory: s.primaryCategory,
  }));

  const categoryOverrides: CategoryOverrideRecord[] = (data.categoryOverrides ?? []).map((c) => ({
    domain: c.domain.toLowerCase(),
    categoryId: c.categoryId,
    excludedFromIntelligence: c.excludedFromIntelligence,
    isConfirmed: c.isConfirmed,
    updatedAt: c.updatedAt,
  }));

  const topicOverrides: TopicOverrideRecord[] = (data.topicOverrides ?? []).map((t) => ({
    key: t.key,
    domain: t.domain.toLowerCase(),
    topicId: t.topicId,
    topicName: t.topicName,
    categoryId: t.categoryId,
    action: t.action,
    updatedAt: t.updatedAt,
  }));

  const rawDiscPrefs = Array.isArray(data.discoveryPreferences)
    ? data.discoveryPreferences[0]
    : data.discoveryPreferences;
  const discoveryPreferences: DiscoveryPreferences | null = rawDiscPrefs
    ? {
        ...DEFAULT_DISCOVERY_PREFERENCES,
        ...(rawDiscPrefs as Partial<DiscoveryPreferences>),
        id: 'primary',
      }
    : null;

  const rawAssistantSettings = Array.isArray(data.assistantSettings)
    ? data.assistantSettings[0]
    : data.assistantSettings;
  const assistantSettings: AssistantSettings | null = rawAssistantSettings
    ? {
        ...DEFAULT_ASSISTANT_SETTINGS,
        ...(rawAssistantSettings as Partial<AssistantSettings>),
        id: 'primary',
        privacyPreferences: {
          ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences,
          ...((rawAssistantSettings as Partial<AssistantSettings>).privacyPreferences ?? {}),
          excludeSensitiveAndExcludedDomains: true,
        },
      }
    : null;

  const conversations = (data.conversations ?? []) as unknown as Conversation[];
  const conversationMessages = (data.conversationMessages ?? []) as unknown as ConversationMessage[];
  const discoveries = (data.discoveries ?? []) as unknown as Discovery[];
  const discoveryFeedback = (data.discoveryFeedback ?? []) as unknown as DiscoveryFeedback[];
  const userAchievements = (data.userAchievements ?? []) as unknown as UserAchievement[];
  const journeyMilestones = (data.journeyMilestones ?? []) as unknown as JourneyMilestone[];
  const journeyEvents = (data.journeyEvents ?? []) as unknown as JourneyEvent[];
  const explorationDays = (data.explorationDays ?? []) as unknown as ExplorationDay[];

  if (skippedUnsafeCount > 0) {
    warnings.push(
      `${skippedUnsafeCount} URL(s) with non-HTTP protocols or excluded/sensitive domains were automatically filtered.`
    );
  }

  return {
    validation: {
      valid: true,
      errors: [],
      warnings,
      version: data.version ?? 'legacy',
      exportedAt: data.exportedAt ?? null,
      sourceMode: data.mode ?? null,
      skippedUnsafeCount,
      summary: {
        visits: visits.length,
        domains: domains.length,
        sessions: sessions.length,
        topics: topics.length,
        savedMemories: savedMemories.length,
        memoryNotes: memoryNotes.length,
        memoryTags: memoryTags.length,
        memoryCollections: memoryCollections.length,
        discoveries: discoveries.length,
        conversations: conversations.length,
      },
    },
    settings: normalizedSettings,
    visits,
    domains,
    sessions,
    topics,
    categoryOverrides,
    topicOverrides,
    savedMemories,
    memoryNotes,
    memoryTags,
    memoryTagRelations,
    memoryCollections,
    userAchievements,
    journeyMilestones,
    journeyEvents,
    explorationDays,
    discoveries,
    discoveryFeedback,
    discoveryPreferences,
    conversations,
    conversationMessages,
    assistantSettings,
  };
}

export function validateLifeTabsBackup(rawJson: string): BackupValidationResult {
  return parseAndNormalizeBackup(rawJson).validation;
}

export async function importLifeTabsBackupToDB(
  rawJson: string,
  mode: BackupImportMode = 'merge'
): Promise<{
  result: BackupImportResult;
  settings: ExtensionSettings | null;
}> {
  const parsed = parseAndNormalizeBackup(rawJson);
  if (!parsed.validation.valid) {
    throw new Error(parsed.validation.errors.join(' '));
  }

  await ensureSeededCategories();
  await ensureSeededCollections();

  let importedVisits = 0;
  let importedDomains = 0;
  let importedMemories = 0;
  let importedNotes = 0;
  let importedTags = 0;
  let importedCollections = 0;
  let importedConversations = 0;

  await db.transaction(
    'rw',
    [
      db.visits,
      db.domains,
      db.sessions,
      db.dailyStats,
      db.topics,
      db.categoryOverrides,
      db.topicOverrides,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
      db.memoryCollections,
      db.userAchievements,
      db.journeyMilestones,
      db.journeyEvents,
      db.explorationDays,
      db.discoveries,
      db.discoveryFeedback,
      db.discoveryPreferences,
      db.conversations,
      db.conversationMessages,
      db.assistantSettings,
      db.pageTopics,
      db.intelligenceMetadata,
      db.journeyMetadata,
      db.discoveryRunMetadata,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.visits.clear(),
          db.domains.clear(),
          db.sessions.clear(),
          db.dailyStats.clear(),
          db.topics.clear(),
          db.categoryOverrides.clear(),
          db.topicOverrides.clear(),
          db.savedMemories.clear(),
          db.memoryNotes.clear(),
          db.memoryTags.clear(),
          db.memoryTagRelations.clear(),
          db.memoryCollections.clear(),
          db.userAchievements.clear(),
          db.journeyMilestones.clear(),
          db.journeyEvents.clear(),
          db.explorationDays.clear(),
          db.discoveries.clear(),
          db.discoveryFeedback.clear(),
          db.discoveryPreferences.clear(),
          db.conversations.clear(),
          db.conversationMessages.clear(),
          db.assistantSettings.clear(),
          db.pageTopics.clear(),
          db.intelligenceMetadata.clear(),
          db.journeyMetadata.clear(),
          db.discoveryRunMetadata.clear(),
        ]);
        await db.memoryCollections.put({
          ...DEFAULT_COLLECTION,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      // Collections (dedupe by id or name)
      const existingCollections = await db.memoryCollections.toArray();
      const colIdMap = new Map(existingCollections.map((c) => [c.id, c.id]));
      const colNameMap = new Map(existingCollections.map((c) => [c.name.toLowerCase(), c.id]));
      const collectionsToPut: MemoryCollection[] = [];
      for (const col of parsed.memoryCollections) {
        const matchId = colIdMap.get(col.id) ?? colNameMap.get(col.name.toLowerCase());
        if (matchId) {
          colIdMap.set(col.id, matchId);
          continue;
        }
        colIdMap.set(col.id, col.id);
        colNameMap.set(col.name.toLowerCase(), col.id);
        collectionsToPut.push(col);
      }
      if (collectionsToPut.length > 0) {
        await db.memoryCollections.bulkPut(collectionsToPut);
        importedCollections = collectionsToPut.length;
      }

      // Tags (dedupe by normalizedName)
      const existingTags = await db.memoryTags.toArray();
      const tagByNorm = new Map(existingTags.map((t) => [t.normalizedName, t]));
      const tagIdRemap = new Map<string, string>();
      const tagsToPut: MemoryTag[] = [];
      for (const tag of parsed.memoryTags) {
        const existing = tagByNorm.get(tag.normalizedName);
        if (existing) {
          tagIdRemap.set(tag.id, existing.id);
        } else {
          tagByNorm.set(tag.normalizedName, tag);
          tagIdRemap.set(tag.id, tag.id);
          tagsToPut.push(tag);
        }
      }
      if (tagsToPut.length > 0) {
        await db.memoryTags.bulkPut(tagsToPut);
        importedTags = tagsToPut.length;
      }

      // Visits (dedupe by visitKey)
      if (parsed.visits.length > 0) {
        const existingKeys = new Set<string>(
          mode === 'replace'
            ? []
            : ((await db.visits.orderBy('visitKey').keys()) as string[])
        );
        const newVisits = parsed.visits.filter((v) => !existingKeys.has(v.visitKey));
        if (newVisits.length > 0) {
          await db.visits.bulkAdd(newVisits);
          importedVisits = newVisits.length;
        }
      }

      // Domains (merge stats or add new)
      if (parsed.domains.length > 0) {
        const existingDomains = await db.domains.toArray();
        const existingDomMap = new Map(existingDomains.map((d) => [d.domain, d]));
        const domainsToPut: Domain[] = [];
        for (const dom of parsed.domains) {
          const prev = existingDomMap.get(dom.domain);
          if (!prev) {
            domainsToPut.push(dom);
            importedDomains += 1;
          } else {
            domainsToPut.push({
              ...prev,
              firstVisitedAt: Math.min(prev.firstVisitedAt, dom.firstVisitedAt),
              lastVisitedAt: Math.max(prev.lastVisitedAt, dom.lastVisitedAt),
              visitCount: Math.max(prev.visitCount, dom.visitCount),
            });
          }
        }
        if (domainsToPut.length > 0) {
          await db.domains.bulkPut(domainsToPut);
        }
      }

      // Saved Memories (dedupe by normalizedUrl, map collectionIds, remap memoryId for notes/tags)
      const existingMemories = await db.savedMemories.toArray();
      const memByUrl = new Map(existingMemories.map((m) => [m.normalizedUrl, m]));
      const memIdRemap = new Map<string, string>();
      const memsToPut: SavedMemory[] = [];
      for (const mem of parsed.savedMemories) {
        const mappedCollections = Array.from(
          new Set(mem.collectionIds.map((cid) => colIdMap.get(cid) ?? cid))
        );
        const existing = memByUrl.get(mem.normalizedUrl);
        if (existing) {
          memIdRemap.set(mem.id, existing.id);
          memsToPut.push({
            ...existing,
            isPinned: existing.isPinned || mem.isPinned,
            deletedAt: existing.deletedAt === null ? null : mem.deletedAt ?? null,
            collectionIds: Array.from(new Set([...existing.collectionIds, ...mappedCollections])),
            updatedAt: Math.max(existing.updatedAt, mem.updatedAt),
          });
        } else {
          memIdRemap.set(mem.id, mem.id);
          memsToPut.push({
            ...mem,
            collectionIds: mappedCollections.length > 0 ? mappedCollections : ['default'],
          });
          importedMemories += 1;
        }
      }
      if (memsToPut.length > 0) {
        await db.savedMemories.bulkPut(memsToPut);
      }

      // Notes (dedupe by target memoryId)
      if (parsed.memoryNotes.length > 0) {
        const existingNotes = await db.memoryNotes.toArray();
        const existingNotesByMem = new Set(existingNotes.map((n) => n.memoryId));
        const notesToPut: MemoryNote[] = [];
        for (const note of parsed.memoryNotes) {
          const targetMemId = memIdRemap.get(note.memoryId) ?? note.memoryId;
          if (!existingNotesByMem.has(targetMemId)) {
            existingNotesByMem.add(targetMemId);
            notesToPut.push({
              ...note,
              memoryId: targetMemId,
            });
            importedNotes += 1;
          }
        }
        if (notesToPut.length > 0) {
          await db.memoryNotes.bulkPut(notesToPut);
        }
      }

      // Tag relations
      if (parsed.memoryTagRelations.length > 0) {
        const relsToPut: MemoryTagRelation[] = [];
        for (const rel of parsed.memoryTagRelations) {
          const targetMemId = memIdRemap.get(rel.memoryId) ?? rel.memoryId;
          const targetTagId = tagIdRemap.get(rel.tagId) ?? rel.tagId;
          relsToPut.push({
            id: `${targetMemId}::${targetTagId}`,
            memoryId: targetMemId,
            tagId: targetTagId,
            createdAt: rel.createdAt,
          });
        }
        if (relsToPut.length > 0) {
          await db.memoryTagRelations.bulkPut(relsToPut);
        }
      }

      // Supporting tables
      if (parsed.sessions.length > 0) {
        await db.sessions.bulkPut(parsed.sessions);
      }
      if (parsed.topics.length > 0) {
        await db.topics.bulkPut(parsed.topics);
      }
      if (parsed.categoryOverrides.length > 0) {
        await db.categoryOverrides.bulkPut(parsed.categoryOverrides);
      }
      if (parsed.topicOverrides.length > 0) {
        await db.topicOverrides.bulkPut(parsed.topicOverrides);
      }
      if (parsed.userAchievements.length > 0) {
        await db.userAchievements.bulkPut(parsed.userAchievements);
      }
      if (parsed.journeyMilestones.length > 0) {
        await db.journeyMilestones.bulkPut(parsed.journeyMilestones);
      }
      if (parsed.journeyEvents.length > 0) {
        await db.journeyEvents.bulkPut(parsed.journeyEvents);
      }
      if (parsed.explorationDays.length > 0) {
        await db.explorationDays.bulkPut(parsed.explorationDays);
      }
      if (parsed.discoveries.length > 0) {
        await db.discoveries.bulkPut(parsed.discoveries);
      }
      if (parsed.discoveryFeedback.length > 0) {
        await db.discoveryFeedback.bulkPut(parsed.discoveryFeedback);
      }
      if (parsed.discoveryPreferences) {
        await db.discoveryPreferences.put(parsed.discoveryPreferences);
      }
      if (parsed.conversations.length > 0) {
        await db.conversations.bulkPut(parsed.conversations);
        importedConversations = parsed.conversations.length;
      }
      if (parsed.conversationMessages.length > 0) {
        await db.conversationMessages.bulkPut(parsed.conversationMessages);
      }
      if (parsed.assistantSettings) {
        await db.assistantSettings.put(parsed.assistantSettings);
      }
    }
  );

  invalidateMemorySearchCache();

  return {
    result: {
      mode,
      importedVisits,
      importedDomains,
      importedMemories,
      importedNotes,
      importedTags,
      importedCollections,
      importedConversations,
      skippedUnsafeCount: parsed.validation.skippedUnsafeCount,
    },
    settings: parsed.settings,
  };
}
