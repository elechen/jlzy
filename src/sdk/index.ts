import { MockAdProvider } from './ad/MockAdProvider';
import { GuestAuthProvider } from './auth/GuestAuthProvider';
import { LocalMockBackend } from './backend/LocalMockBackend';
import { loadSDKConfig, saveSDKConfig } from './config';
import { WebDeviceBridge } from './device/WebDeviceBridge';
import type {
  BackendMode,
  DuckGameSDKConfig,
  IAdSDK,
  IAuthSDK,
  IBackendAdapter,
  IDeviceBridge,
  MockAdBehavior,
  SDKLogEntry,
} from './types';
import { WebNativeBridge } from './WebNativeBridge';

type LogListener = (entry: SDKLogEntry) => void;

export class DuckGameSDKHub {
  private config: DuckGameSDKConfig;
  private adSDK: IAdSDK;
  private authSDK: IAuthSDK;
  private deviceBridge: IDeviceBridge;
  public backend: IBackendAdapter;
  public bridge: WebNativeBridge;

  private mockAdProvider: MockAdProvider;
  private guestAuthProvider: GuestAuthProvider;
  private localMockBackend: LocalMockBackend;

  private logs: SDKLogEntry[] = [];
  private logSeq = 1;
  private logListeners: Set<LogListener> = new Set();
  private readyPromise: Promise<void> | null = null;

  constructor() {
    this.config = loadSDKConfig();

    this.mockAdProvider = new MockAdProvider({
      behavior: this.config.mockAdBehavior,
      countdownSec: this.config.mockAdCountdownSec,
      onLog: (action, detail) => this.pushLog('AD', action, detail),
    });

    this.guestAuthProvider = new GuestAuthProvider((action, detail) =>
      this.pushLog('AUTH', action, detail),
    );

    this.deviceBridge = new WebDeviceBridge({
      onLog: (action, detail) => this.pushLog('NATIVE', action, detail),
    });

    this.adSDK = this.mockAdProvider;
    this.authSDK = this.guestAuthProvider;

    this.localMockBackend = new LocalMockBackend({
      mode: this.config.backendMode,
      getAuth: () => this.authSDK,
      onLog: (action, detail) => this.pushLog('BACKEND', action, detail),
    });
    this.backend = this.localMockBackend;

    this.bridge = new WebNativeBridge({
      getAdSDK: () => this.adSDK,
      getAuthSDK: () => this.authSDK,
      getDeviceBridge: () => this.deviceBridge,
      getConfig: () => this.config,
      onLog: (category, action, detail) => this.pushLog(category, action, detail),
    });
  }

  /**
   * 游戏启动前调用，确保登录会话和本地配置初始化完毕
   */
  ready(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        this.pushLog('SYSTEM', 'sdk.init', { config: this.config });
        await this.authSDK.init?.();
        await this.authSDK.login();
        await this.adSDK.init?.();
        await this.backend.init?.();
        this.pushLog('SYSTEM', 'sdk.ready', {
          userId: this.authSDK.getSession().userId,
          backendMode: this.config.backendMode,
          cleanMode: this.config.cleanMode,
        });
      })();
    }
    return this.readyPromise;
  }

  /** 注入自定义 Web 广告 SDK */
  registerAdSDK(customAdSDK: IAdSDK): void {
    this.adSDK = customAdSDK;
    this.pushLog('SYSTEM', 'registerAdSDK', { custom: true });
  }

  /** 注入自定义 Web 登录/账号 SDK */
  registerAuthSDK(customAuthSDK: IAuthSDK): void {
    this.authSDK = customAuthSDK;
    this.pushLog('SYSTEM', 'registerAuthSDK', { custom: true });
  }

  /** 注入自定义后端适配器 */
  registerBackendAdapter(customBackend: IBackendAdapter): void {
    this.backend = customBackend;
    this.pushLog('SYSTEM', 'registerBackendAdapter', { custom: true });
  }

  /** 注入自定义设备桥接 */
  registerDeviceBridge(customDevice: IDeviceBridge): void {
    this.deviceBridge = customDevice;
    this.pushLog('SYSTEM', 'registerDeviceBridge', { custom: true });
  }

  getAdSDK(): IAdSDK {
    return this.adSDK;
  }

  getAuthSDK(): IAuthSDK {
    return this.authSDK;
  }

  getConfig(): DuckGameSDKConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<DuckGameSDKConfig>): DuckGameSDKConfig {
    this.config = saveSDKConfig(patch);
    if (patch.mockAdBehavior) {
      this.mockAdProvider.setBehavior(patch.mockAdBehavior);
    }
    if (patch.backendMode) {
      this.localMockBackend.setMode(patch.backendMode as BackendMode);
    }
    this.pushLog('SYSTEM', 'updateConfig', patch);
    return this.getConfig();
  }

  setMockAdBehavior(behavior: MockAdBehavior): void {
    this.updateConfig({ mockAdBehavior: behavior });
  }

  /** 主动向 Cocos 游戏派发原生事件（如 gameVoiceToggle / onBackPressed / updateDeviceInfo） */
  emitNativeEvent(func: string, params: Record<string, unknown> = {}): void {
    this.pushLog('NATIVE', `emitToGame:${func}`, params);
    const ccAny = (window as unknown as { cc?: { NativeUtils?: { nativeCallbackJs(s: string): void } } }).cc;
    ccAny?.NativeUtils?.nativeCallbackJs(JSON.stringify({ func, params }));
  }

  resetAllLocalData(): void {
    this.backend.resetLocalState?.();
    const session = this.authSDK.getSession();
    try {
      localStorage.removeItem(`qskjy_${session.userId}`);
    } catch {
      // ignore
    }
    this.pushLog('SYSTEM', 'resetAllLocalData', { userId: session.userId });
  }

  getLogs(): SDKLogEntry[] {
    return [...this.logs];
  }

  onLog(listener: LogListener): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  private pushLog(category: SDKLogEntry['category'], action: string, detail?: unknown): void {
    const now = new Date();
    const time = now.toTimeString().slice(0, 8);
    const entry: SDKLogEntry = {
      id: this.logSeq++,
      time,
      category,
      action,
      detail,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
    for (const fn of this.logListeners) {
      try {
        fn(entry);
      } catch {
        // ignore listener errors
      }
    }
  }
}

declare global {
  interface Window {
    DuckGameSDK: DuckGameSDKHub;
  }
}

export function initDuckGameSDK(): DuckGameSDKHub {
  if (!window.DuckGameSDK) {
    window.DuckGameSDK = new DuckGameSDKHub();
  }
  return window.DuckGameSDK;
}

export * from './types';
export { MockAdProvider } from './ad/MockAdProvider';
export { GuestAuthProvider } from './auth/GuestAuthProvider';
export { LocalMockBackend } from './backend/LocalMockBackend';
export { WebDeviceBridge } from './device/WebDeviceBridge';
