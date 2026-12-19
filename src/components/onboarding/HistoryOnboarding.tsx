import { CheckCircle2, Database, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import type { ImportProgress, RuntimeMode } from '../../types/lifetabs';
import { BrandMark } from '../shared/BrandMark';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';

interface HistoryOnboardingProps {
  mode: RuntimeMode;
  hasPermission: boolean;
  defaultImportDays: number;
  syncing: boolean;
  importProgress: ImportProgress | null;
  error: string | null;
  onRequestPermission: () => Promise<boolean>;
  onStartImport: (days: number) => Promise<boolean>;
  onCancelImport: () => void;
  onSkipToDashboard?: () => void;
}

const IMPORT_PERIOD_OPTIONS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days (Recommended)' },
  { days: 180, label: '180 days' },
  { days: 365, label: '365 days' },
];

export function HistoryOnboarding({
  mode,
  hasPermission,
  defaultImportDays,
  syncing,
  importProgress,
  error,
  onRequestPermission,
  onStartImport,
  onCancelImport,
  onSkipToDashboard,
}: HistoryOnboardingProps) {
  const [selectedDays, setSelectedDays] = useState<number>(defaultImportDays || 90);
  const [consentChecked, setConsentChecked] = useState<boolean>(false);

  const isCompleted = importProgress?.syncStatus === 'completed';

  const handleBeginSync = async () => {
    if (!hasPermission) {
      const granted = await onRequestPermission();
      if (!granted) return;
    }
    await onStartImport(selectedDays);
  };

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex items-center justify-center p-6">
      <div className="max-w-2xl w-full space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandMark size={30} />
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
                Welcome to LifeTabs
              </h1>
              <p className="text-xs text-zinc-400">
                Your digital life, beautifully understood
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-zinc-500">
            {mode === 'extension' ? 'Local Vault Setup' : 'Preview Onboarding'}
          </span>
        </div>

        <Card>
          <CardContent className="p-6 space-y-6">
            {/* Privacy Architecture Explanation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-white/[0.06] bg-[#11131B] p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                  <Database className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Stored strictly on-device</span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  All imported visits, domains, and sessions live inside your browser&apos;s local IndexedDB database. Nothing is uploaded.
                </p>
              </div>

              <div className="rounded-lg border border-white/[0.06] bg-[#11131B] p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                  <Lock className="w-3.5 h-3.5 text-sky-400" />
                  <span>Privacy filters built in</span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Tracking parameters, credentials, fragments, and incognito windows are excluded automatically.
                </p>
              </div>
            </div>

            {/* Permission Status */}
            <div className="rounded-lg border border-white/[0.07] bg-[#11131B] p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-zinc-100">
                  Chrome History Access
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {hasPermission
                    ? 'Browser history permission is granted and ready for local import.'
                    : 'Permission is required to read your past visits into local storage.'}
                </p>
              </div>
              {hasPermission ? (
                <span className="text-xs font-medium text-emerald-400 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Granted</span>
                </span>
              ) : (
                <Button variant="secondary" onClick={() => void onRequestPermission()}>
                  Grant History Access
                </Button>
              )}
            </div>

            {/* Period Selection */}
            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-zinc-200">
                Select history import period
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {IMPORT_PERIOD_OPTIONS.map((opt) => {
                  const active = selectedDays === opt.days;
                  return (
                    <button
                      key={opt.days}
                      type="button"
                      disabled={syncing}
                      onClick={() => setSelectedDays(opt.days)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-indigo-600/20 border-indigo-500 text-zinc-100'
                          : 'bg-[#11131B] border-white/[0.07] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.days} days
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-zinc-500">
                Default: 90 days. You can adjust retention or delete stored records anytime in Settings.
              </p>
            </div>

            {/* Explicit Consent Checkbox */}
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={consentChecked}
                disabled={syncing}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#11131B] accent-indigo-600"
              />
              <span className="text-xs text-zinc-300 leading-relaxed">
                I approve importing my selected Chrome browsing history locally onto this device and enabling incremental visit indexing.
              </span>
            </label>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-red-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Live Progress */}
            {importProgress && (
              <div className="rounded-lg border border-white/[0.08] bg-[#11131B] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200 font-medium">
                    {importProgress.statusText}
                  </span>
                  <span className="font-mono tabular-nums text-indigo-400">
                    {importProgress.percent}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 transition-all duration-200"
                    style={{ width: `${Math.max(3, importProgress.percent)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500">
                  <span>Processed: {importProgress.processed}</span>
                  <span>Unique visits saved: {importProgress.imported}</span>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
              <div>
                {onSkipToDashboard && (
                  <Button variant="ghost" onClick={onSkipToDashboard} disabled={syncing}>
                    Return to Preview
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                {syncing && (
                  <Button variant="secondary" onClick={onCancelImport}>
                    Cancel Import
                  </Button>
                )}

                {!isCompleted && (
                  <Button
                    variant="primary"
                    disabled={!consentChecked || syncing}
                    onClick={() => void handleBeginSync()}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    <span>
                      {syncing
                        ? 'Importing History...'
                        : `Import Last ${selectedDays} Days`}
                    </span>
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
