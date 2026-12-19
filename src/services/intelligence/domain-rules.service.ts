import type { DomainRuleMatch } from './intelligence.types';

interface DomainRuleEntry {
  categoryId: string;
  secondaryCategoryId?: string;
  strength: 'strong' | 'multi_purpose';
  domains: string[];
}

const DOMAIN_RULES: DomainRuleEntry[] = [
  {
    categoryId: 'ai-ml',
    strength: 'strong',
    domains: [
      'openai.com',
      'chatgpt.com',
      'anthropic.com',
      'claude.ai',
      'huggingface.co',
      'deepmind.google',
      'replicate.com',
      'ai.google.dev',
      'langchain.com',
      'llamaindex.ai',
      'perplexity.ai',
      'mistral.ai',
    ],
  },
  {
    categoryId: 'ai-ml',
    secondaryCategoryId: 'education',
    strength: 'multi_purpose',
    domains: ['arxiv.org'],
  },
  {
    categoryId: 'education',
    secondaryCategoryId: 'ai-ml',
    strength: 'multi_purpose',
    domains: [
      'scholar.google.com',
      'wikipedia.org',
      'coursera.org',
      'edx.org',
      'khanacademy.org',
      'mit.edu',
      'stanford.edu',
      'brilliant.org',
      'udemy.com',
    ],
  },
  {
    categoryId: 'programming',
    strength: 'strong',
    domains: [
      'github.com',
      'gitlab.com',
      'bitbucket.org',
      'stackoverflow.com',
      'stackexchange.com',
      'npmjs.com',
      'pypi.org',
      'crates.io',
      'typescriptlang.org',
      'react.dev',
      'vitejs.dev',
      'dexie.org',
      'd3js.org',
      'recharts.org',
      'developer.chrome.com',
      'developer.mozilla.org',
      'spring.io',
      'nextjs.org',
      'tailwindcss.com',
      'nodejs.org',
      'python.org',
      'rust-lang.org',
      'go.dev',
      'codepen.io',
      'codesandbox.io',
    ],
  },
  {
    categoryId: 'technology',
    strength: 'strong',
    domains: [
      'vercel.com',
      'cloudflare.com',
      'aws.amazon.com',
      'cloud.google.com',
      'azure.microsoft.com',
      'kubernetes.io',
      'docker.com',
      'figma.com',
      'news.ycombinator.com',
      'techcrunch.com',
      'wired.com',
    ],
  },
  {
    categoryId: 'productivity',
    strength: 'strong',
    domains: [
      'notion.so',
      'linear.app',
      'todoist.com',
      'trello.com',
      'obsidian.md',
      'calendar.google.com',
      'docs.google.com',
      'asana.com',
      'clickup.com',
      'raycast.com',
    ],
  },
  {
    categoryId: 'business',
    strength: 'strong',
    domains: [
      'slack.com',
      'stripe.com',
      'pitch.com',
      'producthunt.com',
      'hbr.org',
      'salesforce.com',
      'hubspot.com',
      'zoom.us',
    ],
  },
  {
    categoryId: 'finance',
    strength: 'strong',
    domains: [
      'moneycontrol.com',
      'bloomberg.com',
      'wsj.com',
      'finance.yahoo.com',
      'morningstar.com',
      'robinhood.com',
      'zerodha.com',
      'groww.in',
      'investopedia.com',
      'ft.com',
      'tradingview.com',
    ],
  },
  {
    categoryId: 'news',
    strength: 'multi_purpose',
    domains: [
      'reuters.com',
      'apnews.com',
      'nytimes.com',
      'theverge.com',
      'arstechnica.com',
      'substack.com',
      'medium.com',
      'bbc.com',
      'theguardian.com',
      'economist.com',
    ],
  },
  {
    categoryId: 'entertainment',
    strength: 'multi_purpose',
    domains: [
      'youtube.com',
      'spotify.com',
      'netflix.com',
      'twitch.tv',
      'soundcloud.com',
      'vimeo.com',
      'imdb.com',
      'letterboxd.com',
    ],
  },
  {
    categoryId: 'shopping',
    strength: 'strong',
    domains: [
      'amazon.com',
      'amazon.in',
      'amazon.co.uk',
      'flipkart.com',
      'ebay.com',
      'etsy.com',
      'target.com',
      'bestbuy.com',
      'shopify.com',
      'myntra.com',
    ],
  },
  {
    categoryId: 'travel',
    strength: 'strong',
    domains: [
      'booking.com',
      'airbnb.com',
      'expedia.com',
      'maps.google.com',
      'flightaware.com',
      'skyscanner.com',
      'tripadvisor.com',
      'kayak.com',
      'makemytrip.com',
      'lonelyplanet.com',
    ],
  },
  {
    categoryId: 'health-fitness',
    strength: 'strong',
    domains: [
      'strava.com',
      'examine.com',
      'nih.gov',
      'pubmed.ncbi.nlm.nih.gov',
      'webmd.com',
      'myfitnesspal.com',
      'healthline.com',
      'mayoclinic.org',
    ],
  },
  {
    categoryId: 'social-media',
    strength: 'multi_purpose',
    domains: [
      'x.com',
      'twitter.com',
      'reddit.com',
      'linkedin.com',
      'threads.net',
      'bsky.app',
      'news.social',
      'instagram.com',
      'discord.com',
    ],
  },
  {
    categoryId: 'lifestyle',
    strength: 'strong',
    domains: [
      'nytimes.com/section/cooking',
      'seriouseats.com',
      'bonappetit.com',
      'goodreads.com',
      'architecturaldigest.com',
      'pinterest.com',
      'calm.com',
      'headspace.com',
    ],
  },
];

export function matchDomainRule(domain: string): DomainRuleMatch | null {
  const normalized = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!normalized) return null;

  for (const entry of DOMAIN_RULES) {
    for (const candidate of entry.domains) {
      if (normalized === candidate || normalized.endsWith(`.${candidate}`)) {
        return {
          categoryId: entry.categoryId,
          secondaryCategoryId: entry.secondaryCategoryId,
          strength: entry.strength,
          matchedPattern: candidate,
        };
      }
    }
  }

  return null;
}
