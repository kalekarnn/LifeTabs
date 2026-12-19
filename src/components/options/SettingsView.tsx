import { Download, Plus, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  fetchGeminiProxyHealth,
  type GeminiProxyHealthStatus,
} from '../../services/assistant/gemini-proxy-transport';
import type {
  BackupImportMode,
  BackupImportResult,
  BackupValidationResult,
} from '../../services/browser/BrowserDataProvider';
import {
  DEFAULT_GEMINI_MODEL_ID,
  SUPPORTED_GEMINI_MODELS,
  type AssistantSettings,
  type DiscoveryFrequency,
  type DiscoveryPreferences,
  type ExtensionSettings,
  type GeminiModelId,
  type RuntimeMode,
} from '../../types/lifetabs';
import { domainExclusionSchema } from '../../utils/url';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';
import { Input } from '../ui/Input';
import { Switch } from '../ui/Switch';

interface SettingsViewProps {
  mode: RuntimeMode;
  settings: ExtensionSettings;
  discoveryPreferences?: DiscoveryPreferences;
  assistantSettings?: AssistantSettings;
  onUpdateSettings: (partial: Partial<ExtensionSettings>) => Promise<void>;
  onUpdateDiscoveryPreferences?: (partial: Partial<DiscoveryPreferences>) => Promise<void>;
  onClearDiscoveryHistory?: () => Promise<void>;
  onUpdateAssistantSettings?: (partial: Partial<AssistantSettings>) => Promise<void>;
  onClearAssistantConversations?: () => Promise<void>;
  onExportData: () => Promise<string>;
  onValidateBackup?: (json: string) => Promise<BackupValidationResult>;
  onImportData?: (json: string, mode: BackupImportMode) => Promise<BackupImportResult>;
  onClearData: () => Promise<void>;
}

const PERMISSION_EXPLANATIONS = [
  {
    name: 'history (optional)',
    purpose: 'Requested only with your explicit consent to import past browsing visits locally.',
  },
  {
    name: 'storage',
    purpose: 'Stores your preferences, excluded domains, and sync checkpoints on-device.',
  },
  {
    name: 'alarms',
    purpose: 'Runs periodic retention cleanup and local refresh checks without staying resident.',
  },
  {
    name: 'activeTab',
    purpose: 'Reads only the active tab domain and title when you open the LifeTabs popup.',
  },
  {
    name: 'idle',
    purpose: 'Pauses active session tracking when your computer is idle or locked.',
  },
];

function GeminiProxyStatusRow() {
  const [health, setHealth] = useState<GeminiProxyHealthStatus | null>(null);
  const [checking, setChecking] = useState(false);

  const checkHealth = async () => {
    setChecking(true);
    const result = await fetchGeminiProxyHealth();
    setHealth(result);
    setChecking(false);
  };

  useEffect(() => {
    void checkHealth();
  }, []);

  let statusText = 'Checking backend proxy…';
  let statusColor = 'text-zinc-400';
  if (health) {
    if (!health.reachable) {
      statusText = 'Backend unavailable';
      statusColor = 'text-amber-300';
    } else if (!health.geminiConfigured) {
      statusText = 'Not configured (GEMINI_API_KEY missing on server)';
      statusColor = 'text-amber-300';
    } else {
      statusText = 'Proxy configured · unverified (no live request verified yet)';
      statusColor = 'text-indigo-300';
    }
  }

  return (
    <div className="p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-zinc-100">Gemini Connection Status</p>
        <p className={`text-xs font-mono ${statusColor}`}>{statusText}</p>
        {health?.error && (
          <p className="text-[11px] text-zinc-500">{health.error}</p>
        )}
      </div>
      <Button variant="secondary" size="sm" onClick={() => void checkHealth()} disabled={checking}>
        {checking ? 'Checking…' : 'Check Status'}
      </Button>
    </div>
  );
}

export function SettingsView({
  mode,
  settings,
  discoveryPreferences,
  assistantSettings,
  onUpdateSettings,
  onUpdateDiscoveryPreferences,
  onClearDiscoveryHistory,
  onUpdateAssistantSettings,
  onClearAssistantConversations,
  onExportData,
  onValidateBackup,
  onImportData,
  onClearData,
}: SettingsViewProps) {
  const [domainInput, setDomainInput] = useState('');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmResetOnboarding, setConfirmResetOnboarding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingBackupJson, setPendingBackupJson] = useState<string | null>(null);
  const [backupValidation, setBackupValidation] = useState<BackupValidationResult | null>(null);
  const [confirmReplaceBackup, setConfirmReplaceBackup] = useState(false);
  const [importingBackup, setImportingBackup] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = domainExclusionSchema.safeParse(domainInput);
    if (!result.success) {
      setDomainError(result.error.issues[0]?.message ?? 'Invalid domain.');
      return;
    }
    setDomainError(null);
    const cleaned = result.data;
    if (settings.excludedDomains.includes(cleaned)) {
      setDomainInput('');
      return;
    }
    await onUpdateSettings({
      excludedDomains: [...settings.excludedDomains, cleaned],
    });
    setDomainInput('');
  };

  const handleRemoveDomain = async (domain: string) => {
    await onUpdateSettings({
      excludedDomains: settings.excludedDomains.filter((d) => d !== domain),
    });
  };

  const handleExport = async () => {
    const json = await onExportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lifetabs-export-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showNotice('Local JSON archive exported.');
  };

  const handleConfirmClear = async () => {
    await onClearData();
    setConfirmClear(false);
    showNotice('All locally stored visits and aggregates have been deleted.');
  };

  const handleResetOnboarding = async () => {
    await onUpdateSettings({ consentGranted: false });
    setConfirmResetOnboarding(false);
    showNotice('Onboarding consent state reset.');
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onValidateBackup) return;
    const text = await file.text();
    const validation = await onValidateBackup(text);
    setPendingBackupJson(validation.valid ? text : null);
    setBackupValidation(validation);
    setConfirmReplaceBackup(false);
  };

  const handleExecuteImport = async (importMode: BackupImportMode) => {
    if (!pendingBackupJson || !onImportData) return;
    setImportingBackup(true);
    try {
      const res = await onImportData(pendingBackupJson, importMode);
      setPendingBackupJson(null);
      setBackupValidation(null);
      setConfirmReplaceBackup(false);
      showNotice(
        `Backup restored (${res.mode}): ${res.importedVisits} visits, ${res.importedMemories} memories, ${res.importedNotes} notes imported.`
      );
    } finally {
      setImportingBackup(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
          Settings & Privacy
        </h1>
        <p className="text-xs text-zinc-400 mt-0.5">
          All browsing data stays on this device ({mode === 'extension' ? 'IndexedDB + chrome.storage.local' : 'Preview Session'}).
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
          {notice}
        </div>
      )}

      {/* Collection & Experience */}
      <Card className="divide-y divide-white/[0.06]">
        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Enable Local Collection</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Master switch for local visit indexing and session summaries
            </p>
          </div>
          <Switch
            checked={settings.collectionEnabled}
            onCheckedChange={(v) => void onUpdateSettings({ collectionEnabled: v })}
            ariaLabel="Enable local collection"
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Pause Collection</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Temporarily pause recording without changing exclusions
            </p>
          </div>
          <Switch
            checked={settings.trackingPaused}
            onCheckedChange={(v) => void onUpdateSettings({ trackingPaused: v })}
            ariaLabel="Pause collection"
            accent="amber"
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Custom New Tab Page</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Show your local search and daily summary on new Chrome tabs
            </p>
          </div>
          <Switch
            checked={settings.newTabEnabled}
            onCheckedChange={(v) => void onUpdateSettings({ newTabEnabled: v })}
            ariaLabel="Toggle custom New Tab page"
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">History Import Range</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Lookback window used during initial browser history import
            </p>
          </div>
          <select
            value={settings.importRangeDays}
            onChange={(e) =>
              void onUpdateSettings({ importRangeDays: Number(e.target.value) })
            }
            aria-label="History import range"
            className="h-9 px-3 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
          >
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
            <option value={90}>90 days (Default)</option>
            <option value={180}>180 days</option>
            <option value={365}>365 days</option>
          </select>
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Local Data Retention</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Automatically prune detailed visit logs older than this period
            </p>
          </div>
          <select
            value={settings.retentionDays}
            onChange={(e) =>
              void onUpdateSettings({ retentionDays: Number(e.target.value) })
            }
            aria-label="Local data retention"
            className="h-9 px-3 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
          >
            <option value={30}>30 days</option>
            <option value={90}>90 days</option>
            <option value={180}>180 days</option>
            <option value={365}>365 days</option>
          </select>
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Theme & Reduced Motion</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Minimize motion transitions across dashboards and graphs
            </p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={settings.theme}
              onChange={(e) =>
                void onUpdateSettings({ theme: e.target.value as 'dark' | 'system' })
              }
              aria-label="Theme preference"
              className="h-9 px-3 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="dark">Obsidian Dark</option>
              <option value="system">Match System</option>
            </select>
            <Switch
              checked={settings.reducedMotion}
              onCheckedChange={(v) => void onUpdateSettings({ reducedMotion: v })}
              ariaLabel="Reduced motion"
            />
          </div>
        </div>
      </Card>

      {/* My Journey Preferences */}
      <Card className="divide-y divide-white/[0.06]">
        <div className="p-5">
          <h2 className="text-sm font-semibold text-zinc-100">My Journey Preferences</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Control local streak calculations, achievement notifications, and historical import inclusion
          </p>
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Pause Journey Tracking</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Freeze streak updates and new achievement unlocks without deleting existing progress
            </p>
          </div>
          <Switch
            checked={settings.journeyPaused}
            onCheckedChange={(v) => void onUpdateSettings({ journeyPaused: v })}
            ariaLabel="Pause journey tracking"
            accent="amber"
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Achievement Unlock Notifications</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Show subtle non-blocking celebration banners inside My Journey when badges unlock
            </p>
          </div>
          <Switch
            checked={settings.journeyNotificationsEnabled}
            onCheckedChange={(v) => void onUpdateSettings({ journeyNotificationsEnabled: v })}
            ariaLabel="Achievement unlock notifications"
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Include Imported History in Journey</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Off by default so historical browser imports never generate artificial achievements
            </p>
          </div>
          <Switch
            checked={settings.includeImportedHistoryInJourney}
            onCheckedChange={(v) =>
              void onUpdateSettings({ includeImportedHistoryInJourney: v })
            }
            ariaLabel="Include imported history in journey"
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-zinc-100">Include Imported History in Streaks</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Count qualifying days from imported history toward current and longest streaks
            </p>
          </div>
          <Switch
            checked={settings.includeImportedHistoryInStreaks}
            onCheckedChange={(v) =>
              void onUpdateSettings({ includeImportedHistoryInStreaks: v })
            }
            ariaLabel="Include imported history in streaks"
          />
        </div>
      </Card>

      {/* Discover Preferences */}
      {discoveryPreferences && onUpdateDiscoveryPreferences && (
        <Card className="divide-y divide-white/[0.06]">
          <div className="p-5">
            <h2 className="text-sm font-semibold text-zinc-100">Discover & Intelligence Reports</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Control personalized local discoveries, weekly/monthly summaries, and refresh cadence
            </p>
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Enable Discover</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Surface trending topics, forgotten gems, and cross-topic insights locally
              </p>
            </div>
            <Switch
              checked={discoveryPreferences.enabled}
              onCheckedChange={(v) => void onUpdateDiscoveryPreferences({ enabled: v })}
              ariaLabel="Enable Discover"
            />
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Weekly & Monthly Intelligence</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Generate local comparison reports summarizing topics and categories
              </p>
            </div>
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={discoveryPreferences.weeklySummariesEnabled}
                  onChange={(e) =>
                    void onUpdateDiscoveryPreferences({
                      weeklySummariesEnabled: e.target.checked,
                    })
                  }
                  className="accent-indigo-500"
                />
                <span>Weekly</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={discoveryPreferences.monthlySummariesEnabled}
                  onChange={(e) =>
                    void onUpdateDiscoveryPreferences({
                      monthlySummariesEnabled: e.target.checked,
                    })
                  }
                  className="accent-indigo-500"
                />
                <span>Monthly</span>
              </label>
            </div>
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Discover Refresh Frequency</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Choose how frequently Discover evaluates new local visits
              </p>
            </div>
            <div className="flex items-center gap-3">
              <select
                value={discoveryPreferences.frequency}
                onChange={(e) =>
                  void onUpdateDiscoveryPreferences({
                    frequency: e.target.value as DiscoveryFrequency,
                  })
                }
                aria-label="Discover refresh frequency"
                className="h-9 px-3 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="manual">Manual only</option>
              </select>
              {onClearDiscoveryHistory && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    void onClearDiscoveryHistory().then(() =>
                      showNotice('Discovery cache and feedback cleared.')
                    );
                  }}
                >
                  Reset Feed
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* LifeTabs AI & Assistant Privacy */}
      {assistantSettings && onUpdateAssistantSettings && (
        <Card className="divide-y divide-white/[0.06]">
          <div className="p-5">
            <h2 className="text-sm font-semibold text-zinc-100">
              LifeTabs AI & Assistant Privacy
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              LifeTabs AI defaults to 100% offline Local Assistant mode. Optional AI requires
              explicit opt-in and never receives raw history or excluded domains.
            </p>
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">AI Provider</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Choose between 100% offline Local AI or Gemini Flash via the secure backend proxy
              </p>
            </div>
            <select
              value={assistantSettings.cloudAiEnabled ? 'gemini' : 'local'}
              onChange={(e) => {
                const useGemini = e.target.value === 'gemini';
                void onUpdateAssistantSettings({
                  cloudAiEnabled: useGemini,
                  mode: useGemini ? 'optional_ai' : 'local',
                  provider: useGemini ? 'gemini' : 'local',
                  privacyPreferences: {
                    ...assistantSettings.privacyPreferences,
                    consentAcknowledgedAt: useGemini
                      ? Date.now()
                      : assistantSettings.privacyPreferences.consentAcknowledgedAt,
                  },
                });
              }}
              aria-label="AI provider"
              className="h-9 px-3 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
            >
              <option value="local">Local AI (Offline)</option>
              <option value="gemini">Gemini Flash (Backend Proxy)</option>
            </select>
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Enable Optional AI Assistant</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Disabled by default. Falls back to offline Local Assistant whenever unconfigured.
              </p>
            </div>
            <Switch
              checked={assistantSettings.cloudAiEnabled}
              onCheckedChange={(v) =>
                void onUpdateAssistantSettings({
                  cloudAiEnabled: v,
                  mode: v ? 'optional_ai' : 'local',
                  provider: v ? 'gemini' : 'local',
                  privacyPreferences: {
                    ...assistantSettings.privacyPreferences,
                    consentAcknowledgedAt: v
                      ? Date.now()
                      : assistantSettings.privacyPreferences.consentAcknowledgedAt,
                  },
                })
              }
              ariaLabel="Enable optional AI assistant"
            />
          </div>

          <GeminiProxyStatusRow />

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Optional AI Model</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Executed through the server-side proxy when opted in. No API keys are stored in
                the browser or extension bundle.
              </p>
            </div>
            <select
              value={assistantSettings.modelId ?? DEFAULT_GEMINI_MODEL_ID}
              onChange={(e) =>
                void onUpdateAssistantSettings({ modelId: e.target.value as GeminiModelId })
              }
              aria-label="Optional AI model"
              className="h-9 px-3 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-100 font-mono focus:outline-none focus:border-indigo-500"
            >
              {SUPPORTED_GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Stream Assistant Responses</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Show answers progressively while structured JSON validation runs automatically
              </p>
            </div>
            <Switch
              checked={assistantSettings.streamingEnabled !== false}
              onCheckedChange={(v) => void onUpdateAssistantSettings({ streamingEnabled: v })}
              ariaLabel="Stream assistant responses"
            />
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Include Saved Memory Notes</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Allow assistant answers and source cards to reference personal note snippets
              </p>
            </div>
            <Switch
              checked={assistantSettings.privacyPreferences.includeNotes}
              onCheckedChange={(v) =>
                void onUpdateAssistantSettings({
                  privacyPreferences: {
                    ...assistantSettings.privacyPreferences,
                    includeNotes: v,
                  },
                })
              }
              ariaLabel="Include saved memory notes in assistant"
            />
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Include Page URLs in Context</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Off by default so Optional AI payloads contain domain names only
              </p>
            </div>
            <Switch
              checked={assistantSettings.privacyPreferences.includeUrls}
              onCheckedChange={(v) =>
                void onUpdateAssistantSettings({
                  privacyPreferences: {
                    ...assistantSettings.privacyPreferences,
                    includeUrls: v,
                  },
                })
              }
              ariaLabel="Include page URLs in optional AI context"
            />
          </div>

          <div className="p-5 flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-zinc-100">Include Pinned Memories in Context</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Off by default so pinned memories remain excluded from Optional AI payloads
              </p>
            </div>
            <Switch
              checked={Boolean(assistantSettings.privacyPreferences.includePinnedMemories)}
              onCheckedChange={(v) =>
                void onUpdateAssistantSettings({
                  privacyPreferences: {
                    ...assistantSettings.privacyPreferences,
                    includePinnedMemories: v,
                  },
                })
              }
              ariaLabel="Include pinned memories in optional AI context"
            />
          </div>

          {onClearAssistantConversations && (
            <div className="p-5 flex items-center justify-between gap-6">
              <div>
                <p className="text-sm font-medium text-zinc-100">Clear Assistant Conversations</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Deletes saved assistant chat threads while preserving visits and My Memory
                </p>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  void onClearAssistantConversations().then(() =>
                    showNotice('Assistant conversations cleared.')
                  );
                }}
              >
                Clear Chats
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Excluded Domains */}
      <Card>
        <CardContent className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Excluded Domains</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Domains listed here are never stored or surfaced in analytics
            </p>
          </div>

          <form onSubmit={handleAddDomain} className="flex items-center gap-2">
            <Input
              type="text"
              value={domainInput}
              onChange={(e) => {
                setDomainInput(e.target.value);
                if (domainError) setDomainError(null);
              }}
              placeholder="e.g. bankofamerica.com"
              aria-label="Add domain to exclusion list"
            />
            <Button type="submit" variant="secondary">
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </Button>
          </form>

          {domainError && <p className="text-xs text-red-400">{domainError}</p>}

          <div className="divide-y divide-white/[0.05] border-t border-white/[0.06]">
            {settings.excludedDomains.length === 0 ? (
              <p className="py-4 text-xs text-zinc-500">No excluded domains configured.</p>
            ) : (
              settings.excludedDomains.map((dom) => (
                <div key={dom} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-mono text-zinc-300">{dom}</span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveDomain(dom)}
                    aria-label={`Remove ${dom}`}
                    className="p-1 text-zinc-500 hover:text-zinc-200 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Permissions Explanation */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Chrome Permissions Transparency
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PERMISSION_EXPLANATIONS.map((perm) => (
              <div
                key={perm.name}
                className="rounded-lg border border-white/[0.06] bg-[#11131B] p-3"
              >
                <p className="text-xs font-mono text-zinc-200">{perm.name}</p>
                <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                  {perm.purpose}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Export, Reset & Delete */}
      <Card>
        <CardContent className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Backup, Restore &amp; Data Control</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Export or restore a portable JSON archive, reset onboarding consent, or erase all local records
            </p>
          </div>

          <input
            ref={backupFileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleBackupFileSelected(e)}
            className="hidden"
            aria-label="Select backup JSON file"
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => void handleExport()}>
              <Download className="w-3.5 h-3.5" />
              <span>Export All Data</span>
            </Button>

            {onValidateBackup && onImportData && (
              <Button
                variant="secondary"
                onClick={() => backupFileInputRef.current?.click()}
                disabled={importingBackup}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore Backup</span>
              </Button>
            )}

            {!confirmResetOnboarding ? (
              <Button variant="secondary" onClick={() => setConfirmResetOnboarding(true)}>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Onboarding</span>
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="primary" onClick={() => void handleResetOnboarding()}>
                  Confirm Reset
                </Button>
                <Button variant="ghost" onClick={() => setConfirmResetOnboarding(false)}>
                  Cancel
                </Button>
              </div>
            )}

            {!confirmClear ? (
              <Button variant="danger" onClick={() => setConfirmClear(true)}>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete All Data</span>
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="danger" onClick={() => void handleConfirmClear()}>
                  Confirm Permanent Delete
                </Button>
                <Button variant="ghost" onClick={() => setConfirmClear(false)}>
                  Cancel
                </Button>
              </div>
            )}
          </div>

          {backupValidation && (
            <div
              className={`rounded-lg border p-4 space-y-3 text-xs ${
                backupValidation.valid
                  ? 'border-indigo-500/30 bg-indigo-500/10 text-zinc-200'
                  : 'border-red-500/35 bg-red-500/10 text-red-200'
              }`}
            >
              {!backupValidation.valid ? (
                <div className="space-y-1.5">
                  <p className="font-semibold text-red-200">Backup validation failed</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-red-300">
                    {backupValidation.errors.map((errMsg) => (
                      <li key={errMsg}>{errMsg}</li>
                    ))}
                  </ul>
                  <div className="pt-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setBackupValidation(null);
                        setPendingBackupJson(null);
                      }}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-zinc-100">
                      Valid Backup Archive (v{backupValidation.version})
                    </p>
                    {backupValidation.exportedAt && (
                      <span className="font-mono text-[11px] text-zinc-400">
                        Exported {new Date(backupValidation.exportedAt).toLocaleString()}
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-zinc-300 font-mono">
                    {backupValidation.summary.visits} visits · {backupValidation.summary.domains}{' '}
                    domains · {backupValidation.summary.savedMemories} memories ·{' '}
                    {backupValidation.summary.memoryNotes} notes ·{' '}
                    {backupValidation.summary.memoryTags} tags ·{' '}
                    {backupValidation.summary.conversations} chats
                  </p>

                  {backupValidation.warnings.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-300">
                      {backupValidation.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={importingBackup}
                      onClick={() => void handleExecuteImport('merge')}
                    >
                      Merge into Existing
                    </Button>

                    {!confirmReplaceBackup ? (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={importingBackup}
                        onClick={() => setConfirmReplaceBackup(true)}
                      >
                        Replace Local Vault
                      </Button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={importingBackup}
                          onClick={() => void handleExecuteImport('replace')}
                        >
                          Confirm Replace All Local Data
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmReplaceBackup(false)}
                        >
                          Keep Existing
                        </Button>
                      </div>
                    )}

                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={importingBackup}
                      onClick={() => {
                        setBackupValidation(null);
                        setPendingBackupJson(null);
                        setConfirmReplaceBackup(false);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
