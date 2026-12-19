import { useEffect } from 'react';
import { useAppStore } from './store/useAppStore';
import { DashboardApp } from './surfaces/DashboardApp';
import { NewTabApp } from './surfaces/NewTabApp';
import { OptionsApp } from './surfaces/OptionsApp';
import { PopupApp } from './surfaces/PopupApp';
import type { PreviewSurface } from './types/lifetabs';

const SURFACES: Array<{ id: PreviewSurface; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'popup', label: 'Extension Popup' },
  { id: 'newtab', label: 'New Tab' },
  { id: 'options', label: 'Options' },
];

export default function App() {
  const { mode, environmentLabel, previewSurface, setPreviewSurface } = useAppStore();

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<PreviewSurface>;
      if (custom.detail) {
        setPreviewSurface(custom.detail);
      }
    };
    window.addEventListener('lifetabs:preview-surface', handler);
    return () => window.removeEventListener('lifetabs:preview-surface', handler);
  }, [setPreviewSurface]);

  if (import.meta.env.PROD || mode === 'extension') {
    return <DashboardApp />;
  }

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex flex-col">
      {/* AI Studio Preview Mode Bar — omitted from compiled Chrome Extension entry points */}
      <div className="h-10 px-4 border-b border-white/[0.08] bg-[#06070B] flex items-center justify-between gap-4 text-[11px] shrink-0">
        <div className="flex items-center gap-2 text-zinc-400 truncate">
          <span className="font-medium text-amber-300">Preview Mode</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{environmentLabel}</span>
        </div>

        <div
          role="group"
          aria-label="Inspect extension entry surface"
          className="flex items-center gap-1 p-0.5 rounded-md bg-white/[0.04] border border-white/[0.06]"
        >
          {SURFACES.map((surface) => {
            const active = previewSurface === surface.id;
            return (
              <button
                key={surface.id}
                type="button"
                onClick={() => setPreviewSurface(surface.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {surface.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1">
        {previewSurface === 'dashboard' && <DashboardApp />}
        {previewSurface === 'newtab' && <NewTabApp />}
        {previewSurface === 'options' && <OptionsApp />}
        {previewSurface === 'popup' && (
          <div className="min-h-[calc(100vh-40px)] flex flex-col items-center justify-center p-6 bg-[#07080D]">
            <p className="text-xs text-zinc-500 mb-4">
              Simulated Chrome Toolbar Popup Viewport (380 × 520)
            </p>
            <div className="rounded-xl overflow-hidden shadow-2xl shadow-black/70">
              <PopupApp />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
