import { Shield, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DEFAULT_GEMINI_MODEL_ID,
  SUPPORTED_GEMINI_MODELS,
  type AssistantSettings,
  type GeminiModelId,
} from '../../types/lifetabs';
import { Button } from '../ui/Button';
import { Switch } from '../ui/Switch';

interface AssistantSettingsModalProps {
  open: boolean;
  settings: AssistantSettings;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<AssistantSettings>) => Promise<void>;
  onClearConversations: () => Promise<void>;
}

export function AssistantSettingsModal({
  open,
  settings,
  onClose,
  onUpdateSettings,
  onClearConversations,
}: AssistantSettingsModalProps) {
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

  const handleToggleOptionalAi = async (enabled: boolean) => {
    await onUpdateSettings({
      cloudAiEnabled: enabled,
      mode: enabled ? 'optional_ai' : 'local',
      provider: enabled ? 'gemini' : 'local',
      privacyPreferences: {
        ...settings.privacyPreferences,
        consentAcknowledgedAt: enabled
          ? Date.now()
          : settings.privacyPreferences.consentAcknowledgedAt,
      },
    });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-settings-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl border border-white/[0.1] bg-[#0E1017] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-indigo-400" />
            <h2 id="assistant-settings-title" className="text-sm font-semibold text-zinc-100">
              LifeTabs AI Mode & Privacy Controls
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistant settings"
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Default Local Mode */}
          <div className="rounded-lg border border-white/[0.07] bg-[#11131B] p-4 space-y-1.5">
            <p className="text-xs font-semibold text-zinc-100">
              Mode A — Local Assistant (Default · 100% Offline)
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Answers every question directly inside Chrome using your IndexedDB browsing records,
              saved memories, and deterministic topic rules. Zero data leaves your device and no API
              keys are needed.
            </p>
          </div>

          {/* Optional AI Mode Toggle with Explicit Opt-In Disclosure */}
          <div className="rounded-lg border border-white/[0.07] bg-[#11131B] p-4 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-zinc-100">
                  Mode B — Optional AI Assistant (Disabled by Default)
                </p>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Only when explicitly enabled AND paired with a configured provider transport does
                  LifeTabs send a minimized question context for natural-language synthesis. Raw
                  browsing history and excluded/sensitive domains are never shared.
                </p>
              </div>
              <Switch
                checked={settings.cloudAiEnabled}
                onCheckedChange={(v) => void handleToggleOptionalAi(v)}
                ariaLabel="Enable optional AI assistant"
              />
            </div>

            <div className="border-t border-white/[0.06] pt-3 space-y-2 text-xs text-zinc-300">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                What would be included in minimized context (up to{' '}
                {settings.privacyPreferences.maxContextRecords} top matches)
              </p>
              <ul className="space-y-1 text-[11px] text-zinc-400 list-disc pl-4">
                <li>Your current question and compact domain/topic/category counts</li>
                <li>Sanitized page titles, domain names, visit counts, and category labels</li>
                <li>Excluded and sensitive domains are strictly filtered out automatically</li>
              </ul>
            </div>

            <div className="border-t border-white/[0.06] pt-3 space-y-2.5">
              <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.privacyPreferences.includeNotes}
                  onChange={(e) =>
                    void onUpdateSettings({
                      privacyPreferences: {
                        ...settings.privacyPreferences,
                        includeNotes: e.target.checked,
                      },
                    })
                  }
                  className="mt-0.5 accent-indigo-500"
                />
                <span>
                  Include personal My Memory note snippets in assistant context (Off by default)
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.privacyPreferences.includeUrls}
                  onChange={(e) =>
                    void onUpdateSettings({
                      privacyPreferences: {
                        ...settings.privacyPreferences,
                        includeUrls: e.target.checked,
                      },
                    })
                  }
                  className="mt-0.5 accent-indigo-500"
                />
                <span>
                  Allow full URLs in Optional AI context instead of domain names only (Off by
                  default)
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.privacyPreferences.includePinnedMemories)}
                  onChange={(e) =>
                    void onUpdateSettings({
                      privacyPreferences: {
                        ...settings.privacyPreferences,
                        includePinnedMemories: e.target.checked,
                      },
                    })
                  }
                  className="mt-0.5 accent-indigo-500"
                />
                <span>
                  Allow pinned memories in Optional AI context (Off by default)
                </span>
              </label>
            </div>

            <div className="border-t border-white/[0.06] pt-3 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-zinc-200">Gemini Model</p>
                  <p className="text-[11px] text-zinc-500">
                    Used through the server-side proxy when Optional AI is enabled.
                  </p>
                </div>
                <select
                  aria-label="Select Gemini model"
                  value={settings.modelId ?? DEFAULT_GEMINI_MODEL_ID}
                  onChange={(e) =>
                    void onUpdateSettings({ modelId: e.target.value as GeminiModelId })
                  }
                  className="h-8 px-2.5 rounded-lg bg-[#0E1017] border border-white/[0.1] text-[11px] font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
                >
                  {SUPPORTED_GEMINI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-zinc-200">Stream responses</p>
                  <p className="text-[11px] text-zinc-500">
                    Display answers progressively as structured JSON validates.
                  </p>
                </div>
                <Switch
                  checked={settings.streamingEnabled !== false}
                  onCheckedChange={(v) => void onUpdateSettings({ streamingEnabled: v })}
                  ariaLabel="Stream assistant responses"
                />
              </div>
            </div>

            {settings.cloudAiEnabled && (
              <p className="text-[11px] text-zinc-400 border-t border-white/[0.06] pt-2.5">
                API credentials are stored strictly on the server proxy — never in the browser or
                extension bundle. If the proxy is unavailable, queries automatically fall back to
                the offline Local Assistant.
              </p>
            )}
          </div>

          {/* Conversation Cleanup */}
          <div className="flex items-center justify-between gap-4 pt-1">
            <div>
              <p className="text-xs font-medium text-zinc-200">Conversation History</p>
              <p className="text-[11px] text-zinc-500">
                Clearing chats never deletes browsing visits or saved memories.
              </p>
            </div>
            {!confirmClear ? (
              <Button variant="danger" size="sm" onClick={() => setConfirmClear(true)}>
                Clear All Chats
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    void onClearConversations();
                    setConfirmClear(false);
                  }}
                >
                  Confirm Clear
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-white/[0.07] flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
