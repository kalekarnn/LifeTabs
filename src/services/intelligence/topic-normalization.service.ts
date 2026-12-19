export interface CanonicalTopicDefinition {
  id: string;
  name: string;
  categoryId: string;
  parentTopicId?: string;
  aliases: string[];
}

export const GENERIC_STOPWORDS = new Set([
  'home',
  'homepage',
  'login',
  'log in',
  'signin',
  'sign in',
  'sign up',
  'signup',
  'dashboard',
  'search',
  'welcome',
  'index',
  'untitled',
  'page',
  'settings',
  'profile',
  'account',
  'loading',
  'error',
  '404',
  'not found',
  'about',
  'contact',
  'privacy',
  'terms',
  'overview',
  'getting started',
  'documentation',
  'docs',
  'guide',
  'article',
  'blog',
  'post',
  'understanding',
  'building',
  'using',
  'with',
  'for',
  'and',
  'the',
]);

export const CANONICAL_TOPICS: CanonicalTopicDefinition[] = [
  // Artificial Intelligence Hierarchy
  {
    id: 'artificial-intelligence',
    name: 'Artificial Intelligence',
    categoryId: 'ai-ml',
    aliases: ['artificial intelligence', 'ai', 'genai', 'generative ai'],
  },
  {
    id: 'machine-learning',
    name: 'Machine Learning',
    categoryId: 'ai-ml',
    parentTopicId: 'artificial-intelligence',
    aliases: ['machine learning', 'ml', 'deep learning', 'neural networks', 'neural network'],
  },
  {
    id: 'ai-agents',
    name: 'AI Agents',
    categoryId: 'ai-ml',
    parentTopicId: 'artificial-intelligence',
    aliases: ['ai agents', 'ai agent', 'agentic', 'autonomous agents', 'agent workflows'],
  },
  {
    id: 'langchain',
    name: 'LangChain',
    categoryId: 'ai-ml',
    parentTopicId: 'ai-agents',
    aliases: ['langchain', 'langgraph'],
  },
  {
    id: 'large-language-models',
    name: 'Large Language Models',
    categoryId: 'ai-ml',
    parentTopicId: 'artificial-intelligence',
    aliases: ['llm', 'llms', 'large language model', 'large language models', 'transformer', 'transformers'],
  },
  {
    id: 'mcp',
    name: 'MCP',
    categoryId: 'ai-ml',
    parentTopicId: 'ai-agents',
    aliases: ['mcp', 'model context protocol', 'mcp server'],
  },
  {
    id: 'embeddings',
    name: 'Embeddings',
    categoryId: 'ai-ml',
    parentTopicId: 'machine-learning',
    aliases: ['embeddings', 'local embeddings', 'vector indexing', 'vector search', 'rag'],
  },

  // Programming Hierarchy
  {
    id: 'frontend-development',
    name: 'Frontend Development',
    categoryId: 'programming',
    aliases: ['frontend', 'frontend development', 'web performance', 'performance optimization', 'ui architecture'],
  },
  {
    id: 'react',
    name: 'React',
    categoryId: 'programming',
    parentTopicId: 'frontend-development',
    aliases: ['react', 'reactjs', 'react.js', 'concurrent ui'],
  },
  {
    id: 'nextjs',
    name: 'Next.js',
    categoryId: 'programming',
    parentTopicId: 'react',
    aliases: ['nextjs', 'next.js'],
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    categoryId: 'programming',
    parentTopicId: 'frontend-development',
    aliases: ['typescript', 'ts'],
  },
  {
    id: 'javascript',
    name: 'JavaScript',
    categoryId: 'programming',
    parentTopicId: 'frontend-development',
    aliases: ['javascript', 'js'],
  },
  {
    id: 'java',
    name: 'Java',
    categoryId: 'programming',
    aliases: ['java', 'jvm'],
  },
  {
    id: 'spring-boot',
    name: 'Spring Boot',
    categoryId: 'programming',
    parentTopicId: 'java',
    aliases: ['spring boot', 'springboot', 'spring framework'],
  },
  {
    id: 'microservices',
    name: 'Microservices',
    categoryId: 'programming',
    parentTopicId: 'system-architecture',
    aliases: ['microservices', 'microservice', 'distributed architecture'],
  },
  {
    id: 'python',
    name: 'Python',
    categoryId: 'programming',
    aliases: ['python', 'pypi'],
  },
  {
    id: 'chrome-extensions',
    name: 'Chrome Extensions',
    categoryId: 'programming',
    aliases: ['chrome extension', 'chrome extensions', 'manifest v3', 'extension service workers'],
  },
  {
    id: 'indexeddb',
    name: 'IndexedDB',
    categoryId: 'programming',
    aliases: ['indexeddb', 'dexie', 'dexie.js'],
  },
  {
    id: 'state-management',
    name: 'State Management',
    categoryId: 'programming',
    parentTopicId: 'frontend-development',
    aliases: ['zustand', 'redux', 'state management'],
  },
  {
    id: 'data-visualization',
    name: 'Data Visualization',
    categoryId: 'programming',
    aliases: ['d3.js', 'd3-force', 'recharts', 'data visualization', 'charts'],
  },

  // Technology & Architecture
  {
    id: 'system-architecture',
    name: 'System Architecture',
    categoryId: 'technology',
    aliases: ['system design', 'system architecture', 'software architecture', 'local-first'],
  },
  {
    id: 'cloud-architecture',
    name: 'Cloud Architecture',
    categoryId: 'technology',
    parentTopicId: 'system-architecture',
    aliases: ['cloud architecture', 'kubernetes', 'k8s', 'docker', 'serverless', 'aws', 'cloudflare'],
  },
  {
    id: 'design-systems',
    name: 'Design Systems',
    categoryId: 'technology',
    aliases: ['design system', 'design systems', 'design tokens', 'typography', 'figma'],
  },

  // Finance
  {
    id: 'investing',
    name: 'Investing',
    categoryId: 'finance',
    aliases: ['investing', 'investments', 'portfolio', 'stock market', 'asset allocation'],
  },
  {
    id: 'mutual-funds',
    name: 'Mutual Funds',
    categoryId: 'finance',
    parentTopicId: 'investing',
    aliases: ['mutual fund', 'mutual funds', 'index fund', 'index funds', 'etf', 'sip'],
  },

  // Travel
  {
    id: 'travel-planning',
    name: 'Travel Planning',
    categoryId: 'travel',
    aliases: ['travel itinerary', 'itinerary', 'trip planner', 'travel planning', 'flights', 'rail pass'],
  },
  {
    id: 'switzerland',
    name: 'Switzerland',
    categoryId: 'travel',
    parentTopicId: 'travel-planning',
    aliases: ['switzerland', 'swiss alps', 'zurich', 'interlaken', 'lucerne'],
  },
  {
    id: 'japan',
    name: 'Japan',
    categoryId: 'travel',
    parentTopicId: 'travel-planning',
    aliases: ['japan', 'tokyo', 'kyoto', 'shinkansen'],
  },

  // Education & Knowledge
  {
    id: 'knowledge-management',
    name: 'Knowledge Management',
    categoryId: 'education',
    aliases: ['knowledge graph', 'knowledge graphs', 'memex', 'personal information retrieval', 'second brain'],
  },
  {
    id: 'research',
    name: 'Academic Research',
    categoryId: 'education',
    aliases: ['arxiv', 'research paper', 'study summary', 'benchmarks'],
  },

  // Health & Productivity & Lifestyle
  {
    id: 'sleep-recovery',
    name: 'Sleep & Recovery',
    categoryId: 'health-fitness',
    aliases: ['sleep architecture', 'circadian rhythm', 'deep recovery', 'sleep'],
  },
  {
    id: 'product-strategy',
    name: 'Product Strategy',
    categoryId: 'business',
    aliases: ['roadmap', 'product strategy', 'calm analytics', 'privacy specification'],
  },
];

const ALIAS_LOOKUP = new Map<string, CanonicalTopicDefinition>();
const TOPIC_BY_ID = new Map<string, CanonicalTopicDefinition>();

for (const def of CANONICAL_TOPICS) {
  TOPIC_BY_ID.set(def.id, def);
  for (const alias of def.aliases) {
    ALIAS_LOOKUP.set(alias.toLowerCase(), def);
  }
  ALIAS_LOOKUP.set(def.name.toLowerCase(), def);
}

export function toTopicSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.+#-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isGenericStopword(term: string): boolean {
  const cleaned = term.trim().toLowerCase();
  if (!cleaned || cleaned.length <= 1) return true;
  return GENERIC_STOPWORDS.has(cleaned);
}

export function normalizeTopicTerm(
  raw: string,
  fallbackCategoryId = 'other'
): {
  id: string;
  name: string;
  categoryId: string;
  parentTopicId?: string;
} | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (isGenericStopword(cleaned)) return null;

  const lower = cleaned.toLowerCase();
  const canonical = ALIAS_LOOKUP.get(lower);
  if (canonical) {
    return {
      id: canonical.id,
      name: canonical.name,
      categoryId: canonical.categoryId,
      parentTopicId: canonical.parentTopicId,
    };
  }

  // Singularize simple trailing 's' on lowercase multi-char terms if alias matches singular
  if (lower.endsWith('s') && lower.length > 4) {
    const singular = lower.slice(0, -1);
    const singularMatch = ALIAS_LOOKUP.get(singular);
    if (singularMatch) {
      return {
        id: singularMatch.id,
        name: singularMatch.name,
        categoryId: singularMatch.categoryId,
        parentTopicId: singularMatch.parentTopicId,
      };
    }
  }

  const slug = toTopicSlug(cleaned);
  if (!slug || isGenericStopword(slug)) return null;

  const titleCased = cleaned
    .split(' ')
    .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');

  return {
    id: slug,
    name: titleCased,
    categoryId: fallbackCategoryId,
  };
}

export function getTopicDefinitionById(topicId: string): CanonicalTopicDefinition | undefined {
  return TOPIC_BY_ID.get(topicId);
}

export function getAllSortedCanonicalAliases(): Array<{
  alias: string;
  def: CanonicalTopicDefinition;
}> {
  const pairs: Array<{ alias: string; def: CanonicalTopicDefinition }> = [];
  for (const def of CANONICAL_TOPICS) {
    for (const alias of def.aliases) {
      pairs.push({ alias: alias.toLowerCase(), def });
    }
  }
  return pairs.sort((a, b) => b.alias.length - a.alias.length);
}
