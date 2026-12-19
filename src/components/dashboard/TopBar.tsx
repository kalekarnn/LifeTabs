import { Calendar, Menu, RefreshCw, Search, Settings } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  CollectionStatus,
  DashboardRoute,
  DateFilterState,
  DateRangePreset,
} from '../../types/lifetabs';
import { formatRelativeTime, toLocalDateInputValue } from '../shared/Formatters';

interface TopBarProps {
  activeRoute: DashboardRoute;
  dateFilter: DateFilterState;
  onChangeDateFilter: (filter: DateFilterState) => void;
  searchQuery: string;
  onChangeSearch: (query: string) => void;
  collectionStatus: CollectionStatus;
  lastSyncedAt: number;
  syncing: boolean;
  onSync: () => void;
  onOpenSettings: () => void;
  onOpenMobileMenu?: () => void;
}

const PRESET_OPTIONS: Array<{ id: Exclude<DateRangePreset, 'custom'>; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'all', label: 'All' },
];

const STATUS_LABELS: Record<CollectionStatus, { text: string; tone: string }> = {
  active: { text: 'Active', tone: 'text-emerald-400' },
  paused: { text: 'Paused', tone: 'text-amber-300' },
  disabled: { text: 'Collection Off', tone: 'text-zinc-500' },
  permission_required: { text: 'Permission Required', tone: 'text-amber-400' },
  importing: { text: 'Importing History', tone: 'text-indigo-400' },
  error: { text: 'Sync Error', tone: 'text-red-400' },
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function TopBar({
  activeRoute,
  dateFilter,
  onChangeDateFilter,
  searchQuery,
  onChangeSearch,
  collectionStatus,
  lastSyncedAt,
  syncing,
  onSync,
  onOpenSettings,
  onOpenMobileMenu,
}: TopBarProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(
    () => dateFilter.customStart ?? toLocalDateInputValue(Date.now() - 6 * 24 * 60 * 60 * 1000)
  );
  const [draftEnd, setDraftEnd] = useState(
    () => dateFilter.customEnd ?? toLocalDateInputValue(Date.now())
  );
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!customOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setCustomOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [customOpen]);

  const todayLabel = new Date().toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const statusMeta = STATUS_LABELS[collectionStatus];

  const handleApplyCustom = () => {
    const start = draftStart <= draftEnd ? draftStart : draftEnd;
    const end = draftStart <= draftEnd ? draftEnd : draftStart;
    onChangeDateFilter({
      preset: 'custom',
      customStart: start,
      customEnd: end,
    });
    setCustomOpen(false);
  };

  return (
    <header className="min-h-16 py-2.5 px-6 lg:px-8 border-b border-white/[0.07] bg-[#090A0F]/85 backdrop-blur-md flex flex-wrap items-center justify-between gap-4 sticky top-0 z-20">
      {/* Zone 1: Greeting, Date & Collection Status */}
      <div className="flex items-center gap-3 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden h-9 w-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] flex items-center justify-center text-zinc-300 shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <div className="min-w-0">
        <p className="text-sm font-semibold text-zinc-100 truncate">
          {activeRoute === 'today'
            ? getGreeting()
            : activeRoute === 'universe'
            ? 'My Universe'
            : activeRoute === 'memory'
            ? 'My Memory'
            : activeRoute === 'journey'
            ? 'My Journey'
            : activeRoute === 'discover'
            ? 'Discover'
            : activeRoute === 'assistant'
            ? 'LifeTabs AI'
            : 'Settings & Privacy'}
        </p>
        <p className="text-[11px] text-zinc-500 whitespace-nowrap">
          <span>{todayLabel}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span className={statusMeta.tone}>{statusMeta.text}</span>
          {lastSyncedAt > 0 && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono">Synced {formatRelativeTime(lastSyncedAt)}</span>
            </>
          )}
        </p>
        </div>
      </div>

      {/* Zone 2: Search & Date Range Presets */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative hidden sm:block w-48 lg:w-60">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Search domains or titles..."
            aria-label="Search domains or page titles"
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#11131B] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500/60"
          />
        </div>

        <div className="relative" ref={popoverRef}>
          <div
            role="group"
            aria-label="Date range filter"
            className="flex items-center p-1 rounded-lg bg-[#11131B] border border-white/[0.07]"
          >
            {PRESET_OPTIONS.map((opt) => {
              const active = dateFilter.preset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setCustomOpen(false);
                    onChangeDateFilter({ preset: opt.id });
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    active
                      ? 'bg-white/[0.11] text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setCustomOpen((v) => !v)}
              aria-expanded={customOpen}
              className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                dateFilter.preset === 'custom'
                  ? 'bg-white/[0.11] text-indigo-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Calendar className="w-3 h-3" />
              <span>Custom</span>
            </button>
          </div>

          {customOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-xl border border-white/[0.1] bg-[#10121B] p-4 shadow-2xl space-y-3 z-30">
              <p className="text-xs font-semibold text-zinc-200">Custom Date Range</p>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400 block">Start</span>
                  <input
                    type="date"
                    value={draftStart}
                    max={toLocalDateInputValue(Date.now())}
                    onChange={(e) => setDraftStart(e.target.value)}
                    className="w-full h-8 px-2 rounded-md bg-[#090A0F] border border-white/[0.1] text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-zinc-400 block">End</span>
                  <input
                    type="date"
                    value={draftEnd}
                    max={toLocalDateInputValue(Date.now())}
                    onChange={(e) => setDraftEnd(e.target.value)}
                    className="w-full h-8 px-2 rounded-md bg-[#090A0F] border border-white/[0.1] text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
                  />
                </label>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCustomOpen(false)}
                  className="h-8 px-3 rounded-md text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyCustom}
                  className="h-8 px-3 rounded-md bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
                >
                  Apply Range
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Zone 3: Sync & Settings */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onSync}
          disabled={syncing}
          aria-label="Synchronize history"
          className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span className="hidden md:inline">{syncing ? 'Syncing' : 'Sync'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          className="h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Settings className="w-3.5 h-3.5 text-zinc-400" />
          <span className="hidden lg:inline">Settings</span>
        </button>
      </div>
    </header>
  );
}
