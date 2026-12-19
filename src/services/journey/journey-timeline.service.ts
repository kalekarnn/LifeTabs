import { toLocalDateKey } from '../../utils/url';
import type {
  AchievementViewItem,
  JourneyEvent,
  JourneyMilestone,
  SavedMemory,
  Topic,
  Visit,
} from './journey.types';
import { diffLocalDays, filterEligibleJourneyVisits } from './streak.service';

const RETURN_GAP_DAYS = 14;

export function buildJourneyTimelineEvents(options: {
  visits: Visit[];
  savedMemories: SavedMemory[];
  topicsCatalog: Topic[];
  categoryNames: Map<string, string>;
  milestones: JourneyMilestone[];
  achievements: AchievementViewItem[];
  excludedDomains: string[];
  includeImportedInJourney: boolean;
  importedCutoffTimestamp?: number;
  journeyResetAt?: number;
  nowMs?: number;
}): JourneyEvent[] {
  const nowMs = options.nowMs ?? Date.now();
  const excludedSet = new Set(options.excludedDomains.map((d) => d.trim().toLowerCase()));
  const topicNameMap = new Map(options.topicsCatalog.map((t) => [t.id, t.name]));

  const { eligible } = filterEligibleJourneyVisits(options.visits, {
    excludedDomains: options.excludedDomains,
    includeImported: options.includeImportedInJourney,
    importedCutoffTimestamp: options.importedCutoffTimestamp,
    journeyResetAt: options.journeyResetAt,
  });

  const sortedVisits = [...eligible].sort((a, b) => a.visitTime - b.visitTime);
  const activeMemories = options.savedMemories
    .filter((m) => {
      if (m.deletedAt) return false;
      if (excludedSet.has(m.domain.toLowerCase())) return false;
      if (
        options.journeyResetAt &&
        options.journeyResetAt > 0 &&
        m.savedAt < options.journeyResetAt
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.savedAt - b.savedAt);

  const eventsMap = new Map<string, JourneyEvent>();
  const firstTopicSeen = new Map<string, { time: number; dateKey: string }>();
  const lastTopicSeenDate = new Map<string, string>();
  const firstCategorySeen = new Set<string>();

  for (const v of sortedVisits) {
    const dateKey = toLocalDateKey(v.visitTime);

    if (v.categoryId && v.categoryId !== 'other' && !firstCategorySeen.has(v.categoryId)) {
      firstCategorySeen.add(v.categoryId);
      const catLabel = options.categoryNames.get(v.categoryId) ?? v.categoryId;
      const id = `category_first::${v.categoryId}`;
      eventsMap.set(id, {
        id,
        eventType: 'new_category',
        title: `Explored ${catLabel}`,
        description: `First visited a page in the ${catLabel} category (${v.domain}).`,
        eventDate: dateKey,
        eventTimestamp: v.visitTime,
        relatedEntityId: v.categoryId,
        relatedEntityLabel: catLabel,
        supportingEvidence: v.domain,
        createdAt: nowMs,
      });
    }

    for (const tid of v.topicIds ?? []) {
      const topicLabel = topicNameMap.get(tid) ?? tid;
      const first = firstTopicSeen.get(tid);

      if (!first) {
        firstTopicSeen.set(tid, { time: v.visitTime, dateKey });
        lastTopicSeenDate.set(tid, dateKey);
        const id = `topic_first::${tid}`;
        eventsMap.set(id, {
          id,
          eventType: 'first_topic',
          title: `Discovered ${topicLabel}`,
          description: `First explored ${topicLabel} via ${v.domain}.`,
          eventDate: dateKey,
          eventTimestamp: v.visitTime,
          relatedEntityId: tid,
          relatedEntityLabel: topicLabel,
          supportingEvidence: v.title,
          createdAt: nowMs,
        });
      } else {
        const prevDate = lastTopicSeenDate.get(tid);
        if (prevDate) {
          const gap = diffLocalDays(dateKey, prevDate);
          if (gap >= RETURN_GAP_DAYS) {
            const monthBucket = dateKey.slice(0, 7);
            const id = `topic_return::${tid}::${monthBucket}`;
            if (!eventsMap.has(id)) {
              eventsMap.set(id, {
                id,
                eventType: 'topic_return',
                title: `Returned to ${topicLabel}`,
                description: `Revisited ${topicLabel} after a ${gap}-day pause.`,
                eventDate: dateKey,
                eventTimestamp: v.visitTime,
                relatedEntityId: tid,
                relatedEntityLabel: topicLabel,
                supportingEvidence: `${gap} days since previous reading`,
                createdAt: nowMs,
              });
            }
          }
        }
        lastTopicSeenDate.set(tid, dateKey);
      }
    }
  }

  if (activeMemories.length > 0) {
    const first = activeMemories[0];
    const dateKey = toLocalDateKey(first.savedAt);
    eventsMap.set('memory_first', {
      id: 'memory_first',
      eventType: 'first_memory',
      title: 'Saved First Memory',
      description: `Added "${first.titleSnapshot}" to My Memory.`,
      eventDate: dateKey,
      eventTimestamp: first.savedAt,
      relatedEntityId: first.id,
      relatedEntityLabel: first.titleSnapshot,
      supportingEvidence: first.domain,
      createdAt: nowMs,
    });
  }

  for (const m of options.milestones) {
    const id = `milestone::${m.id}`;
    eventsMap.set(id, {
      id,
      eventType: 'milestone_reached',
      title: m.title,
      description: m.description,
      eventDate: m.dateKey,
      eventTimestamp: m.achievedAt,
      relatedEntityId: m.id,
      relatedEntityLabel: m.title,
      supportingEvidence: Object.entries(m.supportingMetrics)
        .map(([k, val]) => `${k}: ${val}`)
        .join(' · '),
      createdAt: nowMs,
    });
  }

  for (const ach of options.achievements) {
    if (ach.status === 'unlocked' && ach.unlockedAt) {
      const id = `achievement::${ach.definition.id}`;
      eventsMap.set(id, {
        id,
        eventType: 'achievement_unlocked',
        title: `Unlocked "${ach.definition.title}"`,
        description: ach.definition.description,
        eventDate: toLocalDateKey(ach.unlockedAt),
        eventTimestamp: ach.unlockedAt,
        relatedEntityId: ach.definition.id,
        relatedEntityLabel: ach.definition.title,
        supportingEvidence: ach.definition.conditionText,
        createdAt: nowMs,
      });
    }
  }

  return Array.from(eventsMap.values()).sort(
    (a, b) => b.eventTimestamp - a.eventTimestamp || a.id.localeCompare(b.id)
  );
}
