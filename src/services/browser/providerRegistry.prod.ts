import type { RuntimeMode } from '../../types/lifetabs';
import type { BrowserDataProvider } from './BrowserDataProvider';
import { ChromeBrowserDataProvider } from './ChromeBrowserDataProvider';

export function resolveBrowserProvider(_isExtension: boolean): BrowserDataProvider {
  return new ChromeBrowserDataProvider();
}

export function resolveRuntimeMode(_isExtension: boolean): RuntimeMode {
  return 'extension';
}
