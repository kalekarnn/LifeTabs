import {
  DEFAULT_SETTINGS,
  ensureSeededAssistantSettings,
  ensureSeededCategories,
  ensureSeededDiscoveryPreferences,
} from '../db/schema';
import { getDiscoverDashboardFromDB } from '../services/discover/discover.service';
import {
  processHistoryRemoved,
  processIncrementalVisit,
} from '../services/history/historySyncService';
import { runRetentionCleanup } from '../services/privacy/retentionService';
import { ExtensionSettingsSchema, type ExtensionSettings } from '../types/lifetabs';

const SETTINGS_KEY = 'lifetabs_settings';
const RETENTION_ALARM = 'lifetabs_retention_cleanup';
const DISCOVER_ALARM = 'lifetabs_discover_refresh';

let historyListenersBound = false;

export async function loadExtensionSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const parsed = ExtensionSettingsSchema.partial().safeParse(stored[SETTINGS_KEY]);
  return {
    ...DEFAULT_SETTINGS,
    ...(parsed.success ? parsed.data : {}),
  };
}

export function broadcastDataUpdate(): void {
  chrome.runtime.sendMessage({ type: 'LIFETABS_DATA_UPDATED' }).catch(() => {
    // No active extension UI surfaces open; safe to ignore
  });
}

const handleHistoryVisited = async (historyItem: chrome.history.HistoryItem): Promise<void> => {
  try {
    const settings = await loadExtensionSettings();
    if (!settings.collectionEnabled || settings.trackingPaused || !settings.consentGranted) {
      return;
    }

    const persisted = await processIncrementalVisit(historyItem, settings);
    if (persisted) {
      broadcastDataUpdate();
    }
  } catch (err) {
    console.warn(
      'LifeTabs incremental visit skipped:',
      err instanceof Error ? err.message : 'error'
    );
  }
};

const handleHistoryVisitRemoved = async (
  removed: chrome.history.RemovedResult
): Promise<void> => {
  try {
    const result = await processHistoryRemoved({
      allHistory: removed.allHistory,
      urls: removed.urls,
    });
    if (result.deletedCount > 0 || removed.allHistory) {
      broadcastDataUpdate();
    }
  } catch (err) {
    console.warn(
      'LifeTabs deletion sync error:',
      err instanceof Error ? err.message : 'error'
    );
  }
};

export function bindOptionalHistoryListeners(): boolean {
  if (historyListenersBound) return true;
  if (
    typeof chrome === 'undefined' ||
    !chrome.history?.onVisited ||
    !chrome.history?.onVisitRemoved
  ) {
    return false;
  }

  chrome.history.onVisited.addListener(handleHistoryVisited);
  chrome.history.onVisitRemoved.addListener(handleHistoryVisitRemoved);
  historyListenersBound = true;
  return true;
}

export async function ensureRuntimeInitialized(): Promise<void> {
  await ensureSeededCategories();
  await ensureSeededDiscoveryPreferences();
  await ensureSeededAssistantSettings();

  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  if (!stored[SETTINGS_KEY]) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: DEFAULT_SETTINGS });
  }

  const settings = await loadExtensionSettings();
  if (chrome.idle?.setDetectionInterval) {
    chrome.idle.setDetectionInterval(Math.max(15, settings.idleThresholdSeconds));
  }

  if (chrome.alarms?.get && chrome.alarms?.create) {
    const [existingRetention, existingDiscover] = await Promise.all([
      chrome.alarms.get(RETENTION_ALARM),
      chrome.alarms.get(DISCOVER_ALARM),
    ]);
    if (!existingRetention) {
      chrome.alarms.create(RETENTION_ALARM, { periodInMinutes: 720 });
    }
    if (!existingDiscover) {
      chrome.alarms.create(DISCOVER_ALARM, { periodInMinutes: 720 });
    }
  }

  bindOptionalHistoryListeners();
}

export function handleRuntimeMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
): boolean {
  // Reject messages originating from outside this extension
  if (
    typeof chrome !== 'undefined' &&
    chrome.runtime?.id &&
    sender?.id !== chrome.runtime.id
  ) {
    return false;
  }

  if (
    typeof message === 'object' &&
    message !== null &&
    (message as { type?: unknown }).type === 'LIFETABS_STATUS'
  ) {
    sendResponse({
      ok: true,
      version: '1.0.0',
      phase: 10,
      timestamp: Date.now(),
    });
    return true;
  }

  return false;
}

export function registerServiceWorkerListeners(): void {
  if (typeof chrome === 'undefined' || !chrome.runtime) return;

  chrome.runtime.onInstalled.addListener(async () => {
    await ensureRuntimeInitialized();
  });

  chrome.runtime.onStartup?.addListener(async () => {
    await ensureRuntimeInitialized();
  });

  chrome.permissions?.onAdded.addListener((permissions) => {
    if (permissions.permissions?.includes('history')) {
      bindOptionalHistoryListeners();
      broadcastDataUpdate();
    }
  });

  chrome.permissions?.onRemoved.addListener((permissions) => {
    if (permissions.permissions?.includes('history')) {
      historyListenersBound = false;
      broadcastDataUpdate();
    }
  });

  chrome.storage?.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[SETTINGS_KEY]) return;
    const next = changes[SETTINGS_KEY].newValue as Partial<ExtensionSettings> | undefined;
    if (next?.idleThresholdSeconds && chrome.idle?.setDetectionInterval) {
      chrome.idle.setDetectionInterval(Math.max(15, next.idleThresholdSeconds));
    }
    broadcastDataUpdate();
  });

  chrome.idle?.onStateChanged.addListener(async (newState) => {
    await chrome.storage.session?.set({ idleState: newState, idleUpdatedAt: Date.now() });
  });

  chrome.alarms?.onAlarm.addListener(async (alarm) => {
    if (alarm.name === RETENTION_ALARM) {
      const settings = await loadExtensionSettings();
      const res = await runRetentionCleanup(settings);
      if (res.deletedVisits > 0 || res.deletedSessions > 0 || res.deletedDiscoveries > 0) {
        broadcastDataUpdate();
      }
    } else if (alarm.name === DISCOVER_ALARM) {
      const settings = await loadExtensionSettings();
      if (settings.consentGranted && settings.collectionEnabled) {
        await getDiscoverDashboardFromDB({ settings });
      }
    }
  });

  chrome.runtime.onMessage.addListener(handleRuntimeMessage);

  // Attempt listener binding on service worker revival (no-op if optional history permission is not yet granted)
  bindOptionalHistoryListeners();
}

// Automatically bind in Chrome Service Worker environment; vitest skips auto-registration when imported
if (typeof chrome !== 'undefined' && typeof chrome.runtime?.id === 'string' && !import.meta.env?.VITEST) {
  registerServiceWorkerListeners();
}
