export interface RewardVideoToastSegment {
  content: string;
  color?: string;
  newline?: boolean;
}

export interface RewardVideoRequest {
  /** 原游戏 AddRewardPositon 枚举值（如 204=复活, 205=消除道具 等） */
  position: number;
  origin?: string;
  toast?: RewardVideoToastSegment[];
}

export interface RewardVideoResult {
  result: 'success' | 'skip' | 'fail';
  redBag?: number;
  ecpm?: number;
  fromSkipVideo?: boolean;
  skipFakeRate?: number;
}

/**
 * 广告 SDK 标准接口
 * 后续接入穿山甲/广点通/Google IMA/Poki/微信小游戏/自研 Web 广告 SDK 时，
 * 实现本接口并调用 `window.DuckGameSDK.registerAdSDK(customAdSDK)` 即可。
 */
export interface IAdSDK {
  init?(): Promise<void>;
  showRewardVideo(req: RewardVideoRequest): Promise<RewardVideoResult>;
  showInterstitial(placement?: string): Promise<void>;
  showStaticAd?(placement?: string): void;
  closeStaticAd?(): void;
}

export interface UserSession {
  /** 必须遵循 "<token>_<numericUserId>" 格式以兼容游戏内 uid 解析 */
  accessKey: string;
  userId: string;
  nickName: string;
  avatarUrl: string;
  deviceId: string;
  isGuest: boolean;
}

/**
 * 登录 / 账号 SDK 标准接口
 * 后续接入微信 H5 / OAuth / 渠道联运登录 SDK 时，
 * 实现本接口并调用 `window.DuckGameSDK.registerAuthSDK(customAuthSDK)` 即可。
 */
export interface IAuthSDK {
  init?(): Promise<UserSession>;
  login(): Promise<UserSession>;
  getSession(): UserSession;
  logout(): Promise<void>;
  onTokenExpired(): Promise<UserSession | null>;
}

export interface ApiEnvelope<T = unknown> {
  code: number;
  message: string;
  result: T;
}

/**
 * 后端接口适配器：支持默认本地 Mock 后端，也可切换为远端 HTTP 服务。
 */
export interface IBackendAdapter {
  init?(): Promise<void>;
  shouldIntercept(url: string): boolean;
  handleRequest(method: 'GET' | 'POST', url: string, body: unknown): Promise<ApiEnvelope>;
  resetLocalState?(): void;
}

export interface IDeviceBridge {
  copyToClipboard(text: string): Promise<boolean>;
  vibrate(durationMs?: number, amplitude?: number): void;
  hideSplashLoading(): void;
  onAnalyticsEvent(type: 'page' | 'click' | 'levelPass' | 'crash' | 'custom', payload: Record<string, unknown>): void;
  openExternalPage(type: 'privacy' | 'agreement' | 'onlineService' | 'checkUpdate' | 'comment'): void;
}

export type MockAdBehavior = 'interactive' | 'auto-success' | 'auto-skip' | 'auto-fail';
export type BackendMode = 'local-mock' | 'remote';

export interface DuckGameSDKConfig {
  /** 纯净审核模式（true 时隐藏部分提现/分红外围入口；false 为完整复刻原版） */
  cleanMode: boolean;
  /** 后端模式：local-mock（纯前端开箱即玩）或 remote（走远端接口） */
  backendMode: BackendMode;
  /** 远端后端基础地址（仅 backendMode='remote' 时生效） */
  remoteBaseUrl: string;
  /** 默认模拟广告行为 */
  mockAdBehavior: MockAdBehavior;
  /** 模拟激励视频倒计时秒数（仅 interactive 模式） */
  mockAdCountdownSec: number;
  /** 是否显示左下/右上可折叠开发者调试工具栏 */
  showDevToolbar: boolean;
}

export interface NativeCallPayload {
  func: string;
  params: Record<string, unknown>;
}

export interface SDKLogEntry {
  id: number;
  time: string;
  category: 'AD' | 'AUTH' | 'BACKEND' | 'NATIVE' | 'SYSTEM';
  action: string;
  detail?: unknown;
}

export const AD_POSITION_NAMES: Record<number, string> = {
  101: '大街偶遇',
  201: '惊喜红包(不加奖励)',
  204: '失败复活',
  205: '消除道具',
  206: '打乱道具',
  207: '摇摇道具',
  208: '螺丝刀/加槽位道具',
  209: '看视频加钻石',
  301: '惊喜红包(主动领取)',
  302: '跳过视频奖励',
  303: '公积金红包',
  401: '插屏/强弹视频(加奖励)',
  402: '插屏/强弹视频(不加奖励)',
};
