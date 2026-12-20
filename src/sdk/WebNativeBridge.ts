import type {
  DuckGameSDKConfig,
  IAdSDK,
  IAuthSDK,
  IDeviceBridge,
  NativeCallPayload,
  RewardVideoRequest,
} from './types';

export class WebNativeBridge {
  private getAdSDK: () => IAdSDK;
  private getAuthSDK: () => IAuthSDK;
  private getDeviceBridge: () => IDeviceBridge;
  private getConfig: () => DuckGameSDKConfig;
  private onLog: (category: 'AD' | 'AUTH' | 'NATIVE' | 'SYSTEM', action: string, detail?: unknown) => void;

  constructor(deps: {
    getAdSDK: () => IAdSDK;
    getAuthSDK: () => IAuthSDK;
    getDeviceBridge: () => IDeviceBridge;
    getConfig: () => DuckGameSDKConfig;
    onLog: (category: 'AD' | 'AUTH' | 'NATIVE' | 'SYSTEM', action: string, detail?: unknown) => void;
  }) {
    this.getAdSDK = deps.getAdSDK;
    this.getAuthSDK = deps.getAuthSDK;
    this.getDeviceBridge = deps.getDeviceBridge;
    this.getConfig = deps.getConfig;
    this.onLog = deps.onLog;
  }

  /**
   * 对应原 APK NativeUtils.callNative (同步返回 JSON 字符串)
   */
  callNative(payload: NativeCallPayload): string {
    const { func, params } = payload;
    this.onLog('NATIVE', `sync:${func}`, params);

    switch (func) {
      case 'listDeviceInfo': {
        const session = this.getAuthSDK().getSession();
        const cfg = this.getConfig();
        return JSON.stringify({
          appId: '2237',
          pkgId: '1842',
          dspMode: 0,
          newCheck: false,
          cityCode: '110108',
          dmp: 100,
          accessKey: session.accessKey,
          userId: session.userId,
          deviceId: session.deviceId,
          oaid: session.deviceId,
          androidId: session.deviceId,
          brand: 'WEB',
          gps: '0,0',
          bs: 'web',
          appVersion: '1.3.9',
          targetApi: 33,
          os: 'web',
          channel: 'WEB_CHANNEL',
          rom: 'web',
          romVersion: '1.0',
          osVersion: '1.0',
          env: 'production',
          pkg: 'com.hnyf.jlzy.web',
          immersion: '0',
          time: String(Date.now()),
          mac: '00:00:00:00:00:00',
          statusHeight: 0,
          bottomHeight: 0,
          // 原代码: this.isPass = (0 == t.isPass); getShenHeBoolen = (isPass && !isGameProxy)
          // cleanMode=false -> isPass=1 (不进入审核隐藏), cleanMode=true -> isPass=0 (进入纯净模式)
          isPass: cfg.cleanMode ? 0 : 1,
          isGameProxy: false,
          sign: 'web-sign',
          staticSkip: 0,
          staticBottomMargin: 0,
          model: navigator.userAgent.slice(0, 64),
          ua: navigator.userAgent,
          isVivoLock: false,
          isOppoLock: false,
        });
      }

      case 'getBlackBox':
        return JSON.stringify({ blackBox: `web_bb_${Date.now()}` });

      case 'getSign':
        return JSON.stringify({ sign: `web_sign_${Date.now()}` });

      case 'common#go_comment':
        this.getDeviceBridge().openExternalPage('comment');
        return JSON.stringify({ ok: true });

      default:
        return JSON.stringify({ func, params, ok: true });
    }
  }

  /**
   * 对应原 APK NativeUtils.callNativeAsync (单向异步通知)
   */
  callNativeAsync(payload: NativeCallPayload): void {
    const { func, params } = payload;
    const device = this.getDeviceBridge();

    switch (func) {
      case 'alertInsertAd':
        this.onLog('AD', 'alertInsertAd', params);
        void this.getAdSDK().showInterstitial('interstitial');
        return;

      case 'alertStaticAd':
        this.onLog('AD', 'alertStaticAd', params);
        this.getAdSDK().showStaticAd?.('static');
        return;

      case 'closeStaticAd':
        this.onLog('AD', 'closeStaticAd', params);
        this.getAdSDK().closeStaticAd?.();
        return;

      case 'logout':
        this.onLog('AUTH', 'logout', params);
        void this.getAuthSDK().logout().then(() => {
          window.location.reload();
        });
        return;

      case 'tokenExpired':
        this.onLog('AUTH', 'tokenExpired', params);
        void this.getAuthSDK().onTokenExpired();
        return;

      case 'copyStrToClipboard': {
        const text = String((params && (params.str ?? params.text ?? params.content)) || '');
        void device.copyToClipboard(text);
        return;
      }

      case 'startVibrate':
      case 'startVibrateConfig': {
        const duration = Number(params?.duration ?? 40);
        const amplitude = Number(params?.amplitude ?? 100);
        device.vibrate(duration, amplitude);
        return;
      }

      case 'hideLoading':
        device.hideSplashLoading();
        return;

      case 'hitPage':
        device.onAnalyticsEvent('page', params || {});
        return;

      case 'hitClick':
        device.onAnalyticsEvent('click', params || {});
        return;

      case 'hitLevelPass':
        device.onAnalyticsEvent('levelPass', params || {});
        return;

      case 'cocosCrash':
        device.onAnalyticsEvent('crash', params || {});
        return;

      case 'navigatePrivacy':
        device.openExternalPage('privacy');
        return;

      case 'navigateAgreement':
        device.openExternalPage('agreement');
        return;

      case 'navigateOnlineService':
        device.openExternalPage('onlineService');
        return;

      case 'checkUpdate':
        device.openExternalPage('checkUpdate');
        return;

      case 'withdrawReport':
      case 'callNativeReportWithdraw':
      case 'fakeWithdraw':
      case 'fakeVideo':
      case 'closeFunc':
        this.onLog('NATIVE', `async:${func}`, params);
        return;

      default:
        this.onLog('NATIVE', `async:${func}`, params);
    }
  }

  /**
   * 对应原 APK NativeUtils.callNativeWithCallbackAsync (带异步回调，核心用于激励视频广告)
   */
  callNativeWithCallbackAsync(
    payload: NativeCallPayload,
    nativeCallbackJs: (jsonStr: string) => void,
  ): void {
    const { func, params } = payload;

    if (func === 'callNativeVideo' || func === 'callNativeVideoWithEcpm' || func === 'callSettingVideo') {
      const req: RewardVideoRequest = {
        position: Number(params?.position ?? 0),
        origin: typeof params?.origin === 'string' ? params.origin : undefined,
        toast: Array.isArray(params?.toast) ? (params.toast as RewardVideoRequest['toast']) : undefined,
      };
      this.onLog('AD', `request:${func}`, req);

      void this.getAdSDK()
        .showRewardVideo(req)
        .then((res) => {
          nativeCallbackJs(
            JSON.stringify({
              func,
              params: {
                result: res.result,
                redBag: res.redBag ?? 333,
                ecpm: res.ecpm ?? 100,
                fromSkipVideo: res.fromSkipVideo ?? false,
                skipFakeRate: res.skipFakeRate ?? 1,
              },
            }),
          );
        })
        .catch((err) => {
          this.onLog('AD', `error:${func}`, String(err));
          nativeCallbackJs(
            JSON.stringify({
              func,
              params: { result: 'fail' },
            }),
          );
        });
      return;
    }

    this.onLog('NATIVE', `asyncCb:${func}`, params);
    nativeCallbackJs(JSON.stringify({ func, params: { ...(params || {}), result: 'success' } }));
  }
}
