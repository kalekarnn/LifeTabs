import type {
  AIProvider,
  AIRequest,
  AIResponse,
  AIStreamEvent,
  AssistantProvider,
  AssistantProviderRequest,
  AssistantProviderResponse,
} from './ai-provider.interface';
import type { AssistantResponseSection, AssistantRetrievalStats } from './assistant.types';

function formatDomainList(stats: AssistantRetrievalStats): string {
  if (stats.topDomains.length === 0) return '';
  return stats.topDomains
    .slice(0, 4)
    .map((d) => `${d.domain} (${d.visits} visit${d.visits === 1 ? '' : 's'})`)
    .join(', ');
}

function buildStandardSections(
  request: AssistantProviderRequest
): AssistantResponseSection[] {
  const { stats, sources, plan } = request;
  const sections: AssistantResponseSection[] = [];

  if (stats.totalMatchingPages > 0 || stats.totalMatchingVisits > 0) {
    sections.push({
      id: 'sec_overview',
      title: 'Observed Activity',
      kind: 'stats',
      items: [
        { label: 'Matching pages', value: stats.totalMatchingPages },
        { label: 'Visits', value: stats.totalMatchingVisits },
        { label: 'Unique domains', value: stats.uniqueDomainsCount },
        ...(stats.savedMatchCount > 0
          ? [{ label: 'Saved memories', value: stats.savedMatchCount }]
          : []),
      ],
    });
  }

  if (stats.topTopics.length > 0 && plan.intent !== 'CATEGORY_ANALYSIS') {
    sections.push({
      id: 'sec_topics',
      title: 'Main Topics',
      kind: 'topics',
      items: stats.topTopics.slice(0, 6).map((t) => ({
        label: t.name,
        value: `${t.visits} visit${t.visits === 1 ? '' : 's'}`,
      })),
    });
  }

  if (stats.topDomains.length > 0) {
    sections.push({
      id: 'sec_domains',
      title: 'Frequently Visited Domains',
      kind: 'domains',
      items: stats.topDomains.slice(0, 5).map((d) => ({
        label: d.domain,
        value: `${d.visits} visit${d.visits === 1 ? '' : 's'}`,
      })),
    });
  }

  if (
    (plan.intent === 'CATEGORY_ANALYSIS' ||
      plan.intent === 'TIME_RANGE_SUMMARY' ||
      plan.intent === 'TREND_ANALYSIS') &&
    stats.categoryBreakdown.length > 0
  ) {
    sections.push({
      id: 'sec_categories',
      title: 'Category Distribution',
      kind: 'categories',
      items: stats.categoryBreakdown.slice(0, 5).map((c) => ({
        label: c.name,
        value: `${c.percentage}%`,
        detail: `${c.visits} visits`,
        color: c.color,
      })),
    });
  }

  if (plan.intent === 'TREND_ANALYSIS' && stats.emergingTopics.length > 0) {
    sections.push({
      id: 'sec_trends',
      title: 'Rising & Connected Interests',
      kind: 'trends',
      items: stats.emergingTopics.slice(0, 4).map((e) => ({
        label: e.name,
        value:
          e.trendPercent !== null
            ? `${e.trendPercent >= 0 ? '+' : ''}${e.trendPercent}%`
            : `${e.visits} visits`,
        detail: `${e.visits} visits in ${stats.dateLabel.toLowerCase()}`,
      })),
    });
  }

  // Fallback for empty sections when only sources exist
  if (sections.length === 0 && sources.length > 0) {
    sections.push({
      id: 'sec_overview',
      title: 'Observed Matches',
      kind: 'stats',
      items: [
        { label: 'Matching sources', value: sources.length },
        {
          label: 'Domains',
          value: new Set(sources.map((s) => s.domain)).size,
        },
      ],
    });
  }

  return sections;
}

export class LocalAssistantProvider implements AIProvider, AssistantProvider {
  readonly id = 'local' as const;
  readonly name = 'Local Assistant (Offline)';
  readonly label = 'Local Assistant (Offline)';
  readonly requiresNetwork = false;

  isConfigured(): boolean {
    return true;
  }

  async generateResponse(request: AIRequest): Promise<AIResponse> {
    return this.generateAnswer(request);
  }

  async *streamResponse(request: AIRequest): AsyncIterable<AIStreamEvent> {
    yield { type: 'start', provider: 'local', modelId: 'local-deterministic' };
    if (request.signal?.aborted) {
      yield { type: 'error', code: 'cancelled', message: 'Request cancelled.' };
      return;
    }

    const response = await this.generateAnswer(request);
    const tokens = response.answer.match(/\S+\s*/g) ?? [response.answer];
    const chunkSize = 4;
    let accumulated = '';
    for (let i = 0; i < tokens.length; i += chunkSize) {
      if (request.signal?.aborted) {
        yield { type: 'error', code: 'cancelled', message: 'Request cancelled.' };
        return;
      }
      const piece = tokens.slice(i, i + chunkSize).join('');
      accumulated += piece;
      yield { type: 'delta', text: piece, accumulatedText: accumulated };
    }

    yield {
      type: 'complete',
      response: {
        ...response,
        modelUsed: 'local-deterministic',
        streamingUsed: true,
        confidence: response.insufficientData ? 'low' : 'high',
      },
    };
  }

  async generateAnswer(
    request: AssistantProviderRequest
  ): Promise<AssistantProviderResponse> {
    const { plan, stats, sources } = request;
    const timeframe = stats.dateLabel.toLowerCase();

    if (sources.length === 0 && stats.totalMatchingVisits === 0) {
      const scopeHint =
        plan.topicNames.length > 0
          ? `about ${plan.topicNames.join(', ')}`
          : plan.domains.length > 0
          ? `on ${plan.domains.join(', ')}`
          : plan.searchTerms.length > 0
          ? `matching "${plan.searchTerms.join(' ')}"`
          : '';

      const savedHint = plan.filters.savedOnly ? 'saved memories ' : 'browsing records ';
      return {
        answer: `No ${savedHint}${scopeHint ? `${scopeHint} ` : ''}matched inside ${timeframe}. Try widening the timeframe, removing a filter, or switching to My Memory to inspect all indexed pages.`,
        referencedSourceIds: [],
        sections: [],
        providerUsed: 'local',
        modeUsed: 'local',
        fallbackUsed: false,
        noResults: true,
        insufficientData: true,
      };
    }

    const topicNames = stats.topTopics.slice(0, 4).map((t) => t.name);
    const domainSummary = formatDomainList(stats);
    const lines: string[] = [];

    if (plan.isFollowUp) {
      if (plan.followUpAction === 'revisit_sort') {
        const top = sources[0];
        lines.push(
          `Here are the ${sources.length} matching page${sources.length === 1 ? '' : 's'} from your previous results, ranked by visit count. Most revisited: "${top.title}" on ${top.domain} (${top.visitCount} visit${top.visitCount === 1 ? '' : 's'}).`
        );
      } else if (plan.followUpAction === 'filter_saved') {
        lines.push(
          `Filtered your previous results to ${sources.length} saved memor${sources.length === 1 ? 'y' : 'ies'}.`
        );
      } else {
        lines.push(
          `Narrowed your previous results down to ${sources.length} matching page${sources.length === 1 ? '' : 's'} across ${stats.uniqueDomainsCount} domain${stats.uniqueDomainsCount === 1 ? '' : 's'}.`
        );
      }
    } else {
      switch (plan.intent) {
        case 'MEMORY_SEARCH': {
          const subject =
            plan.topicNames[0] ??
            (plan.searchTerms.length > 0 ? `"${plan.searchTerms.join(' ')}"` : 'your library');
          lines.push(
            `Found ${sources.length} saved memor${sources.length === 1 ? 'y' : 'ies'} matching ${subject}${domainSummary ? ` across ${domainSummary}` : ''}.`
          );
          break;
        }
        case 'PAGE_REDISCOVERY': {
          const oldest = sources[0];
          const daysAgo = oldest
            ? Math.max(1, Math.round((Date.now() - oldest.lastVisitedAt) / (24 * 60 * 60 * 1000)))
            : 0;
          lines.push(
            `Found ${sources.length} earlier page${sources.length === 1 ? '' : 's'} you have not revisited recently${oldest ? `, led by "${oldest.title}" on ${oldest.domain} (last visited ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago, ${oldest.visitCount} total visit${oldest.visitCount === 1 ? '' : 's'})` : ''}.`
          );
          break;
        }
        case 'TREND_ANALYSIS': {
          const rising = stats.emergingTopics
            .slice(0, 3)
            .map((t) =>
              t.trendPercent !== null ? `${t.name} (+${t.trendPercent}%)` : `${t.name} (${t.visits} visits)`
            );
          const pairs = stats.connectedPairs
            .slice(0, 2)
            .map((p) => `${p.aName} + ${p.bName} (${p.coOccurrences}×)`);
          lines.push(
            `Across ${stats.totalMatchingVisits} visits in ${timeframe}, your activity spanned ${stats.topTopics.length} topics and ${stats.categoryBreakdown.length} categories.`
          );
          if (rising.length > 0) {
            lines.push(`Rising interests: ${rising.join(', ')}.`);
          }
          if (pairs.length > 0) {
            lines.push(`Frequently co-explored pairs: ${pairs.join('; ')}.`);
          }
          break;
        }
        case 'INTEREST_ANALYSIS': {
          lines.push(
            `Your most frequently explored topics${plan.dateRange ? ` (${timeframe})` : ''} are ${topicNames.length > 0 ? topicNames.join(', ') : 'concentrated in a few domains'}, spanning ${stats.uniqueDomainsCount} domain${stats.uniqueDomainsCount === 1 ? '' : 's'}.`
          );
          break;
        }
        case 'CATEGORY_ANALYSIS': {
          const topCats = stats.categoryBreakdown
            .slice(0, 3)
            .map((c) => `${c.name} (${c.percentage}%, ${c.visits} visits)`);
          lines.push(
            `Category breakdown for ${timeframe}: ${topCats.length > 0 ? topCats.join(', ') : 'no categorized activity recorded'}.`
          );
          break;
        }
        case 'TIME_RANGE_SUMMARY': {
          const subject =
            plan.topicNames.length > 0
              ? ` about ${plan.topicNames.join(', ')}`
              : plan.categoryIds.length > 0
              ? ' in this category'
              : '';
          lines.push(
            `During ${timeframe}, you recorded ${stats.totalMatchingVisits} visit${stats.totalMatchingVisits === 1 ? '' : 's'} across ${stats.totalMatchingPages} page${stats.totalMatchingPages === 1 ? '' : 's'} and ${stats.uniqueDomainsCount} domain${stats.uniqueDomainsCount === 1 ? '' : 's'}${subject}.`
          );
          if (topicNames.length > 0) {
            lines.push(`Main topics: ${topicNames.join(', ')}.`);
          }
          if (domainSummary) {
            lines.push(`Top domains: ${domainSummary}.`);
          }
          break;
        }
        case 'RELATED_CONTENT': {
          const anchor = sources[0];
          lines.push(
            `Found ${sources.length} related page${sources.length === 1 ? '' : 's'} connected by shared topics, domain, or tags${anchor ? ` (anchored on "${anchor.title}")` : ''}.`
          );
          break;
        }
        case 'DOMAIN_SEARCH': {
          const dom = plan.domains[0] ?? sources[0]?.domain ?? 'that website';
          lines.push(
            `Found ${stats.totalMatchingPages} page${stats.totalMatchingPages === 1 ? '' : 's'} from ${dom} (${stats.totalMatchingVisits} total visit${stats.totalMatchingVisits === 1 ? '' : 's'}).`
          );
          break;
        }
        default: {
          const scopeLabel =
            plan.topicNames.length > 0
              ? ` about ${plan.topicNames.join(', ')}`
              : plan.searchTerms.length > 0
              ? ` matching "${plan.searchTerms.join(' ')}"`
              : '';
          lines.push(
            `You explored ${stats.totalMatchingPages} relevant page${stats.totalMatchingPages === 1 ? '' : 's'} across ${stats.uniqueDomainsCount} domain${stats.uniqueDomainsCount === 1 ? '' : 's'}${scopeLabel}${plan.dateRange ? ` (${timeframe})` : ''}.`
          );
          if (topicNames.length > 0) {
            lines.push(`Main topics: ${topicNames.join(', ')}.`);
          }
          if (domainSummary) {
            lines.push(`Frequently visited domains: ${domainSummary}.`);
          }
          break;
        }
      }
    }

    const sections = buildStandardSections(request);

    return {
      answer: lines.join('\n\n'),
      referencedSourceIds: sources.map((s) => s.id),
      sections,
      providerUsed: 'local',
      modeUsed: 'local',
      fallbackUsed: false,
      noResults: false,
      insufficientData: false,
    };
  }
}

export const localAssistantProvider = new LocalAssistantProvider();
