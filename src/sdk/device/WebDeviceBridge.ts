import type { IDeviceBridge } from '../types';

export class WebDeviceBridge implements IDeviceBridge {
  private onLog?: (action: string, detail?: unknown) => void;
  private onHideSplash?: () => void;

  constructor(options?: {
    onLog?: (action: string, detail?: unknown) => void;
    onHideSplash?: () => void;
  }) {
    this.onLog = options?.onLog;
    this.onHideSplash = options?.onHideSplash;
  }

  async copyToClipboard(text: string): Promise<boolean> {
    this.onLog?.('copyToClipboard', { text });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        this.showWebToast('已复制到剪贴板');
        return true;
      }
    } catch {
      // fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) this.showWebToast('已复制到剪贴板');
      return ok;
    } catch {
      return false;
    }
  }

  vibrate(durationMs = 40, amplitude = 100): void {
    this.onLog?.('vibrate', { durationMs, amplitude });
    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(Math.max(10, Math.min(300, durationMs)));
      }
    } catch {
      // ignore unsupported browsers
    }
  }

  hideSplashLoading(): void {
    this.onLog?.('hideSplashLoading');
    this.onHideSplash?.();
    const splash = document.getElementById('web-splash');
    if (splash) {
      splash.classList.add('is-hidden');
      window.setTimeout(() => {
        splash.style.display = 'none';
      }, 280);
    }
  }

  onAnalyticsEvent(
    type: 'page' | 'click' | 'levelPass' | 'crash' | 'custom',
    payload: Record<string, unknown>,
  ): void {
    this.onLog?.(`analytics:${type}`, payload);
  }

  openExternalPage(type: 'privacy' | 'agreement' | 'onlineService' | 'checkUpdate' | 'comment'): void {
    this.onLog?.('openExternalPage', { type });
    const titles: Record<typeof type, string> = {
      privacy: '隐私政策',
      agreement: '用户协议',
      onlineService: '在线客服',
      checkUpdate: '版本检测',
      comment: '应用好评',
    };
    const bodies: Record<typeof type, string> = {
      privacy: 'Web 版本本地运行，当前使用浏览器 LocalStorage 存储游戏进度。接入正式登录/合规 SDK 后可在此处跳转正式隐私政策页。',
      agreement: '当前为「救了只鸭」Web 复刻版。接入正式平台 SDK 后可在此处配置用户协议链接。',
      onlineService: '可在 WebDeviceBridge.openExternalPage("onlineService") 中对接企业微信/第三方 Web 客服链接。',
      checkUpdate: '当前 Web 版本已为最新（v1.3.9-web）。',
      comment: '感谢游玩「救了只鸭」Web 版！',
    };
    this.showInfoModal(titles[type], bodies[type]);
  }

  showWebToast(message: string): void {
    const existing = document.getElementById('sdk-web-toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'sdk-web-toast';
    el.className = 'sdk-web-toast';
    el.textContent = message;
    document.body.appendChild(el);
    window.setTimeout(() => {
      el.classList.add('is-fading');
      window.setTimeout(() => el.remove(), 250);
    }, 1800);
  }

  private showInfoModal(title: string, body: string): void {
    const existing = document.getElementById('sdk-info-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'sdk-info-modal';
    overlay.className = 'sdk-ad-overlay';
    overlay.innerHTML = `
      <div class="sdk-ad-card sdk-ad-card--info">
        <div class="sdk-ad-title">${title}</div>
        <p class="sdk-ad-desc">${body}</p>
        <div class="sdk-ad-actions">
          <button type="button" class="sdk-btn sdk-btn--primary" data-close="1">我知道了</button>
        </div>
      </div>
    `;
    overlay.querySelector('[data-close="1"]')?.addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) overlay.remove();
    });
    document.body.appendChild(overlay);
  }
}
