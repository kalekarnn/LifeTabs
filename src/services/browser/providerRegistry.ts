import type { RuntimeMode } from '../../types/lifetabs';
import type { BrowserDataProvider } from './BrowserDataProvider';
import { ChromeBrowserDataProvider } from './ChromeBrowserDataProvider';
import { PreviewBrowserDataProvider } from './PreviewBrowserDataProvider';

export function resolveBrowserProvider(isExtension: boolean): BrowserDataProvider {
  return isExtension ? new ChromeBrowserDataProvider() : new PreviewBrowserDataProvider();
}

export function resolveRuntimeMode(isExtension: boolean): RuntimeMode {
  return isExtension ? 'extension' : 'preview';
}
