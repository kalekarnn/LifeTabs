import {
  resolveBrowserProvider,
  resolveRuntimeMode,
} from '@/src/services/browser/providerRegistry';
import type { RuntimeMode } from '../../types/lifetabs';
import type { BrowserDataProvider } from './BrowserDataProvider';

export function isChromeExtensionRuntime(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    typeof chrome.runtime !== 'undefined' &&
    typeof chrome.runtime.id === 'string' &&
    chrome.runtime.id.length > 0
  );
}

export function getRuntimeMode(): RuntimeMode {
  return resolveRuntimeMode(isChromeExtensionRuntime());
}

let cachedProvider: BrowserDataProvider | null = null;

export function getBrowserDataProvider(): BrowserDataProvider {
  if (!cachedProvider) {
    cachedProvider = resolveBrowserProvider(isChromeExtensionRuntime());
  }
  return cachedProvider;
}

export type { BrowserDataProvider, SyncStatusResponse } from './BrowserDataProvider';
