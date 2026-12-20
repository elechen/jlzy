import './style.css';
import { PwaManager } from './pwa/PwaManager';
import { initDuckGameSDK } from './sdk';
import { mountDevToolbar } from './ui/DevToolbar';

declare global {
  interface Window {
    boot?: () => void;
    _CCSettings?: Record<string, unknown>;
  }
}

function loadClassicScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = (err) => reject(new Error(`Failed to load script: ${src} (${String(err)})`));
    document.body.appendChild(script);
  });
}

function installWebAudioAutoUnlock(): void {
  const unlock = () => {
    try {
      const ccAny = (window as unknown as { cc?: { sys?: { __audioSupport?: { context?: AudioContext } } } }).cc;
      const ctx = ccAny?.sys?.__audioSupport?.context;
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // ignore
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
}

async function bootstrap(): Promise<void> {
  const splashText = document.getElementById('web-splash-text');
  const splashBar = document.getElementById('web-splash-bar');

  const pwa = new PwaManager();
  pwa.init();

  const sdk = initDuckGameSDK();
  await sdk.ready();
  mountDevToolbar(sdk, pwa);
  installWebAudioAutoUnlock();

  try {
    if (splashText) splashText.textContent = '加载游戏配置...';
    if (splashBar) splashBar.style.width = '20%';
    await loadClassicScript('./game/src/settings.js');

    if (splashText) splashText.textContent = '加载 Cocos 2.4.11 Web 引擎...';
    if (splashBar) splashBar.style.width = '55%';
    await loadClassicScript('./game/cocos2d-js-min.js');

    if (splashText) splashText.textContent = '启动游戏场景...';
    if (splashBar) splashBar.style.width = '80%';
    await loadClassicScript('./game/main.js');

    if (typeof window.boot === 'function') {
      window.boot();
    } else {
      throw new Error('window.boot is not defined after loading ./game/main.js');
    }
  } catch (err) {
    console.error('[bootstrap] Failed to start game:', err);
    if (splashText) {
      splashText.textContent = `启动失败：${err instanceof Error ? err.message : String(err)}`;
    }
  }
}

void bootstrap();
