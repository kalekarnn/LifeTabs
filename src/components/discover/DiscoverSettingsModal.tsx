import { Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ALL_DISCOVERY_TYPES, INITIAL_CATEGORIES } from '../../db/schema';
import type {
  DiscoveryFrequency,
  DiscoveryPreferences,
  DiscoveryType,
} from '../../types/lifetabs';
import { domainExclusionSchema } from '../../utils/url';
import { Switch } from '../ui/Switch';

interface DiscoverSettingsModalProps {
  open: boolean;
  preferences: DiscoveryPreferences;
  onClose: () => void;
  onUpdatePreferences: (partial: Partial<DiscoveryPreferences>) => Promise<void>;
  onClearDiscoveryHistory: () => Promise<void>;
}

const DISCOVERY_TYPE_LABELS: Record<DiscoveryType, string> = {
  TRENDING_TOPIC: 'Trending Topics',
  NEW_TOPIC: 'New Topics',
  RECURRING_INTEREST: 'Recurring Interests',
  INTEREST_SHIFT: 'Interest Shifts',
  CONNECTED_INTERESTS: 'Connected Interests',
  REDISCOVER_PAGE: 'Rediscover Pages',
  REDISCOVER_MEMORY: 'Rediscover Saved Memories',
  CATEGORY_EXPLORATION: 'Category Explorations',
  TOPIC_DIVERSITY: 'Exploration Breadth',
  WEEKLY_HIGHLIGHT: 'Weekly Highlight Cards',
  MONTHLY_HIGHLIGHT: 'Monthly Highlight Cards',
};

export function DiscoverSettingsModal({
  open,
  preferences,
  onClose,
  onUpdatePreferences,
  onClearDiscoveryHistory,
}: DiscoverSettingsModalProps) {
  const [domainInput, setDomainInput] = useState('');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const toggleType = (type: DiscoveryType) => {
    const exists = preferences.enabledTypes.includes(type);
    const next = exists
      ? preferences.enabledTypes.filter((t) => t !== type)
      : [...preferences.enabledTypes, type];
    void onUpdatePreferences({ enabledTypes: next });
  };

  const toggleHiddenCategory = (categoryId: string) => {
    const exists = preferences.hiddenCategories.includes(categoryId);
    const next = exists
      ? preferences.hiddenCategories.filter((c) => c !== categoryId)
      : [...preferences.hiddenCategories, categoryId];
    void onUpdatePreferences({ hiddenCategories: next });
  };

  const handleAddExcludedDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const res = domainExclusionSchema.safeParse(domainInput);
    if (!res.success) {
      setDomainError(res.error.issues[0]?.message ?? 'Invalid domain.');
      return;
    }
    setDomainError(null);
    const cleaned = res.data;
    if (!preferences.excludedDomains.includes(cleaned)) {
      void onUpdatePreferences({
        excludedDomains: [...preferences.excludedDomains, cleaned],
      });
    }
    setDomainInput('');
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Discover preferences"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] rounded-xl border border-white/[0.1] bg-[#0E1017] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Discover Preferences</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Customize local discovery generation, intelligence reports, and hidden topics
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Discover preferences"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-xs">
          {/* Core Toggles */}
          <div className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-xl bg-[#11131B]">
            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-zinc-100">Enable Discover Feed</p>
                <p className="text-zinc-400 mt-0.5">
                  Generate local discoveries from your browsing topics and saved memories
                </p>
              </div>
              <Switch
                checked={preferences.enabled}
                onCheckedChange={(v) => void onUpdatePreferences({ enabled: v })}
                ariaLabel="Enable Discover feed"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-zinc-100">Weekly Intelligence Reports</p>
                <p className="text-zinc-400 mt-0.5">
                  Summarize weekly topic growth, category mix, and rediscovery highlights
                </p>
              </div>
              <Switch
                checked={preferences.weeklySummariesEnabled}
                onCheckedChange={(v) =>
                  void onUpdatePreferences({ weeklySummariesEnabled: v })
                }
                ariaLabel="Enable weekly intelligence reports"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-zinc-100">Monthly Intelligence Reports</p>
                <p className="text-zinc-400 mt-0.5">
                  Compare longer-term curiosity shifts month over month
                </p>
              </div>
              <Switch
                checked={preferences.monthlySummariesEnabled}
                onCheckedChange={(v) =>
                  void onUpdatePreferences({ monthlySummariesEnabled: v })
                }
                ariaLabel="Enable monthly intelligence reports"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-zinc-100">Generation Frequency</p>
                <p className="text-zinc-400 mt-0.5">
                  Controls when background Discover refreshes run on-device
                </p>
              </div>
              <select
                value={preferences.frequency}
                onChange={(e) =>
                  void onUpdatePreferences({
                    frequency: e.target.value as DiscoveryFrequency,
                  })
                }
                aria-label="Discover generation frequency"
                className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="manual">Manual only</option>
              </select>
            </div>
          </div>

          {/* Discovery Types */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Discovery Signal Types
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_DISCOVERY_TYPES.map((type) => {
                const active = preferences.enabledTypes.includes(type);
                return (
                  <label
                    key={type}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/[0.07] bg-[#11131B] cursor-pointer hover:border-white/[0.14]"
                  >
                    <span className="text-zinc-200">{DISCOVERY_TYPE_LABELS[type]}</span>
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleType(type)}
                      className="accent-indigo-500"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Hidden Categories */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Hide Categories From Discover
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {INITIAL_CATEGORIES.filter((c) => c.id !== 'other').map((cat) => {
                const hidden = preferences.hiddenCategories.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleHiddenCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-lg border text-left transition-colors ${
                      hidden
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                        : 'border-white/[0.07] bg-[#11131B] text-zinc-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    {hidden ? `Hidden: ${cat.name}` : cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Discover-specific Excluded Domains */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Discover Domain Exclusions
            </h3>
            <form onSubmit={handleAddExcludedDomain} className="flex items-center gap-2">
              <input
                type="text"
                value={domainInput}
                onChange={(e) => {
                  setDomainInput(e.target.value);
                  if (domainError) setDomainError(null);
                }}
                placeholder="e.g. intranet.company.com"
                className="flex-1 h-8 px-3 rounded-lg bg-[#11131B] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="h-8 px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Exclude</span>
              </button>
            </form>
            {domainError && <p className="text-red-400">{domainError}</p>}
            {preferences.excludedDomains.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {preferences.excludedDomains.map((dom) => (
                  <span
                    key={dom}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.08] bg-[#11131B] font-mono text-[11px] text-zinc-300"
                  >
                    <span>{dom}</span>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdatePreferences({
                          excludedDomains: preferences.excludedDomains.filter((d) => d !== dom),
                        })
                      }
                      aria-label={`Remove ${dom}`}
                      className="text-zinc-500 hover:text-zinc-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Clear Discovery History */}
          <div className="pt-4 border-t border-white/[0.07] flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-zinc-100">Reset Discovery Cache & Feedback</p>
              <p className="text-zinc-400 mt-0.5">
                Clears dismissed cards and feedback weights without deleting browsing history or memories
              </p>
            </div>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-8 px-3 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-200 inline-flex items-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(false);
                    void onClearDiscoveryHistory();
                  }}
                  className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-8 px-2.5 text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
