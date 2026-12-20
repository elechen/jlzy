# Web SDK 接入指南（广告 / 登录 / 后端）

本项目已将原 Android APK 内的所有原生桥接调用（`NativeUtils`、`GameUtils.showRewardVideo`、`HttpHeaderMessage`、`HttpHelper`）统一抽象到全局 `window.DuckGameSDK`（源码位于 `src/sdk/`）。

默认开箱提供：
- **广告**：`MockAdProvider`（可视化激励视频/插屏模拟弹窗）
- **登录**：`GuestAuthProvider`（本地持久化游客账号）
- **后端**：`LocalMockBackend`（读取 APK 内置 `JsonConfig` + `localStorage` 持久化）

---

## 1. 接入真实 Web 广告 SDK（`IAdSDK`）

在 `src/main.ts` 的 `await sdk.ready()` 之前（或外部脚本中）调用 `sdk.registerAdSDK(...)`：

```ts
import { initDuckGameSDK, type IAdSDK, type RewardVideoRequest, type RewardVideoResult } from './sdk';

const myWebAdSDK: IAdSDK = {
  async init() {
    // 初始化第三方广告 SDK（如 Google IMA / Poki / CrazyGames / 微信小游戏 / 自研 H5 广告）
  },

  async showRewardVideo(req: RewardVideoRequest): Promise<RewardVideoResult> {
    // req.position 对应原游戏 AddRewardPositon 枚举，参见下方广告位表
    const watched = await window.ThirdPartyAds.showRewarded(String(req.position));
    if (watched === 'completed') {
      return { result: 'success', redBag: 333, ecpm: 120 };
    }
    if (watched === 'skipped') {
      return { result: 'skip' };
    }
    return { result: 'fail' };
  },

  async showInterstitial(placement?: string): Promise<void> {
    await window.ThirdPartyAds.showInterstitial(placement);
  },

  showStaticAd(placement?: string) {
    window.ThirdPartyAds.showBanner?.(placement);
  },

  closeStaticAd() {
    window.ThirdPartyAds.hideBanner?.();
  },
};

const sdk = initDuckGameSDK();
sdk.registerAdSDK(myWebAdSDK);
```

### 激励视频广告位 ID 映射表（`AddRewardPositon`）

| `position` | 业务场景 | 奖励效果 |
| :---: | :--- | :--- |
| `101` | 大街偶遇 (`UI_RunInto`) | 红包 + 钻石 |
| `201` | 惊喜红包（不加奖励） | 金币/钻石 |
| `204` | 失败复活 (`UI_ReviveLayer`) | 移除槽位钉子并继续游戏 |
| `205` | 消除道具 (`UI_PropClear`) | 消除两组钉子 |
| `206` | 打乱道具 (`UI_PropShuffle`) | 打乱钉子颜色 |
| `207` | 摇摇道具 (`UI_PropShake`) | 摇动木板 |
| `208` | 螺丝刀/加槽位道具 (`UI_AddGride`) | 增加暂存槽位 |
| `209` | 看视频加钻石 (`UI_AddDiamond` / 道具弹窗) | 获得钻石与红包 |
| `301` | 惊喜红包主动领取 (`UI_SurpriseLayer` / `2`) | 十倍奖励 |
| `302` | 跳过视频奖励 | 跳过补偿奖励 |
| `303` | 公积金红包 | 公积金奖励 |
| `401` / `402` | 强弹视频广告 | 关卡节奏强弹视频 |

---

## 2. 接入真实 Web 登录 SDK（`IAuthSDK`）

实现 `IAuthSDK` 并调用 `sdk.registerAuthSDK(...)`：

```ts
import { initDuckGameSDK, type IAuthSDK, type UserSession } from './sdk';

let currentSession: UserSession = {
  accessKey: 'placeholder_100001',
  userId: '100001',
  nickName: '玩家',
  avatarUrl: '',
  deviceId: 'web-device-001',
  isGuest: false,
};

const myAuthSDK: IAuthSDK = {
  async login(): Promise<UserSession> {
    // 调用微信 H5 / OAuth / 自有账号中心获取 token 与数字型 userId
    const res = await window.MyAccountCenter.login();
    // 注意：accessKey 需满足 "<token>_<numericUserId>" 格式以兼容游戏内部 UID 解析
    currentSession = {
      accessKey: `${res.token}_${res.userId}`,
      userId: String(res.userId),
      nickName: res.nickName,
      avatarUrl: res.avatarUrl,
      deviceId: res.deviceId,
      isGuest: false,
    };
    return currentSession;
  },

  getSession(): UserSession {
    return currentSession;
  },

  async logout(): Promise<void> {
    await window.MyAccountCenter.logout();
  },

  async onTokenExpired(): Promise<UserSession | null> {
    return this.login();
  },
};

const sdk = initDuckGameSDK();
sdk.registerAuthSDK(myAuthSDK);
```

---

## 3. 切换真实后端与界面模式

可通过 `src/sdk/config.ts` 或 URL 参数动态控制：
- **关闭调试工具栏（线上发布）**：`showDevToolbar: false` 或 URL 传 `?debug=0`
- **切换纯净模式（隐藏网赚/提现外围入口）**：`cleanMode: true` 或 URL 传 `?clean=1`
- **连接真实后端服务器**：`backendMode: 'remote'`（同时可调用 `sdk.registerBackendAdapter(...)` 自定义鉴权头与代理转发）
