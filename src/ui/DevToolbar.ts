import type { PwaManager } from '../pwa/PwaManager';
import type { DuckGameSDKHub, MockAdBehavior, SDKLogEntry } from '../sdk';

export function mountDevToolbar(sdk: DuckGameSDKHub, pwa?: PwaManager): void {
  const cfg = sdk.getConfig();
  if (!cfg.showDevToolbar) return;

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.id = 'sdk-dev-fab';
  fab.className = 'sdk-dev-fab';
  fab.textContent = 'SDK 调试';

  const panel = document.createElement('div');
  panel.id = 'sdk-dev-panel';
  panel.className = 'sdk-dev-panel';

  const session = sdk.getAuthSDK().getSession();

  panel.innerHTML = `
    <h4>
      <span>Web SDK 控制台</span>
      <span style="font-size:11px;color:#94a3b8;">UID: ${session.userId}</span>
    </h4>
    <div class="sdk-dev-row">
      <label for="sdk-ad-mode">激励视频模拟</label>
      <select id="sdk-ad-mode" class="sdk-dev-select">
        <option value="interactive">弹窗交互 (默认)</option>
        <option value="auto-success">自动成功领奖</option>
        <option value="auto-skip">自动模拟跳过</option>
        <option value="auto-fail">自动模拟失败</option>
      </select>
    </div>
    <div class="sdk-dev-row">
      <label for="sdk-clean-mode">界面模式</label>
      <select id="sdk-clean-mode" class="sdk-dev-select">
        <option value="0">完整复刻原版</option>
        <option value="1">纯净模式 (隐藏外围)</option>
      </select>
    </div>
    <div class="sdk-dev-btn-grid">
      <button type="button" class="sdk-dev-mini-btn" id="sdk-test-reward">测试激励视频</button>
      <button type="button" class="sdk-dev-mini-btn" id="sdk-test-interstitial">测试插屏广告</button>
      <button type="button" class="sdk-dev-mini-btn" id="sdk-switch-account">切换游客账号</button>
      <button type="button" class="sdk-dev-mini-btn" id="sdk-reset-save">清空本地存档</button>
    </div>
    <div id="sdk-pwa-box" style="margin-bottom:8px;"></div>
    <div style="color:#94a3b8;font-weight:600;">SDK / 接口调用日志</div>
    <div id="sdk-dev-logs" class="sdk-dev-logs"></div>
  `;

  const adSelect = panel.querySelector('#sdk-ad-mode') as HTMLSelectElement;
  const cleanSelect = panel.querySelector('#sdk-clean-mode') as HTMLSelectElement;
  const logsEl = panel.querySelector('#sdk-dev-logs') as HTMLElement;

  adSelect.value = cfg.mockAdBehavior;
  cleanSelect.value = cfg.cleanMode ? '1' : '0';

  const renderLogs = () => {
    const items = sdk.getLogs().slice(0, 25);
    logsEl.innerHTML = items
      .map(
        (item: SDKLogEntry) =>
          `<div class="sdk-dev-log-item"><span style="color:#64748b">${item.time}</span> <span class="sdk-dev-tag sdk-dev-tag--${item.category}">${item.category}</span>${item.action}</div>`,
      )
      .join('');
  };

  renderLogs();
  sdk.onLog(() => renderLogs());

  fab.addEventListener('click', () => {
    panel.classList.toggle('is-open');
  });

  adSelect.addEventListener('change', () => {
    sdk.setMockAdBehavior(adSelect.value as MockAdBehavior);
  });

  cleanSelect.addEventListener('change', () => {
    sdk.updateConfig({ cleanMode: cleanSelect.value === '1' });
    window.location.reload();
  });

  panel.querySelector('#sdk-test-reward')?.addEventListener('click', () => {
    void sdk.getAdSDK().showRewardVideo({
      position: 205,
      origin: 'SDK调试面板触发',
      toast: [{ content: '测试激励视频广告回调', color: '#F6E531' }],
    });
  });

  panel.querySelector('#sdk-test-interstitial')?.addEventListener('click', () => {
    void sdk.getAdSDK().showInterstitial('debug_panel');
  });

  panel.querySelector('#sdk-switch-account')?.addEventListener('click', () => {
    void sdk.getAuthSDK().logout().then(() => window.location.reload());
  });

  panel.querySelector('#sdk-reset-save')?.addEventListener('click', () => {
    sdk.resetAllLocalData();
    window.location.reload();
  });

  const pwaBox = panel.querySelector('#sdk-pwa-box');
  const syncPwaBox = () => {
    if (!pwaBox || !pwa) return;
    if (pwa.canInstall()) {
      pwaBox.innerHTML = `<button type="button" class="sdk-dev-mini-btn" style="width:100%;background:#facc15;color:#0f172a;font-weight:800;" id="sdk-pwa-install">📲 安装 PWA 到桌面</button>`;
      pwaBox.querySelector('#sdk-pwa-install')?.addEventListener('click', () => {
        void pwa.promptInstall();
      });
    } else if (pwa.shouldShowIosHint()) {
      pwaBox.innerHTML = `<div style="font-size:11px;color:#fde047;background:rgba(250,204,21,0.1);padding:6px 8px;border-radius:8px;">Safari 提示：点底部分享 ⬆️ →「添加到主屏幕」</div>`;
    } else {
      pwaBox.innerHTML = '';
    }
  };
  syncPwaBox();
  pwa?.onChange(syncPwaBox);

  document.body.appendChild(fab);
  document.body.appendChild(panel);
}
