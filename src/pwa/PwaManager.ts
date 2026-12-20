interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const BANNER_DISMISS_KEY = 'jlzy_pwa_banner_dismissed_v1';

/**
 * Manages Service Worker registration, Android/Chrome install prompt,
 * and subtle dismissible iOS Safari "Add to Home Screen" guidance.
 */
export class PwaManager {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private listeners = new Set<() => void>();
  private bannerEl: HTMLDivElement | null = null;

  public init(): void {
    if (typeof window === 'undefined') return;

    // Register SW only in top-level http(s) contexts (never inside third-party game portal iframes)
    const isTopWindow = (() => {
      try {
        return window.self === window.top;
      } catch {
        return false;
      }
    })();

    if (
      isTopWindow &&
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      const registerSw = () => {
        navigator.serviceWorker
          .register('./sw.js', { scope: './' })
          .then(() => navigator.serviceWorker.ready)
          .then(() => this.warmCurrentShellAssets())
          .catch((err) => {
            console.warn('[PWA] Service Worker registration skipped:', err);
          });
      };
      if (document.readyState === 'complete') {
        registerSw();
      } else {
        window.addEventListener('load', registerSw, { once: true });
      }
    }

    window.addEventListener('beforeinstallprompt', (ev) => {
      ev.preventDefault();
      this.deferredPrompt = ev as BeforeInstallPromptEvent;
      this.notify();
      this.maybeMountBanner();
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      this.removeBanner();
      this.notify();
    });

    // Show gentle dismissible tip on non-standalone iOS Safari
    if (this.shouldShowIosHint()) {
      window.setTimeout(() => this.maybeMountBanner(), 2200);
    }
  }

  public isStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    const navStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    const mqStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    return navStandalone || mqStandalone;
  }

  public isIosSafari(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent;
    const isIos = /iP(hone|ad|od)/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isWebKit = /WebKit/i.test(ua);
    const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    return isIos && isWebKit && !isOtherBrowser;
  }

  public canInstall(): boolean {
    return this.deferredPrompt !== null && !this.isStandalone();
  }

  public shouldShowIosHint(): boolean {
    return this.isIosSafari() && !this.isStandalone();
  }

  public async promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!this.deferredPrompt) return 'unavailable';
    const promptEv = this.deferredPrompt;
    this.deferredPrompt = null;
    this.notify();
    await promptEv.prompt();
    const choice = await promptEv.userChoice;
    if (choice.outcome === 'accepted') {
      this.removeBanner();
    }
    return choice.outcome;
  }

  public onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify(): void {
    this.listeners.forEach((cb) => cb());
  }

  private async warmCurrentShellAssets(): Promise<void> {
    try {
      if (!('caches' in window)) return;
      const cache = await caches.open('jlzy-pwa-v1');
      const urls = Array.from(
        document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[rel="stylesheet"][href]')
      )
        .map((el) => ('src' in el ? el.src : el.href))
        .filter((u) => Boolean(u) && u.startsWith(window.location.origin));
      await Promise.all(
        urls.map(async (u) => {
          const hit = await cache.match(u);
          if (!hit) {
            await cache.add(u).catch(() => {});
          }
        })
      );
    } catch {
      // ignore cache warmup failures
    }
  }

  private isBannerDismissed(): boolean {
    try {
      return window.localStorage.getItem(BANNER_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  }

  private dismissBanner(): void {
    try {
      window.localStorage.setItem(BANNER_DISMISS_KEY, '1');
    } catch {
      // ignore
    }
    this.removeBanner();
  }

  private removeBanner(): void {
    if (this.bannerEl) {
      this.bannerEl.remove();
      this.bannerEl = null;
    }
  }

  private maybeMountBanner(): void {
    if (this.isStandalone() || this.isBannerDismissed() || this.bannerEl) return;
    const canInstall = this.canInstall();
    const isIos = this.shouldShowIosHint();
    if (!canInstall && !isIos) return;

    const banner = document.createElement('div');
    banner.id = 'pwa-install-banner';
    banner.className = 'pwa-install-banner';
    banner.innerHTML = canInstall
      ? `
        <img class="pwa-banner-icon" src="./icons/icon-192.png" alt="救了只鸭" />
        <div class="pwa-banner-text">
          <div class="pwa-banner-title">安装「救了只鸭」到桌面</div>
          <div class="pwa-banner-sub">全屏畅玩 · 已载入关卡支持离线</div>
        </div>
        <button type="button" class="pwa-banner-btn" data-pwa-action="install">安装</button>
        <button type="button" class="pwa-banner-close" data-pwa-action="dismiss" aria-label="关闭">✕</button>
      `
      : `
        <img class="pwa-banner-icon" src="./icons/icon-192.png" alt="救了只鸭" />
        <div class="pwa-banner-text">
          <div class="pwa-banner-title">添加到主屏幕全屏玩</div>
          <div class="pwa-banner-sub">点 Safari 底部分享 ⬆️ →「添加到主屏幕」</div>
        </div>
        <button type="button" class="pwa-banner-close" data-pwa-action="dismiss" aria-label="关闭">✕</button>
      `;

    banner.querySelector('[data-pwa-action="install"]')?.addEventListener('click', () => {
      void this.promptInstall();
    });
    banner.querySelector('[data-pwa-action="dismiss"]')?.addEventListener('click', () => {
      this.dismissBanner();
    });

    document.body.appendChild(banner);
    this.bannerEl = banner;
  }
}
