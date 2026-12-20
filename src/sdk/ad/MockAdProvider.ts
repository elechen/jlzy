import { AD_POSITION_NAMES, type IAdSDK, type MockAdBehavior, type RewardVideoRequest, type RewardVideoResult } from '../types';

declare global {
  interface Window {
    cc?: {
      game?: { pause(): void; resume(): void; isPaused?(): boolean };
      audioEngine?: { pauseMusic(): void; resumeMusic(): void };
    };
  }
}

export class MockAdProvider implements IAdSDK {
  private behavior: MockAdBehavior;
  private countdownSec: number;
  private activeOverlay: HTMLElement | null = null;
  private onLog?: (action: string, detail?: unknown) => void;

  constructor(options: {
    behavior: MockAdBehavior;
    countdownSec: number;
    onLog?: (action: string, detail?: unknown) => void;
  }) {
    this.behavior = options.behavior;
    this.countdownSec = Math.max(1, options.countdownSec);
    this.onLog = options.onLog;
  }

  setBehavior(behavior: MockAdBehavior): void {
    this.behavior = behavior;
  }

  getBehavior(): MockAdBehavior {
    return this.behavior;
  }

  private pauseGameAudio(): void {
    try {
      window.cc?.audioEngine?.pauseMusic();
    } catch {
      // ignore
    }
  }

  private resumeGameAudio(): void {
    try {
      window.cc?.audioEngine?.resumeMusic();
    } catch {
      // ignore
    }
  }

  async showRewardVideo(req: RewardVideoRequest): Promise<RewardVideoResult> {
    const posName = AD_POSITION_NAMES[req.position] || `广告位 #${req.position}`;
    this.onLog?.('showRewardVideo', { position: req.position, posName, behavior: this.behavior, req });

    if (this.behavior === 'auto-success') {
      return { result: 'success', redBag: 333, ecpm: 120, fromSkipVideo: false, skipFakeRate: 1 };
    }
    if (this.behavior === 'auto-skip') {
      return { result: 'skip', redBag: 120, ecpm: 80, fromSkipVideo: true, skipFakeRate: 0.5 };
    }
    if (this.behavior === 'auto-fail') {
      return { result: 'fail' };
    }

    return this.openInteractiveRewardModal(req, posName);
  }

  async showInterstitial(placement = 'default'): Promise<void> {
    this.onLog?.('showInterstitial', { placement, behavior: this.behavior });
    if (this.behavior !== 'interactive') {
      return;
    }

    return new Promise<void>((resolve) => {
      this.removeOverlay();
      this.pauseGameAudio();

      const overlay = document.createElement('div');
      overlay.className = 'sdk-ad-overlay';
      overlay.id = 'sdk-mock-interstitial';
      overlay.innerHTML = `
        <div class="sdk-ad-card sdk-ad-card--interstitial">
          <div class="sdk-ad-badge">模拟插屏广告 · AdSDK Interface</div>
          <div class="sdk-ad-title">插屏广告位 (${placement})</div>
          <p class="sdk-ad-desc">此弹窗由 <code>MockAdProvider.showInterstitial()</code> 驱动，后续通过 <code>window.DuckGameSDK.registerAdSDK()</code> 即可无缝接入真实 Web 广告 SDK。</p>
          <div class="sdk-ad-actions">
            <button type="button" class="sdk-btn sdk-btn--primary" data-action="close">关闭广告</button>
          </div>
        </div>
      `;

      const closeBtn = overlay.querySelector('[data-action="close"]') as HTMLButtonElement;
      closeBtn.addEventListener('click', () => {
        this.removeOverlay();
        this.resumeGameAudio();
        resolve();
      });

      document.body.appendChild(overlay);
      this.activeOverlay = overlay;
    });
  }

  showStaticAd(placement = 'banner'): void {
    this.onLog?.('showStaticAd', { placement });
  }

  closeStaticAd(): void {
    this.onLog?.('closeStaticAd');
  }

  private openInteractiveRewardModal(req: RewardVideoRequest, posName: string): Promise<RewardVideoResult> {
    return new Promise<RewardVideoResult>((resolve) => {
      this.removeOverlay();
      this.pauseGameAudio();

      let remain = this.countdownSec;
      let timerId: number | null = null;
      let finished = false;

      const rewardDesc = (req.toast || []).map((seg) => seg.content).join(' ') || '观看完整广告获得丰厚奖励';

      const overlay = document.createElement('div');
      overlay.className = 'sdk-ad-overlay';
      overlay.id = 'sdk-mock-reward-video';
      overlay.innerHTML = `
        <div class="sdk-ad-card">
          <div class="sdk-ad-header">
            <span class="sdk-ad-badge">模拟激励视频 · IAdSDK</span>
            <span class="sdk-ad-timer" id="sdk-ad-timer">${remain}s 后可领奖</span>
          </div>
          <div class="sdk-ad-video-stage">
            <div class="sdk-ad-play-ring">▶</div>
            <div class="sdk-ad-pos-name">${posName}</div>
            <div class="sdk-ad-pos-sub">Position ID: ${req.position}</div>
            <div class="sdk-ad-progress"><div class="sdk-ad-progress-bar" id="sdk-ad-progress-bar"></div></div>
          </div>
          <div class="sdk-ad-reward-tip">${rewardDesc}</div>
          <div class="sdk-ad-actions">
            <button type="button" class="sdk-btn sdk-btn--primary" data-action="success" id="sdk-ad-btn-success">
              立即完成领奖 (success)
            </button>
            <div class="sdk-ad-secondary-row">
              <button type="button" class="sdk-btn sdk-btn--warn" data-action="skip">模拟跳过 (skip)</button>
              <button type="button" class="sdk-btn sdk-btn--danger" data-action="fail">模拟失败 (fail)</button>
            </div>
          </div>
        </div>
      `;

      const timerEl = overlay.querySelector('#sdk-ad-timer') as HTMLElement;
      const barEl = overlay.querySelector('#sdk-ad-progress-bar') as HTMLElement;

      const finish = (res: RewardVideoResult) => {
        if (finished) return;
        finished = true;
        if (timerId !== null) {
          window.clearInterval(timerId);
        }
        this.removeOverlay();
        this.resumeGameAudio();
        this.onLog?.('rewardVideoResult', { position: req.position, ...res });
        resolve(res);
      };

      const startMs = Date.now();
      const totalMs = this.countdownSec * 1000;
      timerId = window.setInterval(() => {
        const elapsed = Date.now() - startMs;
        const pct = Math.min(100, (elapsed / totalMs) * 100);
        barEl.style.width = `${pct.toFixed(1)}%`;
        remain = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
        if (remain <= 0) {
          timerEl.textContent = '已满足领奖条件 ✓';
          timerEl.classList.add('sdk-ad-timer--done');
          if (timerId !== null) {
            window.clearInterval(timerId);
            timerId = null;
          }
        } else {
          timerEl.textContent = `${remain}s 后可领奖`;
        }
      }, 100);

      overlay.querySelector('[data-action="success"]')?.addEventListener('click', () => {
        finish({ result: 'success', redBag: 333, ecpm: 120, fromSkipVideo: false, skipFakeRate: 1 });
      });
      overlay.querySelector('[data-action="skip"]')?.addEventListener('click', () => {
        finish({ result: 'skip', redBag: 0, ecpm: 50, fromSkipVideo: true, skipFakeRate: 0.5 });
      });
      overlay.querySelector('[data-action="fail"]')?.addEventListener('click', () => {
        finish({ result: 'fail' });
      });

      document.body.appendChild(overlay);
      this.activeOverlay = overlay;
    });
  }

  private removeOverlay(): void {
    if (this.activeOverlay && this.activeOverlay.parentNode) {
      this.activeOverlay.parentNode.removeChild(this.activeOverlay);
    }
    this.activeOverlay = null;
  }
}
