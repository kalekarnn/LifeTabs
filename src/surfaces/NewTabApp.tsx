import { ArrowUpRight, LayoutDashboard, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BrandMark } from '../components/shared/BrandMark';
import { formatRelativeTime } from '../components/shared/Formatters';
import { getBrowserDataProvider } from '../services/browser';
import { useAppStore } from '../store/useAppStore';

import type { MemoryItem } from '../types/lifetabs';
import { isSafeHttpUrl } from '../utils/url';

export function NewTabApp() {
  const { snapshot, settings, hydrate, subscribeUpdates, updateSettings } = useAppStore();
  const [now, setNow] = useState(() => new Date());
  const [filter, setFilter] = useState('');
  const [memoryMatches, setMemoryMatches] = useState<MemoryItem[] | null>(null);

  useEffect(() => {
    void hydrate();
    const unsub = subscribeUpdates();
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [hydrate, subscribeUpdates]);

  const provider = getBrowserDataProvider();

  useEffect(() => {
    const q = filter.trim();
    if (!q) {
      setMemoryMatches(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void provider
        .queryMemories({ search: q, sortBy: 'relevance', limit: 6 })
        .then((res) => {
          if (!cancelled) setMemoryMatches(res.items);
        })
        .catch(() => {
          if (!cancelled) setMemoryMatches([]);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [filter, provider]);

  const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateString = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const q = filter.trim().toLowerCase();
  const displayItems = q
    ? (memoryMatches ?? []).map((m) => ({
        key: m.normalizedUrl,
        url: m.url,
        title: m.title,
        domain: m.domain,
        time: m.lastVisitedAt,
        badge: m.isPinned ? 'Pinned' : m.isSaved ? 'Saved' : undefined,
      }))
    : (snapshot?.recentVisits ?? []).slice(0, 5).map((v, idx) => ({
        key: `${v.url}-${idx}`,
        url: v.url,
        title: v.title,
        domain: v.domain,
        time: v.visitTime,
        badge: undefined,
      }));

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex flex-col justify-between relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-96 opacity-50"
        style={{
          background:
            'radial-gradient(50% 90% at 50% 0%, rgba(99, 102, 241, 0.16) 0%, rgba(9, 10, 15, 0) 100%)',
        }}
        aria-hidden="true"
      />

      <header className="relative z-10 px-8 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <BrandMark size={24} />
          <span className="text-sm font-semibold tracking-tight text-zinc-200">
            LifeTabs
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void provider.openExtensionPage('options')}
            className="h-9 px-3 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] inline-flex items-center gap-1.5 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => void provider.openExtensionPage('dashboard')}
            className="h-9 px-3.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-medium text-zinc-100 inline-flex items-center gap-2 transition-colors"
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-indigo-400" />
            <span>Full Dashboard</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 max-w-2xl w-full mx-auto px-6 py-8 space-y-8">
        <div className="text-center space-y-2">
          <p className="text-6xl sm:text-7xl font-semibold tracking-tight font-mono tabular-nums text-zinc-100">
            {timeString}
          </p>
          <p className="text-sm text-zinc-400">{dateString}</p>
        </div>

        {!settings.newTabEnabled ? (
          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017]/80 px-6 py-5 text-center space-y-3">
            <p className="text-xs text-zinc-400">
              LifeTabs New Tab activity widgets are currently turned off in Settings.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void updateSettings({ newTabEnabled: true })}
                className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
              >
                Enable New Tab Search
              </button>
              <button
                type="button"
                onClick={() => void provider.openExtensionPage('dashboard')}
                className="h-8 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 transition-colors"
              >
                Open Dashboard
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search your local browsing memory..."
                aria-label="Search local browsing memory"
                className="w-full h-12 pl-11 pr-4 rounded-xl bg-[#0E1017] border border-white/[0.09] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500/60"
              />
            </div>

            {/* Daily Summary */}
            <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-zinc-400">
              <span>
                Visits today:{' '}
                <strong className="font-mono tabular-nums text-zinc-100 font-medium">
                  {snapshot?.totalVisits ?? 0}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Unique domains:{' '}
                <strong className="font-mono tabular-nums text-zinc-100 font-medium">
                  {snapshot?.uniqueDomains ?? 0}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Top category:{' '}
                <strong className="text-indigo-400 font-medium">
                  {snapshot?.topCategory?.name ?? '—'}
                </strong>
              </span>
            </div>

            {/* Insight Strip */}
            {snapshot?.insights && snapshot.insights.length > 0 && (
              <div className="rounded-xl border border-white/[0.07] bg-[#0E1017]/80 px-5 py-3.5 text-center">
                <p className="text-xs text-zinc-200">{snapshot.insights[0].title}</p>
              </div>
            )}

            {/* Recent Domains & Memory Search Results */}
            <div className="rounded-xl border border-white/[0.07] bg-[#0E1017]/90 divide-y divide-white/[0.05]">
              {displayItems.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-zinc-500 space-y-2">
                  <p>
                    {q
                      ? `No local pages or saved memories match "${filter}".`
                      : settings.consentGranted
                      ? 'Your local store is ready. New visits will appear here as you browse.'
                      : 'Complete history onboarding in the Dashboard to view recent activity here.'}
                  </p>
                  {!q && !settings.consentGranted && (
                    <button
                      type="button"
                      onClick={() => void provider.openExtensionPage('dashboard')}
                      className="text-indigo-400 hover:text-indigo-300 font-medium"
                    >
                      Open Setup in Dashboard
                    </button>
                  )}
                </div>
              ) : (
                displayItems.map((entry) =>
                  isSafeHttpUrl(entry.url) ? (
                    <a
                      key={entry.key}
                      href={entry.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors group"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-200 group-hover:text-indigo-300 truncate transition-colors">
                          {entry.title}
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {entry.domain}
                          {entry.badge ? ` · ${entry.badge}` : ''} · {formatRelativeTime(entry.time)}
                        </p>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 shrink-0" />
                    </a>
                  ) : (
                    <div
                      key={entry.key}
                      className="px-5 py-3 flex items-center justify-between gap-4 opacity-75"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-300 truncate">{entry.title}</p>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {entry.domain}
                          {entry.badge ? ` · ${entry.badge}` : ''} · {formatRelativeTime(entry.time)}
                        </p>
                      </div>
                    </div>
                  )
                )
              )}
            </div>
          </>
        )}
      </main>

      <footer className="relative z-10 px-8 py-5 text-center text-[11px] text-zinc-600">
        Your digital life, beautifully understood · Local-first on-device storage
      </footer>
    </div>
  );
}
