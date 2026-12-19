import { INITIAL_CATEGORIES } from '../../db/schema';
import type { Category, Topic } from '../../types/lifetabs';
import { CANONICAL_TOPICS } from '../intelligence/topic-normalization.service';
import type { AssistantDateRange } from './assistant.types';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ExtractedQueryEntities {
  topicIds: string[];
  topicNames: string[];
  categoryIds: string[];
  domains: string[];
  dateRange: AssistantDateRange | null;
  searchTerms: string[];
  normalizedQuery: string;
}

const QUESTION_STOPWORDS = new Set([
  'a', 'an', 'the', 'what', 'which', 'who', 'when', 'where', 'why', 'how',
  'did', 'do', 'does', 'was', 'were', 'is', 'are', 'have', 'has', 'had',
  'i', 'my', 'me', 'we', 'our', 'you', 'your', 'it', 'its', 'they', 'them',
  'that', 'this', 'those', 'these', 'ones', 'about', 'for', 'from', 'with',
  'in', 'on', 'at', 'by', 'to', 'of', 'and', 'or', 'but', 'not', 'only',
  'show', 'find', 'list', 'give', 'tell', 'summarize', 'summary', 'compare',
  'visit', 'visited', 'visiting', 'explore', 'explored', 'exploring',
  'research', 'researched', 'researching', 'browse', 'browsed', 'browsing',
  'website', 'websites', 'site', 'sites', 'page', 'pages', 'article', 'articles',
  'link', 'links', 'saved', 'save', 'memory', 'memories', 'revisit', 'revisited',
  'most', 'frequently', 'frequent', 'often', 'popular', 'top', 'main',
  'related', 'relevant', 'similar', 'changed', 'change', 'trend', 'trends',
  'interest', 'interests', 'topic', 'topics', 'category', 'categories',
  'recently', 'recent', 'today', 'yesterday', 'week', 'weeks', 'month', 'months',
  'year', 'years', 'last', 'past', 'previous', 'earlier', 'ago', 'several',
  'havent', "haven't", 'forgot', 'forgotten', 'rediscover', 'all', 'over',
  'please', 'can', 'could', 'would', 'want', 'see', 'look', 'looking',
  'overview', 'recap', 'highlights', 'habits', 'pattern', 'patterns', 'activity',
]);

const CATEGORY_ALIASES: Array<{ categoryId: string; terms: string[] }> = [
  { categoryId: 'ai-ml', terms: ['artificial intelligence', 'ai', 'machine learning', 'ml'] },
  { categoryId: 'programming', terms: ['programming', 'coding', 'software development', 'developer'] },
  { categoryId: 'technology', terms: ['technology', 'tech', 'cloud infrastructure'] },
  { categoryId: 'finance', terms: ['finance', 'investing', 'investment', 'stocks', 'banking', 'mutual funds'] },
  { categoryId: 'education', terms: ['education', 'learning', 'courses', 'academic'] },
  { categoryId: 'business', terms: ['business', 'product strategy', 'saas', 'startup'] },
  { categoryId: 'productivity', terms: ['productivity', 'workflow', 'workflows', 'notes'] },
  { categoryId: 'news', terms: ['news', 'journalism'] },
  { categoryId: 'travel', terms: ['travel', 'flights', 'itinerary'] },
  { categoryId: 'health-fitness', terms: ['health', 'fitness', 'nutrition', 'sleep'] },
  { categoryId: 'shopping', terms: ['shopping', 'ecommerce'] },
  { categoryId: 'entertainment', terms: ['entertainment', 'videos', 'music', 'podcasts'] },
  { categoryId: 'social-media', terms: ['social media', 'community'] },
  { categoryId: 'lifestyle', terms: ['lifestyle', 'hobbies', 'cooking'] },
];

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

function endOfLocalDay(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

/**
 * Interprets natural-language time expressions strictly using the user's local timezone.
 */
export function extractDateRangeFromQuery(
  rawQuery: string,
  nowMs = Date.now()
): AssistantDateRange | null {
  const q = rawQuery.toLowerCase();
  const todayStart = startOfLocalDay(nowMs);
  const nowDate = new Date(nowMs);

  if (/\btoday\b/.test(q)) {
    return {
      start: todayStart,
      end: nowMs,
      label: 'Today',
      presetHint: 'today',
      isExplicit: true,
    };
  }

  if (/\byesterday\b/.test(q)) {
    const start = todayStart - DAY_MS;
    return {
      start,
      end: todayStart - 1,
      label: 'Yesterday',
      presetHint: 'yesterday',
      isExplicit: true,
    };
  }

  if (/\bthis week\b/.test(q)) {
    const dayOfWeek = nowDate.getDay(); // 0=Sun
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = todayStart - mondayOffset * DAY_MS;
    return {
      start: weekStart,
      end: nowMs,
      label: 'This week',
      presetHint: '7d',
      isExplicit: true,
    };
  }

  if (/\b(last|past|previous)\s+week\b/.test(q)) {
    const dayOfWeek = nowDate.getDay();
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const thisWeekStart = todayStart - mondayOffset * DAY_MS;
    return {
      start: thisWeekStart - 7 * DAY_MS,
      end: thisWeekStart - 1,
      label: 'Last week',
      isExplicit: true,
    };
  }

  if (/\bthis month\b/.test(q)) {
    const start = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1, 0, 0, 0, 0).getTime();
    return {
      start,
      end: nowMs,
      label: 'This month',
      presetHint: '30d',
      isExplicit: true,
    };
  }

  if (/\b(last|past|previous)\s+(?:calendar\s+)?month\b/.test(q)) {
    const start = new Date(nowDate.getFullYear(), nowDate.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
    const end = new Date(nowDate.getFullYear(), nowDate.getMonth(), 0, 23, 59, 59, 999).getTime();
    return {
      start,
      end,
      label: 'Last month',
      isExplicit: true,
    };
  }

  const daysMatch = q.match(/\b(?:last|past|over the last|in the last)\s+(\d{1,3})\s+days?\b/);
  if (daysMatch) {
    const days = Math.max(1, Math.min(365, Number(daysMatch[1])));
    const start = todayStart - (days - 1) * DAY_MS;
    return {
      start,
      end: nowMs,
      label: `Last ${days} days`,
      presetHint: days === 7 ? '7d' : days === 30 ? '30d' : days === 90 ? '90d' : undefined,
      isExplicit: true,
    };
  }

  const weeksAgoMatch = q.match(/\b(\d{1,2})\s+weeks?\s+ago\b/);
  if (weeksAgoMatch) {
    const weeks = Math.max(1, Math.min(52, Number(weeksAgoMatch[1])));
    const center = todayStart - weeks * 7 * DAY_MS;
    return {
      start: center - 7 * DAY_MS,
      end: endOfLocalDay(center + 3 * DAY_MS),
      label: `Around ${weeks} weeks ago`,
      isExplicit: true,
    };
  }

  if (/\b(several|a few)\s+weeks?\s+ago\b/.test(q)) {
    return {
      start: todayStart - 90 * DAY_MS,
      end: todayStart - 14 * DAY_MS,
      label: 'Several weeks ago (14–90 days)',
      isExplicit: true,
    };
  }

  if (/\b(recently|recent|lately)\b/.test(q)) {
    return {
      start: todayStart - 13 * DAY_MS,
      end: nowMs,
      label: 'Recent (last 14 days)',
      isExplicit: false,
    };
  }

  for (let i = 0; i < MONTH_NAMES.length; i += 1) {
    const mName = MONTH_NAMES[i];
    if (new RegExp(`\\b${mName}\\b`, 'i').test(q)) {
      const targetYear =
        i > nowDate.getMonth() ? nowDate.getFullYear() - 1 : nowDate.getFullYear();
      const start = new Date(targetYear, i, 1, 0, 0, 0, 0).getTime();
      const end = new Date(targetYear, i + 1, 0, 23, 59, 59, 999).getTime();
      const label = `${mName[0].toUpperCase()}${mName.slice(1)} ${targetYear}`;
      return { start, end, label, isExplicit: true };
    }
  }

  if (/\ball\s+time\b|\bever\b/.test(q)) {
    return {
      start: 0,
      end: nowMs,
      label: 'All recorded history',
      presetHint: 'all',
      isExplicit: true,
    };
  }

  return null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts canonical topics, custom topics, categories, domains, dates, and search tokens
 * from natural-language user queries.
 */
export function extractEntitiesFromQuery(
  rawQuery: string,
  options?: {
    topicsCatalog?: Topic[];
    categories?: Category[];
    knownDomains?: string[];
    nowMs?: number;
  }
): ExtractedQueryEntities {
  const nowMs = options?.nowMs ?? Date.now();
  const normalizedQuery = rawQuery.trim().toLowerCase();
  const dateRange = extractDateRangeFromQuery(rawQuery, nowMs);

  const topicMap = new Map<string, string>();

  // 1. Canonical topics & aliases (longest alias wins cleanly)
  const canonicalSorted = [...CANONICAL_TOPICS].sort(
    (a, b) =>
      Math.max(...b.aliases.map((x) => x.length)) - Math.max(...a.aliases.map((x) => x.length))
  );
  for (const def of canonicalSorted) {
    const candidates = [def.name.toLowerCase(), ...def.aliases.map((a) => a.toLowerCase())];
    for (const alias of candidates) {
      if (alias.length < 2) continue;
      // Avoid matching generic 'ai' inside words or when standalone 'ai' is meant as general LifeTabs AI meta-question
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(alias)}([^a-z0-9]|$)`, 'i');
      if (pattern.test(normalizedQuery)) {
        topicMap.set(def.id, def.name);
        break;
      }
    }
  }

  // 2. User/extracted catalog topics (custom & renamed topics)
  for (const t of options?.topicsCatalog ?? []) {
    const tName = t.name.toLowerCase();
    if (tName.length < 2) continue;
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(tName)}([^a-z0-9]|$)`, 'i');
    if (pattern.test(normalizedQuery)) {
      topicMap.set(t.id, t.name);
    }
  }

  // 3. Categories
  const categoryIdsSet = new Set<string>();
  const cats = options?.categories?.length ? options.categories : INITIAL_CATEGORIES;
  for (const cat of cats) {
    const cName = cat.name.toLowerCase();
    const pattern = new RegExp(`\\b${escapeRegExp(cName)}\\b`, 'i');
    if (pattern.test(normalizedQuery)) {
      categoryIdsSet.add(cat.id);
    }
  }
  for (const entry of CATEGORY_ALIASES) {
    if (
      entry.terms.some((term) =>
        new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}([^a-z0-9]|$)`, 'i').test(normalizedQuery)
      )
    ) {
      categoryIdsSet.add(entry.categoryId);
    }
  }

  // 4. Explicit domains (e.g. github.com, arxiv.org) or known catalog domain names
  const domainSet = new Set<string>();
  const domainMatches = normalizedQuery.match(
    /\b(?:[a-z0-9-]+\.)+(?:com|org|io|dev|ai|net|edu|gov|co|app|xyz)\b/g
  );
  if (domainMatches) {
    for (const d of domainMatches) {
      domainSet.add(d.replace(/^www\./, ''));
    }
  }
  for (const known of options?.knownDomains ?? []) {
    const clean = known.toLowerCase().replace(/^www\./, '');
    const stem = clean.split('.')[0];
    if (
      normalizedQuery.includes(clean) ||
      (stem && stem.length >= 4 && new RegExp(`\\b${escapeRegExp(stem)}\\b`, 'i').test(normalizedQuery))
    ) {
      domainSet.add(clean);
    }
  }

  // 5. Leftover meaningful search terms
  const rawTokens = normalizedQuery
    .replace(/[^a-z0-9.\-_+#/\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[./-]+|[./-]+$/g, ''))
    .filter((t) => t.length >= 2 && !QUESTION_STOPWORDS.has(t));

  const searchTerms = Array.from(new Set(rawTokens)).slice(0, 12);

  return {
    topicIds: Array.from(topicMap.keys()).slice(0, 10),
    topicNames: Array.from(topicMap.values()).slice(0, 10),
    categoryIds: Array.from(categoryIdsSet).slice(0, 8),
    domains: Array.from(domainSet).slice(0, 8),
    dateRange,
    searchTerms,
    normalizedQuery,
  };
}
