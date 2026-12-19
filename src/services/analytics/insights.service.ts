import type { InterestAnalysisReport } from '../intelligence/intelligence.types';
import type {
  CategoryBreakdownItem,
  DailyStats,
  DateRangeBounds,
  StructuredInsight,
  TopWebsiteItem,
  Visit,
} from './analytics.types';

export interface InsightsEngineInput {
  visits: Visit[];
  previousVisitsCount: number;
  topDomains: TopWebsiteItem[];
  newDomainsCount: number;
  categoryBreakdown: CategoryBreakdownItem[];
  dailyStats: DailyStats[];
  bounds: DateRangeBounds;
  intelligence?: InterestAnalysisReport;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseWeekday(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return WEEKDAYS[new Date(y, m - 1, d).getDay()] ?? dateKey;
}

function calibrateConfidence(evidenceCount: number): 'high' | 'medium' | 'low' {
  if (evidenceCount >= 6) return 'high';
  if (evidenceCount >= 3) return 'medium';
  return 'low';
}

/**
 * Deterministic local insights engine (Phase 3 + Phase 4 Intelligence).
 * Every insight is strictly grounded in stored records, carries a calibrated evidence level,
 * enforces minimum thresholds, and deduplicates by insight ID.
 */
export function generateStructuredInsights(input: InsightsEngineInput): StructuredInsight[] {
  const {
    visits,
    topDomains,
    newDomainsCount,
    categoryBreakdown,
    dailyStats,
    bounds,
    intelligence,
  } = input;

  if (visits.length < 3) {
    return [];
  }

  const now = Date.now();
  const periodText = bounds.label.toLowerCase();
  const candidates: StructuredInsight[] = [];

  // 1. Most explored topic (Phase 4)
  const topTopic = intelligence?.topTopics[0];
  if (topTopic && topTopic.visitCount >= 3) {
    candidates.push({
      id: 'topic-most-explored',
      type: 'exploration',
      title: `${topTopic.name} was your most explored topic (${bounds.label})`,
      description: `Recorded across ${topTopic.visitCount} visits spanning ${topTopic.uniqueDomains} ${
        topTopic.uniqueDomains === 1 ? 'website' : 'websites'
      }.`,
      supportingMetrics: {
        topic: topTopic.name,
        visits: topTopic.visitCount,
        websites: topTopic.uniqueDomains,
      },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 96,
      confidence: calibrateConfidence(topTopic.visitCount),
      evidenceScore: topTopic.visitCount,
    });
  }

  // 2. Topic gaining momentum (Phase 4 emerging interest)
  const emergingTopic = intelligence?.emergingInterests[0];
  if (emergingTopic && emergingTopic.visitCount >= 3) {
    candidates.push({
      id: 'topic-emerging-momentum',
      type: 'emerging_interest',
      title: `Your interest in ${emergingTopic.name} has increased recently`,
      description:
        emergingTopic.previousVisitCount > 0
          ? `${emergingTopic.visitCount} visits in ${periodText} compared with ${emergingTopic.previousVisitCount} in ${bounds.comparisonLabel} (${emergingTopic.trendLabel}).`
          : `${emergingTopic.visitCount} visits recorded across ${emergingTopic.uniqueDomains} websites in ${periodText}.`,
      supportingMetrics: {
        topic: emergingTopic.name,
        current: emergingTopic.visitCount,
        previous: emergingTopic.previousVisitCount,
      },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 94,
      confidence: calibrateConfidence(emergingTopic.visitCount),
      evidenceScore: emergingTopic.visitCount,
    });
  }

  // 3. Repeatedly revisited topic (Phase 4 recurring interest)
  const recurringTopic = intelligence?.recurringInterests.find(
    (t) => t.id !== emergingTopic?.id && t.visitCount >= 3
  );
  if (recurringTopic) {
    candidates.push({
      id: 'topic-recurring-interest',
      type: 'revisit',
      title: `You have repeatedly explored ${recurringTopic.name} (${bounds.label})`,
      description: `Appeared in ${recurringTopic.visitCount} visits across ${recurringTopic.activeDays} ${
        recurringTopic.activeDays === 1 ? 'day' : 'days'
      } and ${recurringTopic.uniqueDomains} ${
        recurringTopic.uniqueDomains === 1 ? 'website' : 'websites'
      }.`,
      supportingMetrics: {
        topic: recurringTopic.name,
        visits: recurringTopic.visitCount,
        activeDays: recurringTopic.activeDays,
      },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 91,
      confidence: calibrateConfidence(recurringTopic.visitCount),
      evidenceScore: recurringTopic.visitCount,
    });
  }

  // 4. Frequently explored topic combination (Phase 4)
  const topPair = intelligence?.relatedTopicPairs[0];
  if (topPair && topPair.coOccurrenceCount >= 2) {
    candidates.push({
      id: 'topic-pair-combination',
      type: 'topic_combination',
      title: `${topPair.sourceName} and ${topPair.targetName} frequently appeared together`,
      description: `Observed together across ${topPair.coOccurrenceCount} page visits during ${periodText}.`,
      supportingMetrics: {
        pair: `${topPair.sourceName} + ${topPair.targetName}`,
        coOccurrences: topPair.coOccurrenceCount,
      },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 87,
      confidence: calibrateConfidence(topPair.coOccurrenceCount + 2),
      evidenceScore: topPair.coOccurrenceCount,
    });
  }

  // 5. Category trend
  const topCat = categoryBreakdown[0];
  if (topCat && topCat.visits >= 3) {
    candidates.push({
      id: 'category-leader',
      type: 'category_trend',
      title: `${topCat.name} accounted for ${topCat.percentage}% of your browsing`,
      description: `${topCat.visits} of ${visits.length} visits matched ${topCat.name.toLowerCase()} rules in ${periodText}.`,
      supportingMetrics: {
        category: topCat.name,
        visits: topCat.visits,
        percentage: topCat.percentage,
      },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 92,
      confidence: calibrateConfidence(topCat.visits),
      evidenceScore: topCat.visits,
    });
  }

  // 6. Revisit top domain
  const topSite = topDomains[0];
  if (topSite && topSite.visitCount >= 3) {
    candidates.push({
      id: 'revisit-top-domain',
      type: 'revisit',
      title: `You returned to ${topSite.domain} ${topSite.visitCount} times`,
      description: `${topSite.displayName} represented ${topSite.percentage}% of recorded visits during ${periodText}.`,
      supportingMetrics: {
        domain: topSite.domain,
        visits: topSite.visitCount,
        sharePct: topSite.percentage,
      },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 89,
      confidence: calibrateConfidence(topSite.visitCount),
      evidenceScore: topSite.visitCount,
    });
  }

  // 7. Discovery insight (new domains or newly discovered topics)
  const discoveredTopicCount = intelligence?.discoveredTopics.length ?? 0;
  if (discoveredTopicCount >= 2) {
    candidates.push({
      id: 'discovery-new-topics',
      type: 'discovery',
      title: `${discoveredTopicCount} new topics appeared in ${periodText}`,
      description: `Included ${intelligence!.discoveredTopics
        .slice(0, 3)
        .map((t) => t.name)
        .join(', ')}.`,
      supportingMetrics: { newTopics: discoveredTopicCount, period: bounds.label },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 84,
      confidence: calibrateConfidence(discoveredTopicCount + 1),
      evidenceScore: discoveredTopicCount,
    });
  } else if (newDomainsCount >= 2) {
    candidates.push({
      id: 'discovery-new-domains',
      type: 'discovery',
      title: `You visited ${newDomainsCount} new ${
        newDomainsCount === 1 ? 'website' : 'websites'
      } (${bounds.label})`,
      description: `These domains had their earliest recorded visit during ${periodText}.`,
      supportingMetrics: { newDomains: newDomainsCount, period: bounds.label },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 83,
      confidence: calibrateConfidence(newDomainsCount + 1),
      evidenceScore: newDomainsCount,
    });
  }

  // 8. Emerging category growth
  if (bounds.hasComparison) {
    const growing = categoryBreakdown.find(
      (c) => c.previousVisits >= 1 && c.visits >= c.previousVisits + 2 && (c.trendPercent ?? 0) >= 25
    );
    if (growing) {
      candidates.push({
        id: 'emerging-category-interest',
        type: 'emerging_interest',
        title: `${growing.name} visits increased ${growing.trendLabel} vs ${bounds.comparisonLabel}`,
        description: `Recorded ${growing.visits} visits compared with ${growing.previousVisits} in ${bounds.comparisonLabel}.`,
        supportingMetrics: {
          category: growing.name,
          current: growing.visits,
          previous: growing.previousVisits,
        },
        timePeriod: bounds.label,
        generatedAt: now,
        priority: 88,
        confidence: calibrateConfidence(growing.visits),
        evidenceScore: growing.visits,
      });
    }
  }

  // 9. Topic diversity / Exploration breadth
  if (intelligence && intelligence.topTopics.length >= 4) {
    candidates.push({
      id: 'exploration-topic-diversity',
      type: 'exploration',
      title: `${intelligence.explorationBreadth.label} topic diversity across ${intelligence.topTopics.length} subjects`,
      description: intelligence.explorationBreadth.explanation,
      supportingMetrics: {
        breadth: intelligence.explorationBreadth.label,
        topics: intelligence.topTopics.length,
        diversityScore: intelligence.explorationBreadth.entropyScore,
      },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 76,
      confidence: calibrateConfidence(intelligence.processedVisitsCount),
      evidenceScore: intelligence.topTopics.length,
    });
  } else if (categoryBreakdown.length >= 3) {
    candidates.push({
      id: 'exploration-categories',
      type: 'exploration',
      title: `You explored ${categoryBreakdown.length} different categories`,
      description: `Activity spanned ${categoryBreakdown
        .slice(0, 3)
        .map((c) => c.name)
        .join(', ')} during ${periodText}.`,
      supportingMetrics: { categoriesCount: categoryBreakdown.length },
      timePeriod: bounds.label,
      generatedAt: now,
      priority: 70,
      confidence: calibrateConfidence(visits.length),
      evidenceScore: categoryBreakdown.length,
    });
  }

  // 10. Weekly / multi-day pattern & Consistency
  if (bounds.granularity === 'daily' && dailyStats.length >= 3) {
    const activeDays = dailyStats.filter((d) => d.totalVisits > 0);
    if (activeDays.length >= 2) {
      const peakDay = [...activeDays].sort((a, b) => b.totalVisits - a.totalVisits)[0];
      if (peakDay) {
        candidates.push({
          id: 'weekly-peak-day',
          type: 'weekly_pattern',
          title: `${parseWeekday(peakDay.date)} had the most browsing activity (${peakDay.totalVisits} visits)`,
          description: `Recorded on ${peakDay.date} across ${peakDay.uniqueDomains} unique domains.`,
          supportingMetrics: {
            date: peakDay.date,
            visits: peakDay.totalVisits,
          },
          timePeriod: bounds.label,
          generatedAt: now,
          priority: 75,
          confidence: calibrateConfidence(peakDay.totalVisits),
          evidenceScore: peakDay.totalVisits,
        });
      }

      candidates.push({
        id: 'multi-day-consistency',
        type: 'consistency',
        title: `You explored websites on ${activeDays.length} different days`,
        description: `Consistent local activity recorded across ${periodText}.`,
        supportingMetrics: { activeDays: activeDays.length },
        timePeriod: bounds.label,
        generatedAt: now,
        priority: 65,
        confidence: calibrateConfidence(activeDays.length + 2),
        evidenceScore: activeDays.length,
      });
    }
  }

  // Deduplicate by ID and return top 4 ranked by priority
  const seen = new Set<string>();
  const unique: StructuredInsight[] = [];
  for (const item of candidates.sort((a, b) => b.priority - a.priority)) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }

  return unique.slice(0, 4);
}
