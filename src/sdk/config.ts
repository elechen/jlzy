import type { DuckGameSDKConfig, MockAdBehavior, BackendMode } from './types';

const CONFIG_STORAGE_KEY = 'duck_web_sdk_config_v1';

export const DEFAULT_SDK_CONFIG: DuckGameSDKConfig = {
  cleanMode: false,
  backendMode: 'local-mock',
  remoteBaseUrl: 'https://bp-api.shinet.cn',
  mockAdBehavior: 'interactive',
  mockAdCountdownSec: 3,
  showDevToolbar: true,
};

export function loadSDKConfig(): DuckGameSDKConfig {
  const merged: DuckGameSDKConfig = { ...DEFAULT_SDK_CONFIG };

  try {
    const saved = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (saved) {
      Object.assign(merged, JSON.parse(saved));
    }
  } catch {
    // ignore storage errors
  }

  // Allow URL query overrides, e.g. ?clean=1&ad=auto-success&debug=0
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.has('clean')) {
      merged.cleanMode = params.get('clean') === '1' || params.get('clean') === 'true';
    }
    if (params.has('backend')) {
      const val = params.get('backend');
      if (val === 'local-mock' || val === 'remote') {
        merged.backendMode = val as BackendMode;
      }
    }
    if (params.has('ad')) {
      const val = params.get('ad');
      if (val === 'interactive' || val === 'auto-success' || val === 'auto-skip' || val === 'auto-fail') {
        merged.mockAdBehavior = val as MockAdBehavior;
      }
    }
    if (params.has('debug')) {
      merged.showDevToolbar = params.get('debug') !== '0' && params.get('debug') !== 'false';
    }
  } catch {
    // ignore URL errors
  }

  return merged;
}

export function saveSDKConfig(config: Partial<DuckGameSDKConfig>): DuckGameSDKConfig {
  const next = { ...loadSDKConfig(), ...config };
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
