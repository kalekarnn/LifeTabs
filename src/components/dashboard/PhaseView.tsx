import { Award, Bookmark, Compass, MessageSquareText, Network } from 'lucide-react';
import type { DashboardRoute } from '../../types/lifetabs';

interface PhaseViewProps {
  route: Exclude<DashboardRoute, 'today' | 'settings'>;
  onReturnToday: () => void;
}

const PHASE_DETAILS: Record<
  Exclude<DashboardRoute, 'today' | 'settings'>,
  {
    title: string;
    phase: string;
    summary: string;
    capabilities: string[];
    icon: typeof Network;
  }
> = {
  universe: {
    title: 'My Universe',
    phase: 'Visual Knowledge Graph',
    summary:
      'An interactive 2D D3.js force-directed constellation connecting your categories, domains, and emerging topics with zoom, pan, and frequency clustering.',
    capabilities: [
      'Category, domain, and topic node hierarchy with visit-scaled sizing',
      'Interactive zoom, pan, node inspection drawer, and search highlighting',
      '100% local rendering from IndexedDB relationships',
    ],
    icon: Network,
  },
  memory: {
    title: 'My Memory',
    phase: 'Personal Knowledge Base',
    summary:
      'Searchable personal browsing recall for finding articles, tutorials, and research sessions without leaving your device.',
    capabilities: [
      'Full-text local search across titles, domains, and personal tags',
      'Related browsing sessions and pinned important memories',
      'Optional AI-assisted recall (off by default, requires explicit opt-in)',
    ],
    icon: Bookmark,
  },
  journey: {
    title: 'My Journey',
    phase: 'Exploration Milestones',
    summary:
      'Meaningful exploration milestones that reward curiosity, topic breadth, and steady learning habits—never excessive screen time.',
    capabilities: [
      'Exploration streaks and weekly consistency tracking',
      'Milestones such as First Steps, Discoverer, and Curious Mind',
      'Local achievement progress stored in IndexedDB',
    ],
    icon: Award,
  },
  discover: {
    title: 'Discover',
    phase: 'Weekly & Monthly Intelligence',
    summary:
      'Longer-horizon patterns surfaced from your local browsing history, including emerging topics, revisited domains, and weekly summaries.',
    capabilities: [
      'New domains discovered and websites revisited after a long gap',
      'Growing categories and weekly/monthly exploration summaries',
      'Strict data sufficiency checks before surfacing any trend',
    ],
    icon: Compass,
  },
  assistant: {
    title: 'LifeTabs AI',
    phase: 'Personal Browsing Assistant',
    summary:
      'Conversational local-first personal browsing assistant with verified source cards and offline retrieval.',
    capabilities: [
      'Natural-language search across visits, topics, domains, and saved memories',
      'Offline-first local answer generation with strict source verification',
      'Optional AI Assistant strictly disabled until explicitly opted in',
    ],
    icon: MessageSquareText,
  },
};

export function PhaseView({ route, onReturnToday }: PhaseViewProps) {
  const info = PHASE_DETAILS[route];
  const Icon = info.icon;

  return (
    <div className="max-w-2xl mx-auto mt-8 rounded-xl border border-white/[0.07] bg-[#0E1017] p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-100">{info.title}</h1>
            <p className="text-xs font-mono text-zinc-500 mt-0.5">{info.phase}</p>
          </div>
        </div>
      </div>

      <p className="text-sm text-zinc-300 leading-relaxed">{info.summary}</p>

      <div className="border-t border-white/[0.06] pt-5 space-y-2.5">
        <p className="text-xs font-medium text-zinc-400">Local capabilities</p>
        <ul className="space-y-2 text-xs text-zinc-400">
          {info.capabilities.map((cap) => (
            <li key={cap} className="flex items-baseline gap-2.5">
              <span className="text-indigo-400" aria-hidden="true">·</span>
              <span>{cap}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={onReturnToday}
          className="h-9 px-4 rounded-lg bg-white/[0.07] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-medium text-zinc-100 transition-colors"
        >
          Back to Today
        </button>
      </div>
    </div>
  );
}
