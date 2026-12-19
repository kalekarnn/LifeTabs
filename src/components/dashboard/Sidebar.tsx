import {
  Award,
  Bookmark,
  Compass,
  MessageSquareText,
  Network,
  Pause,
  Play,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, type ComponentType } from 'react';
import type { DashboardRoute, RuntimeMode } from '../../types/lifetabs';
import { BrandMark } from '../shared/BrandMark';

interface SidebarProps {
  activeRoute: DashboardRoute;
  onSelectRoute: (route: DashboardRoute) => void;
  mode: RuntimeMode;
  collectionEnabled: boolean;
  trackingPaused: boolean;
  onTogglePause: () => void;
  totalVisits: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  id: DashboardRoute;
  label: string;
  phaseHint?: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'today', label: 'Today', icon: Sun },
  { id: 'universe', label: 'My Universe', icon: Network },
  { id: 'memory', label: 'My Memory', icon: Bookmark },
  { id: 'journey', label: 'My Journey', icon: Award },
  { id: 'discover', label: 'Discover', icon: Compass },
  { id: 'assistant', label: 'LifeTabs AI', icon: MessageSquareText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeRoute,
  onSelectRoute,
  mode,
  collectionEnabled,
  trackingPaused,
  onTogglePause,
  totalVisits,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (route: DashboardRoute) => {
    onSelectRoute(route);
    onCloseMobile?.();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-white/[0.07] bg-[#0B0C12] flex flex-col justify-between min-h-screen select-none transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 space-y-7">
          {/* Brand Lockup */}
          <div className="flex items-center justify-between gap-2 px-2">
            <div className="flex items-center gap-3 min-w-0">
              <BrandMark size={28} />
              <div className="min-w-0">
                <span className="block text-[15px] font-semibold tracking-tight text-zinc-100 whitespace-nowrap">
                  LifeTabs
                </span>
                <span className="block text-[11px] text-zinc-500 whitespace-nowrap truncate">
                  {mode === 'extension' ? 'Local Chrome Vault' : 'Preview Workspace'}
                </span>
              </div>
            </div>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Primary navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isActive
                      ? 'bg-white/[0.08] text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
                  }`}
                >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-indigo-400' : 'text-zinc-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.phaseHint && (
                  <span className="text-[10px] font-mono text-zinc-600 shrink-0">
                    {item.phaseHint}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Capture Status & Quick Pause */}
      <div className="p-4 border-t border-white/[0.06] space-y-3">
        <div className="px-2 flex items-center justify-between text-xs text-zinc-400">
          <span>Stored visits</span>
          <span className="font-mono tabular-nums text-zinc-200">{totalVisits}</span>
        </div>

        <button
          type="button"
          onClick={onTogglePause}
          disabled={!collectionEnabled}
          className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 ${
            !collectionEnabled
              ? 'bg-white/[0.02] border-white/[0.06] text-zinc-500'
              : trackingPaused
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/15'
              : 'bg-white/[0.03] border-white/[0.08] text-zinc-300 hover:bg-white/[0.06]'
          }`}
        >
          {!collectionEnabled ? (
            <span>Collection Off</span>
          ) : trackingPaused ? (
            <>
              <Play className="w-3.5 h-3.5" />
              <span>Resume Capture</span>
            </>
          ) : (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pause Capture</span>
            </>
          )}
        </button>
      </div>
    </aside>
    </>
  );
}
