import type { KeywordCandidate } from './intelligence.types';

interface KeywordRule {
  phrase: string;
  weight: number;
}

const CATEGORY_KEYWORDS: Record<string, KeywordRule[]> = {
  programming: [
    { phrase: 'typescript', weight: 3 },
    { phrase: 'javascript', weight: 3 },
    { phrase: 'react', weight: 3 },
    { phrase: 'spring boot', weight: 3 },
    { phrase: 'microservices', weight: 3 },
    { phrase: 'java', weight: 2.5 },
    { phrase: 'python', weight: 2.5 },
    { phrase: 'rust', weight: 2.5 },
    { phrase: 'golang', weight: 2.5 },
    { phrase: 'indexeddb', weight: 3 },
    { phrase: 'chrome extension', weight: 3 },
    { phrase: 'manifest v3', weight: 3 },
    { phrase: 'api reference', weight: 2.5 },
    { phrase: 'sdk', weight: 2 },
    { phrase: 'vite', weight: 2.5 },
    { phrase: 'webpack', weight: 2.5 },
    { phrase: 'docker', weight: 2.5 },
    { phrase: 'kubernetes', weight: 2.5 },
    { phrase: 'git', weight: 2 },
    { phrase: 'github', weight: 2 },
    { phrase: 'server', weight: 1.5 },
    { phrase: 'backend', weight: 2.5 },
    { phrase: 'frontend', weight: 2.5 },
    { phrase: 'performance optimization', weight: 2 },
    { phrase: 'debugging', weight: 2.5 },
    { phrase: 'sql', weight: 2.5 },
    { phrase: 'postgres', weight: 2.5 },
    { phrase: 'graphql', weight: 2.5 },
    { phrase: 'repository', weight: 2 },
    { phrase: 'compiler', weight: 2.5 },
  ],
  'ai-ml': [
    { phrase: 'artificial intelligence', weight: 3.5 },
    { phrase: 'machine learning', weight: 3.5 },
    { phrase: 'deep learning', weight: 3.5 },
    { phrase: 'ai agents', weight: 3.5 },
    { phrase: 'ai agent', weight: 3.5 },
    { phrase: 'langchain', weight: 3.5 },
    { phrase: 'langgraph', weight: 3.5 },
    { phrase: 'llamaindex', weight: 3.5 },
    { phrase: 'mcp', weight: 3 },
    { phrase: 'model context protocol', weight: 3.5 },
    { phrase: 'llm', weight: 3 },
    { phrase: 'large language model', weight: 3.5 },
    { phrase: 'transformer', weight: 3 },
    { phrase: 'embeddings', weight: 3 },
    { phrase: 'vector database', weight: 3 },
    { phrase: 'vector indexing', weight: 3 },
    { phrase: 'neural network', weight: 3 },
    { phrase: 'neural', weight: 2.5 },
    { phrase: 'rag', weight: 2.5 },
    { phrase: 'prompt engineering', weight: 3 },
    { phrase: 'fine-tuning', weight: 3 },
    { phrase: 'diffusion', weight: 2.5 },
    { phrase: 'agentic', weight: 3 },
    { phrase: 'openai', weight: 2.5 },
    { phrase: 'anthropic', weight: 2.5 },
    { phrase: 'gemini', weight: 2 },
  ],
  technology: [
    { phrase: 'cloud architecture', weight: 3 },
    { phrase: 'system design', weight: 3 },
    { phrase: 'distributed systems', weight: 3 },
    { phrase: 'cloud', weight: 2 },
    { phrase: 'infrastructure', weight: 2.5 },
    { phrase: 'design system', weight: 2.5 },
    { phrase: 'latency', weight: 2 },
    { phrase: 'semiconductor', weight: 2.5 },
    { phrase: 'hardware', weight: 2 },
    { phrase: 'cybersecurity', weight: 3 },
    { phrase: 'local-first', weight: 2.5 },
    { phrase: 'browser', weight: 1.5 },
    { phrase: 'serverless', weight: 2.5 },
    { phrase: 'edge computing', weight: 2.5 },
  ],
  education: [
    { phrase: 'tutorial', weight: 2.5 },
    { phrase: 'course', weight: 2.5 },
    { phrase: 'lecture', weight: 2.5 },
    { phrase: 'syllabus', weight: 2.5 },
    { phrase: 'handbook', weight: 2 },
    { phrase: 'research paper', weight: 3 },
    { phrase: 'study guide', weight: 2.5 },
    { phrase: 'encyclopedia', weight: 2.5 },
    { phrase: 'memex', weight: 2 },
    { phrase: 'curriculum', weight: 2.5 },
    { phrase: 'university', weight: 2 },
    { phrase: 'physics', weight: 2.5 },
    { phrase: 'mathematics', weight: 2.5 },
    { phrase: 'understanding', weight: 1 },
  ],
  productivity: [
    { phrase: 'roadmap', weight: 2.5 },
    { phrase: 'task manager', weight: 3 },
    { phrase: 'note-taking', weight: 3 },
    { phrase: 'second brain', weight: 3 },
    { phrase: 'knowledge management', weight: 3 },
    { phrase: 'calendar', weight: 2 },
    { phrase: 'kanban', weight: 2.5 },
    { phrase: 'workflow', weight: 2 },
    { phrase: 'checklist', weight: 2 },
    { phrase: 'pomodoro', weight: 2.5 },
    { phrase: 'focus timer', weight: 2.5 },
  ],
  business: [
    { phrase: 'strategy', weight: 2.5 },
    { phrase: 'quarterly', weight: 2.5 },
    { phrase: 'operations', weight: 2 },
    { phrase: 'saas', weight: 2.5 },
    { phrase: 'startup', weight: 2.5 },
    { phrase: 'product management', weight: 3 },
    { phrase: 'go-to-market', weight: 3 },
    { phrase: 'enterprise', weight: 2 },
    { phrase: 'pricing', weight: 1.5 },
    { phrase: 'customer retention', weight: 2.5 },
  ],
  finance: [
    { phrase: 'mutual funds', weight: 3.5 },
    { phrase: 'mutual fund', weight: 3.5 },
    { phrase: 'index funds', weight: 3.5 },
    { phrase: 'investing', weight: 3 },
    { phrase: 'portfolio', weight: 2.5 },
    { phrase: 'etf', weight: 3 },
    { phrase: 'stock market', weight: 3 },
    { phrase: 'equity', weight: 2.5 },
    { phrase: 'earnings', weight: 2.5 },
    { phrase: 'treasury', weight: 2.5 },
    { phrase: 'compound interest', weight: 3 },
    { phrase: 'tax', weight: 2 },
    { phrase: 'sip', weight: 2.5 },
    { phrase: 'allocation', weight: 2 },
  ],
  news: [
    { phrase: 'breaking news', weight: 3 },
    { phrase: 'newsletter', weight: 2 },
    { phrase: 'dispatch', weight: 2 },
    { phrase: 'editorial', weight: 2 },
    { phrase: 'briefing', weight: 2 },
    { phrase: 'headlines', weight: 2.5 },
    { phrase: 'journalism', weight: 2.5 },
  ],
  entertainment: [
    { phrase: 'podcast', weight: 2.5 },
    { phrase: 'playlist', weight: 2.5 },
    { phrase: 'trailer', weight: 2.5 },
    { phrase: 'live stream', weight: 2.5 },
    { phrase: 'soundtrack', weight: 2.5 },
    { phrase: 'episode', weight: 2 },
    { phrase: 'movie review', weight: 3 },
    { phrase: 'cinema', weight: 2.5 },
  ],
  shopping: [
    { phrase: 'compare prices', weight: 3 },
    { phrase: 'product review', weight: 2.5 },
    { phrase: 'wishlist', weight: 2 },
    { phrase: 'buy online', weight: 2.5 },
    { phrase: 'best deals', weight: 2.5 },
    { phrase: 'marketplace', weight: 2 },
    { phrase: 'specifications', weight: 1.5 },
  ],
  travel: [
    { phrase: 'travel itinerary', weight: 3.5 },
    { phrase: 'itinerary', weight: 3 },
    { phrase: 'flights', weight: 3 },
    { phrase: 'hotel', weight: 2.5 },
    { phrase: 'resort', weight: 2.5 },
    { phrase: 'visa', weight: 2.5 },
    { phrase: 'rail pass', weight: 3 },
    { phrase: 'backpacking', weight: 3 },
    { phrase: 'switzerland', weight: 2.5 },
    { phrase: 'japan travel', weight: 3 },
    { phrase: 'boarding pass', weight: 3 },
    { phrase: 'scenic route', weight: 2.5 },
  ],
  'health-fitness': [
    { phrase: 'sleep architecture', weight: 3 },
    { phrase: 'circadian rhythm', weight: 3 },
    { phrase: 'nutrition', weight: 3 },
    { phrase: 'workout', weight: 3 },
    { phrase: 'strength training', weight: 3 },
    { phrase: 'marathon', weight: 3 },
    { phrase: 'recovery', weight: 2 },
    { phrase: 'cardio', weight: 2.5 },
    { phrase: 'hydration', weight: 2.5 },
    { phrase: 'sleep', weight: 2 },
  ],
  'social-media': [
    { phrase: 'thread', weight: 2 },
    { phrase: 'community', weight: 2 },
    { phrase: 'discussion', weight: 1.5 },
    { phrase: 'followers', weight: 2 },
    { phrase: 'repost', weight: 2 },
  ],
  lifestyle: [
    { phrase: 'recipe', weight: 3 },
    { phrase: 'sourdough', weight: 3 },
    { phrase: 'interior design', weight: 3 },
    { phrase: 'minimalism', weight: 2.5 },
    { phrase: 'reading list', weight: 2.5 },
    { phrase: 'coffee', weight: 2 },
    { phrase: 'gardening', weight: 2.5 },
    { phrase: 'mindfulness', weight: 2.5 },
    { phrase: 'book club', weight: 2.5 },
  ],
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function classifyKeywords(title: string, url = ''): KeywordCandidate[] {
  const combined = `${title} ${url}`.toLowerCase();
  if (!combined.trim()) return [];

  const candidates: KeywordCandidate[] = [];

  for (const [categoryId, rules] of Object.entries(CATEGORY_KEYWORDS)) {
    let score = 0;
    const matchedKeywords: string[] = [];

    for (const rule of rules) {
      const pattern = new RegExp(`\\b${escapeRegExp(rule.phrase)}\\b`, 'i');
      if (pattern.test(combined)) {
        score += rule.weight;
        matchedKeywords.push(rule.phrase);
      }
    }

    if (score > 0 && matchedKeywords.length > 0) {
      candidates.push({ categoryId, score, matchedKeywords });
    }
  }

  return candidates.sort((a, b) => b.score - a.score);
}
