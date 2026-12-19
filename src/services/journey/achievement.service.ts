import { ACHIEVEMENT_CATALOG } from './achievement-rules.service';
import type {
  AchievementDefinition,
  AchievementViewItem,
  ExplorationDay,
  SavedMemory,
  StreakSummary,
  UserAchievement,
  Visit,
} from './journey.types';
import { filterEligibleJourneyVisits } from './streak.service';

export interface AchievementSignals {
  topicsExploredCount: number;
  categoryDiversityCount: number;
  savedMemoriesCount: number;
  pinnedMemoriesCount: number;
  longestStreak: number;
  currentStreak: number;
  deepTopicMaxPages: number;
  focusDaysCount: number;
  crossTopicLinksCount: number;
  multiDomainTopicsCount: number;
}

export function computeAchievementSignals(options: {
  visits: Visit[];
  savedMemories: SavedMemory[];
  explorationDays: ExplorationDay[];
  streak: StreakSummary;
  excludedDomains: string[];
  includeImportedInJourney: boolean;
  importedCutoffTimestamp?: number;
  journeyResetAt?: number;
}): AchievementSignals {
  const excludedSet = new Set(options.excludedDomains.map((d) => d.trim().toLowerCase()));
  const { eligible } = filterEligibleJourneyVisits(options.visits, {
    excludedDomains: options.excludedDomains,
    includeImported: options.includeImportedInJourney,
    importedCutoffTimestamp: options.importedCutoffTimestamp,
    journeyResetAt: options.journeyResetAt,
  });

  const activeMemories = options.savedMemories.filter((m) => {
    if (m.deletedAt) return false;
    if (excludedSet.has(m.domain.toLowerCase())) return false;
    if (options.journeyResetAt && options.journeyResetAt > 0 && m.savedAt < options.journeyResetAt) {
      return false;
    }
    return true;
  });

  const uniqueTopics = new Set<string>();
  const uniqueCategories = new Set<string>();
  const topicPages = new Map<string, Set<string>>();
  const topicDomains = new Map<string, Set<string>>();
  const coOccurrencePairs = new Set<string>();

  for (const v of eligible) {
    if (v.categoryId && v.categoryId !== 'other') {
      uniqueCategories.add(v.categoryId);
    }

    const tids = Array.from(new Set(v.topicIds ?? []));
    for (const tid of tids) {
      uniqueTopics.add(tid);

      let pages = topicPages.get(tid);
      if (!pages) {
        pages = new Set();
        topicPages.set(tid, pages);
      }
      pages.add(v.normalizedUrl);

      let domains = topicDomains.get(tid);
      if (!domains) {
        domains = new Set();
        topicDomains.set(tid, domains);
      }
      domains.add(v.domain);
    }

    for (let i = 0; i < tids.length; i += 1) {
      for (let j = i + 1; j < tids.length; j += 1) {
        const pair = tids[i] < tids[j] ? `${tids[i]}::${tids[j]}` : `${tids[j]}::${tids[i]}`;
        coOccurrencePairs.add(pair);
      }
    }
  }

  for (const mem of activeMemories) {
    if (mem.categoryId && mem.categoryId !== 'other') {
      uniqueCategories.add(mem.categoryId);
    }
    for (const tid of mem.topicIds ?? []) {
      uniqueTopics.add(tid);

      let pages = topicPages.get(tid);
      if (!pages) {
        pages = new Set();
        topicPages.set(tid, pages);
      }
      pages.add(mem.normalizedUrl);

      let domains = topicDomains.get(tid);
      if (!domains) {
        domains = new Set();
        topicDomains.set(tid, domains);
      }
      domains.add(mem.domain);
    }
  }

  let deepTopicMaxPages = 0;
  for (const set of topicPages.values()) {
    if (set.size > deepTopicMaxPages) {
      deepTopicMaxPages = set.size;
    }
  }

  let multiDomainTopicsCount = 0;
  for (const set of topicDomains.values()) {
    if (set.size >= 2) {
      multiDomainTopicsCount += 1;
    }
  }

  const focusDaysCount = options.explorationDays.filter(
    (d) => d.qualifyingActivity && d.uniqueTopicsCount >= 2 && d.meaningfulPagesCount >= 3
  ).length;

  return {
    topicsExploredCount: uniqueTopics.size,
    categoryDiversityCount: uniqueCategories.size,
    savedMemoriesCount: activeMemories.length,
    pinnedMemoriesCount: activeMemories.filter((m) => m.isPinned).length,
    longestStreak: options.streak.longestStreak,
    currentStreak: options.streak.currentStreak,
    deepTopicMaxPages,
    focusDaysCount,
    crossTopicLinksCount: coOccurrencePairs.size,
    multiDomainTopicsCount,
  };
}

function resolveProgressForRule(
  ruleType: AchievementDefinition['ruleType'],
  signals: AchievementSignals
): number {
  switch (ruleType) {
    case 'topics_explored':
      return signals.topicsExploredCount;
    case 'category_diversity':
      return signals.categoryDiversityCount;
    case 'saved_memories':
      return signals.savedMemoriesCount;
    case 'pinned_memories':
      return signals.pinnedMemoriesCount;
    case 'longest_streak':
      return signals.longestStreak;
    case 'current_streak':
      return signals.currentStreak;
    case 'deep_topic_visits':
      return signals.deepTopicMaxPages;
    case 'focus_days':
      return signals.focusDaysCount;
    case 'cross_topic_links':
      return signals.crossTopicLinksCount;
    case 'multi_domain_topics':
      return signals.multiDomainTopicsCount;
    default:
      return 0;
  }
}

export function evaluateAchievements(options: {
  signals: AchievementSignals;
  existingRecords: Map<string, UserAchievement>;
  definitions?: AchievementDefinition[];
  preserveExistingUnlocks?: boolean;
  nowMs?: number;
}): {
  userAchievements: UserAchievement[];
  viewItems: AchievementViewItem[];
  newlyUnlocked: AchievementViewItem[];
} {
  const definitions = options.definitions ?? ACHIEVEMENT_CATALOG;
  const nowMs = options.nowMs ?? Date.now();
  const preserveExisting = options.preserveExistingUnlocks ?? true;

  const userAchievements: UserAchievement[] = [];
  const viewItems: AchievementViewItem[] = [];
  const newlyUnlocked: AchievementViewItem[] = [];

  for (const def of definitions) {
    const prev = options.existingRecords.get(def.id);
    const rawProgress = Math.max(0, resolveProgressForRule(def.ruleType, options.signals));
    const progress = Math.min(rawProgress, def.threshold);

    const wasUnlocked = preserveExisting && prev?.status === 'unlocked' && prev.unlockedAt !== null;
    const isNowUnlocked = wasUnlocked || rawProgress >= def.threshold;

    const status: UserAchievement['status'] = isNowUnlocked
      ? 'unlocked'
      : progress > 0
      ? 'in_progress'
      : 'locked';

    const unlockedAt = isNowUnlocked ? (prev?.unlockedAt ?? nowMs) : null;
    const notificationSeen = isNowUnlocked ? Boolean(prev?.notificationSeen) : false;

    const record: UserAchievement = {
      id: def.id,
      achievementId: def.id,
      progress: isNowUnlocked ? def.threshold : progress,
      target: def.threshold,
      status,
      unlockedAt,
      notificationSeen,
      updatedAt: nowMs,
    };

    const percent =
      def.threshold > 0
        ? Math.min(100, Math.round((record.progress / def.threshold) * 100))
        : 100;

    const viewItem: AchievementViewItem = {
      definition: def,
      progress: record.progress,
      target: record.target,
      percent,
      status,
      unlockedAt,
      notificationSeen,
    };

    userAchievements.push(record);
    viewItems.push(viewItem);

    if (status === 'unlocked' && !notificationSeen) {
      newlyUnlocked.push(viewItem);
    }
  }

  return { userAchievements, viewItems, newlyUnlocked };
}
