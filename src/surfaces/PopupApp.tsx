import { ExternalLink, Pause, Play, SlidersHorizontal } from 'lucide-react';
import { useEffect } from 'react';
import { BrandMark } from '../components/shared/BrandMark';
import { formatRelativeTime } from '../components/shared/Formatters';
import { getBrowserDataProvider } from '../services/browser';
import { useAppStore } from '../store/useAppStore';
import type { CollectionStatus } from '../types/lifetabs';

const STATUS_DISPLAY: Record<CollectionStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  disabled: 'Off',
  permission_required: 'Setup Needed',
  importing: 'Importing',
  error: 'Error',
};

export function PopupApp() {
  const {
    snapshot,
    settings,
    collectionStatus,
    activeTab,
    loading,
    hydrate,
    subscribeUpdates,
    toggleTrackingPause,
  } = useAppStore();

  useEffect(() => {
    void hydrate();
    return subscribeUpdates();
  }, [hydrate, subscribeUpdates]);

  const provider = getBrowserDataProvider();

  return (
    <div className="w-[380px] max-w-full min-h-[520px] bg-[#090A0F] text-zinc-100 flex flex-col justify-between border border-white/[0.08]">
      <div className="p-4 space-y-4">
        {/* Popup Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandMark size={22} />
            <div>
              <span className="block text-sm font-semibold tracking-tight text-zinc-100 leading-none">
                LifeTabs
              </span>
              <span className="block text-[10px] text-zinc-500 mt-0.5">
                {STATUS_DISPLAY[collectionStatus]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void toggleTrackingPause()}
            disabled={!settings.collectionEnabled || !settings.consentGranted}
            title={settings.trackingPaused ? 'Resume collection' : 'Pause collection'}
            aria-label={settings.trackingPaused ? 'Resume collection' : 'Pause collection'}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 border transition-colors disabled:opacity-50 ${
              settings.trackingPaused
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
            }`}
          >
            {settings.trackingPaused ? (
              <>
                <Play className="w-3 h-3" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="w-3 h-3" />
                <span>Pause</span>
              </>
            )}
          </button>
        </header>

        {/* Active Tab Context */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0E1017] px-3.5 py-2.5">
          <p className="text-[11px] text-zinc-500">Current Tab</p>
          {activeTab ? (
            <div className="mt-0.5">
              <p className="text-xs font-medium text-zinc-200 truncate">{activeTab.title}</p>
              <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                {activeTab.domain}
              </p>
            </div>
          ) : (
            <p className="text-xs text-zinc-400 mt-0.5">Private or internal browser tab</p>
          )}
        </div>

        {/* Today's Metrics */}
        {loading && !snapshot ? (
          <div className="h-20 rounded-lg bg-[#0E1017] border border-white/[0.06] animate-pulse" />
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-white/[0.07] bg-[#0E1017] p-3">
              <p className="text-[11px] text-zinc-500">Visits Today</p>
              <p className="text-base font-semibold font-mono tabular-nums text-zinc-100 mt-0.5">
                {snapshot?.totalVisits ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0E1017] p-3">
              <p className="text-[11px] text-zinc-500">Domains</p>
              <p className="text-base font-semibold font-mono tabular-nums text-zinc-100 mt-0.5">
                {snapshot?.uniqueDomains ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0E1017] p-3">
              <p className="text-[11px] text-zinc-500">Top Site</p>
              <p className="text-xs font-semibold text-indigo-400 mt-1.5 truncate">
                {snapshot?.mostVisitedDomain?.displayName ?? '—'}
              </p>
            </div>
          </div>
        )}

        {/* Top 3 Websites */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0E1017] p-3.5 space-y-3">
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-semibold text-zinc-200">Top 3 Websites</p>
            <span className="text-[11px] text-zinc-500 font-mono">
              {snapshot?.syncState.lastSuccessfulSyncTimestamp
                ? `Synced ${formatRelativeTime(snapshot.syncState.lastSuccessfulSyncTimestamp)}`
                : 'Not synced'}
            </span>
          </div>

          {!snapshot || snapshot.topDomains.length === 0 ? (
            <p className="text-xs text-zinc-500 py-3">
              {collectionStatus === 'permission_required'
                ? 'Open the dashboard to grant history access and import your visits.'
                : 'No visits recorded today yet.'}
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {snapshot.topDomains.slice(0, 3).map((dom) => (
                <div key={dom.domain} className="py-2 flex items-center justify-between text-xs">
                  <span className="text-zinc-300 truncate">{dom.domain}</span>
                  <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                    {dom.visitCount} {dom.visitCount === 1 ? 'visit' : 'visits'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <footer className="p-4 pt-3 border-t border-white/[0.06] flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void provider.openExtensionPage('dashboard')}
          className="flex-1 h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <span>Open Dashboard</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void provider.openExtensionPage('options')}
          aria-label="Open settings"
          className="h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Settings</span>
        </button>
      </footer>
    </div>
  );
}
