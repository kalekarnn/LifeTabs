import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, db } from '../db/schema';
import {
  bindOptionalHistoryListeners,
  ensureRuntimeInitialized,
  handleRuntimeMessage,
  registerServiceWorkerListeners,
} from './serviceWorker';

type ListenerFn = (...args: unknown[]) => unknown;

function installMockChrome(options: { withHistoryApi?: boolean } = {}) {
  const storageData: Record<string, unknown> = {};
  const alarmsStore = new Map<string, { periodInMinutes?: number }>();
  const runtimeListeners: Record<string, ListenerFn[]> = {
    onInstalled: [],
    onStartup: [],
    onMessage: [],
  };
  const permissionListeners: Record<string, ListenerFn[]> = {
    onAdded: [],
    onRemoved: [],
  };
  const historyListeners: Record<string, ListenerFn[]> = {
    onVisited: [],
    onVisitRemoved: [],
  };

  const mockChrome: Record<string, unknown> = {
    runtime: {
      id: 'lifetabs-ext-id',
      sendMessage: vi.fn().mockResolvedValue(undefined),
      onInstalled: {
        addListener: vi.fn((fn: ListenerFn) => runtimeListeners.onInstalled.push(fn)),
      },
      onStartup: {
        addListener: vi.fn((fn: ListenerFn) => runtimeListeners.onStartup.push(fn)),
      },
      onMessage: {
        addListener: vi.fn((fn: ListenerFn) => runtimeListeners.onMessage.push(fn)),
      },
    },
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: storageData[key] })),
        set: vi.fn(async (obj: Record<string, unknown>) => {
          Object.assign(storageData, obj);
        }),
      },
      session: {
        set: vi.fn(async () => undefined),
      },
      onChanged: {
        addListener: vi.fn(),
      },
    },
    alarms: {
      get: vi.fn(async (name: string) => alarmsStore.get(name)),
      create: vi.fn((name: string, info: { periodInMinutes?: number }) => {
        alarmsStore.set(name, info);
      }),
      onAlarm: {
        addListener: vi.fn(),
      },
    },
    idle: {
      setDetectionInterval: vi.fn(),
      onStateChanged: {
        addListener: vi.fn(),
      },
    },
    permissions: {
      onAdded: {
        addListener: vi.fn((fn: ListenerFn) => permissionListeners.onAdded.push(fn)),
      },
      onRemoved: {
        addListener: vi.fn((fn: ListenerFn) => permissionListeners.onRemoved.push(fn)),
      },
    },
  };

  if (options.withHistoryApi) {
    mockChrome.history = {
      onVisited: {
        addListener: vi.fn((fn: ListenerFn) => historyListeners.onVisited.push(fn)),
      },
      onVisitRemoved: {
        addListener: vi.fn((fn: ListenerFn) => historyListeners.onVisitRemoved.push(fn)),
      },
    };
  }

  vi.stubGlobal('chrome', mockChrome);
  return {
    mockChrome,
    storageData,
    alarmsStore,
    runtimeListeners,
    permissionListeners,
    historyListeners,
  };
}

describe('Service Worker lifecycle, optional permissions, and IPC hardening', () => {
  beforeEach(async () => {
    await db.categories.clear();
    await db.discoveryPreferences.clear();
    await db.assistantSettings.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects runtime messages from foreign senders and responds cleanly to internal LIFETABS_STATUS', () => {
    installMockChrome();
    const sendResponse = vi.fn();

    const foreignResult = handleRuntimeMessage(
      { type: 'LIFETABS_STATUS' },
      { id: 'untrusted-extension-id' },
      sendResponse
    );
    expect(foreignResult).toBe(false);
    expect(sendResponse).not.toHaveBeenCalled();

    const internalResult = handleRuntimeMessage(
      { type: 'LIFETABS_STATUS' },
      { id: 'lifetabs-ext-id' },
      sendResponse
    );
    expect(internalResult).toBe(true);
    expect(sendResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        version: '1.0.0',
        phase: 10,
      })
    );
  });

  it('initializes settings and alarms idempotently and handles optional history permission gracefully', async () => {
    const envWithoutHistory = installMockChrome({ withHistoryApi: false });
    await ensureRuntimeInitialized();
    await ensureRuntimeInitialized();

    expect(envWithoutHistory.storageData['lifetabs_settings']).toEqual(DEFAULT_SETTINGS);
    expect(envWithoutHistory.alarmsStore.size).toBe(2);
    expect(bindOptionalHistoryListeners()).toBe(false);

    const envWithHistory = installMockChrome({ withHistoryApi: true });
    registerServiceWorkerListeners();
    expect(envWithHistory.historyListeners.onVisited.length).toBeGreaterThanOrEqual(1);

    // Revoking optional history resets listener binding state and broadcasts update
    for (const fn of envWithHistory.permissionListeners.onRemoved) {
      fn({ permissions: ['history'] });
    }
    expect(bindOptionalHistoryListeners()).toBe(true);
  });
});
