import type { ApiEnvelope, BackendMode, IAuthSDK, IBackendAdapter } from '../types';

interface MockOrderItem {
  amount: number;
  channel: number;
  createTime: string;
  status: number;
  title: string;
  updateTime: string;
  subType: number;
}

interface MockPlayerState {
  gold: number;
  passLevel: number;
  composeCount: number;
  todayVideoCount: number;
  adTimes: number;
  activeDays: number;
  dailyIncome: number;
  caiYunJinTimes: number;
  bagDailyTimes: number;
  ecpm: number;
  cashRate: number;
  levelCash: number;
  levelCash1: number;
  levelCash2: number;
  savedMsgJson: string;
  orders: MockOrderItem[];
  lastLoginDate: string;
}

const STATE_KEY_PREFIX = 'duck_web_mock_backend_v1_';

function formatDateTime(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatDay(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function createInitialState(): MockPlayerState {
  return {
    gold: 0,
    passLevel: 0,
    composeCount: 0,
    todayVideoCount: 0,
    adTimes: 0,
    activeDays: 1,
    dailyIncome: 8800,
    caiYunJinTimes: 0,
    bagDailyTimes: 10,
    ecpm: 100,
    cashRate: 0.0001,
    levelCash: 0,
    levelCash1: 0,
    levelCash2: 0,
    savedMsgJson: '',
    orders: [],
    lastLoginDate: formatDay(),
  };
}

const DEFAULT_PRODUCT_LIST: Record<string, { rate: number; condition?: string }> = {
  '0': { rate: 0.0001 },
  '1': { rate: 0.00012 },
  '3': { rate: 0.00015 },
  '5': { rate: 0.0002 },
  '10': { rate: 0.0005, condition: '1-24,2-3,3-10' },
  '15': { rate: 0.001, condition: '1-48,2-5,3-20' },
  '25': { rate: 0.005, condition: '1-72,2-7,3-35' },
  '50': { rate: 0.01, condition: '1-120,2-15,3-50' },
};

export class LocalMockBackend implements IBackendAdapter {
  private mode: BackendMode;
  private getAuth: () => IAuthSDK;
  private onLog?: (action: string, detail?: unknown) => void;
  private localConfigs: {
    game_config: Record<string, unknown>;
    task_config: Record<string, unknown>;
    fake_config: Record<string, unknown>;
  } | null = null;
  private configPromise: Promise<void> | null = null;

  constructor(options: {
    mode: BackendMode;
    getAuth: () => IAuthSDK;
    onLog?: (action: string, detail?: unknown) => void;
  }) {
    this.mode = options.mode;
    this.getAuth = options.getAuth;
    this.onLog = options.onLog;
  }

  setMode(mode: BackendMode): void {
    this.mode = mode;
  }

  getMode(): BackendMode {
    return this.mode;
  }

  async init(): Promise<void> {
    if (!this.configPromise) {
      this.configPromise = this.preloadLocalConfigs();
    }
    await this.configPromise;
  }

  shouldIntercept(url: string): boolean {
    if (this.mode !== 'local-mock') return false;
    return (
      url.includes('bp-api.coohua.top') ||
      url.includes('bp-api.shinet.cn') ||
      url.includes('user.shinet.cn') ||
      url.includes('/shua-jlzy/') ||
      url.includes('/bp/user/')
    );
  }

  resetLocalState(): void {
    const uid = this.getAuth().getSession().userId;
    try {
      localStorage.removeItem(STATE_KEY_PREFIX + uid);
      // Also clear Cocos GameLocalData keys for this uid
      localStorage.removeItem(`qskjy_${uid}`);
      localStorage.removeItem('qskjy_accesskey');
    } catch {
      // ignore
    }
  }

  private async preloadLocalConfigs(): Promise<void> {
    try {
      const [gc, tc, fc] = await Promise.all([
        fetch('./game/local-configs/game_config.json').then((r) => r.json()),
        fetch('./game/local-configs/task_config.json').then((r) => r.json()),
        fetch('./game/local-configs/fake_config.json').then((r) => r.json()),
      ]);
      this.localConfigs = {
        game_config: gc,
        task_config: tc,
        fake_config: fc,
      };
      this.onLog?.('preloadLocalConfigs', {
        gameConfigKeys: Object.keys(gc).length,
        taskConfigKeys: Object.keys(tc).length,
        fakeConfigKeys: Object.keys(fc).length,
      });
    } catch (err) {
      console.error('[LocalMockBackend] Failed to preload local configs:', err);
      this.localConfigs = { game_config: {}, task_config: {}, fake_config: {} };
    }
  }

  private getState(): MockPlayerState {
    const uid = this.getAuth().getSession().userId;
    let state = createInitialState();
    try {
      const raw = localStorage.getItem(STATE_KEY_PREFIX + uid);
      if (raw) {
        state = { ...state, ...JSON.parse(raw) };
      }
    } catch {
      // ignore
    }
    const today = formatDay();
    if (state.lastLoginDate !== today) {
      state.lastLoginDate = today;
      state.activeDays += 1;
      state.todayVideoCount = 0;
      state.bagDailyTimes = 10;
      this.saveState(state);
    }
    return state;
  }

  private saveState(state: MockPlayerState): void {
    const uid = this.getAuth().getSession().userId;
    try {
      localStorage.setItem(STATE_KEY_PREFIX + uid, JSON.stringify(state));
    } catch {
      // ignore
    }
  }

  private computeCashRate(passLevel: number): number {
    const keys = Object.keys(DEFAULT_PRODUCT_LIST)
      .map((k) => Number(k))
      .sort((a, b) => b - a);
    for (const k of keys) {
      if (passLevel >= k) {
        return DEFAULT_PRODUCT_LIST[String(k)].rate;
      }
    }
    return 0.0001;
  }

  async handleRequest(method: 'GET' | 'POST', url: string, body: unknown): Promise<ApiEnvelope> {
    await this.init();
    const parsedUrl = new URL(url, window.location.origin);
    const pathname = parsedUrl.pathname;
    const params = parsedUrl.searchParams;
    const session = this.getAuth().getSession();
    const state = this.getState();

    this.onLog?.(`${method} ${pathname}`, { query: Object.fromEntries(params.entries()) });

    // 1. Register accessKey
    if (pathname.endsWith('/bp/user/register')) {
      return {
        code: 0,
        message: 'ok',
        result: { accessKey: session.accessKey },
      };
    }

    // 2. Game Config (bundled APK JsonConfig)
    if (pathname.endsWith('/game/config')) {
      const cfg = this.localConfigs || { game_config: {}, task_config: {}, fake_config: {} };
      return {
        code: 0,
        message: 'ok',
        result: {
          game_config: cfg.game_config,
          task_config: cfg.task_config,
          fake_config: cfg.fake_config,
          newUser: state.passLevel === 0 && !state.savedMsgJson,
          image: session.avatarUrl || '',
          nickName: session.nickName,
          activeDays: state.activeDays,
        },
      };
    }

    // 3. Player Cloud Save Read / Write
    if (pathname.endsWith('/game/message')) {
      return {
        code: 0,
        message: 'ok',
        result: state.savedMsgJson ? encodeURIComponent(state.savedMsgJson) : '',
      };
    }

    if (pathname.endsWith('/game/sync')) {
      if (typeof body === 'string' && body.startsWith('msgJson=')) {
        try {
          state.savedMsgJson = decodeURIComponent(body.slice('msgJson='.length));
          this.saveState(state);
        } catch {
          // ignore
        }
      }
      return { code: 0, message: 'ok', result: true };
    }

    // 4. Main Home Data
    if (pathname.endsWith('/main/page')) {
      state.cashRate = this.computeCashRate(state.passLevel);
      this.saveState(state);
      return {
        code: 0,
        message: 'ok',
        result: {
          gold: state.gold,
          real: state.gold,
          cocosReward: state.ecpm,
          cashRate: state.cashRate,
          composeCount: state.composeCount,
          todayVideoCount: state.todayVideoCount,
          activeDays: state.activeDays,
          adTimes: state.adTimes,
          friendCount: 0,
          dailyIncome: state.dailyIncome,
          passLevel: state.passLevel,
          caiYunJinTimes: state.caiYunJinTimes,
          ecpm: state.ecpm,
          cur1: state.passLevel,
          cur2: state.todayVideoCount,
          levelCash: state.levelCash,
          levelCash1: state.levelCash1,
          levelCash2: state.levelCash2,
          donateInfo: null,
        },
      };
    }

    // 5. Real Cash Withdraw Page
    if (pathname.endsWith('/gold/withdraw/page')) {
      state.cashRate = this.computeCashRate(state.passLevel);
      return {
        code: 0,
        message: 'ok',
        result: {
          gold: state.gold,
          redpack: state.gold,
          bagDailyTimes: state.bagDailyTimes,
          rate: state.cashRate,
          productList: DEFAULT_PRODUCT_LIST,
          dailyTask: {
            complete: state.passLevel,
            target: 3,
            received: false,
            reward: 5000,
          },
        },
      };
    }

    // 6. Add Gold / Redpack
    if (pathname.endsWith('/add/gold')) {
      const count = Number(params.get('count') || 1500);
      const added = Number.isFinite(count) && count > 0 ? Math.floor(count) : 1500;
      state.gold += added;
      state.todayVideoCount += 1;
      state.adTimes += 1;
      this.saveState(state);
      return {
        code: 0,
        message: 'ok',
        result: { gold: state.gold, addGold: added },
      };
    }

    // 7. Withdrawals (real / v2 / level / fake)
    if (
      pathname.endsWith('/gold/withdraw') ||
      pathname.endsWith('/gold/withdraw/v2') ||
      pathname.endsWith('/level/withdraw') ||
      pathname.endsWith('/fake/withdraw')
    ) {
      const amount = Math.max(10, Math.min(100, Math.floor((state.gold * state.cashRate) / 100) || 10));
      state.bagDailyTimes = Math.max(0, state.bagDailyTimes - 1);
      state.orders.unshift({
        amount,
        channel: 1,
        createTime: formatDateTime(),
        status: 1,
        title: 'Web模拟提现',
        updateTime: formatDay(),
        subType: 1,
      });
      this.saveState(state);
      return {
        code: 0,
        message: 'ok',
        result: {
          amount,
          fanxianRedpack: 200,
          status: 1,
        },
      };
    }

    // 8. Cashout Order Record List
    if (pathname.endsWith('/mall/getOrderList')) {
      return {
        code: 0,
        message: 'ok',
        result: state.orders,
      };
    }

    // 9. Cash Return Bag
    if (pathname.endsWith('/cash/return/bag')) {
      return {
        code: 0,
        message: 'ok',
        result: { redpack: 200, gold: state.gold },
      };
    }

    // 10. Receive Daily Task Gold
    if (pathname.endsWith('/receive/daily/task/gold')) {
      state.gold += 3000;
      this.saveState(state);
      return {
        code: 0,
        message: 'ok',
        result: { gold: state.gold, reward: 3000 },
      };
    }

    // 11. Duck Dividend Page & Withdraw
    if (pathname.endsWith('/gold/dividend/page')) {
      return {
        code: 0,
        message: 'ok',
        result: {
          dailyIncome: state.dailyIncome,
          totalIncome: state.dailyIncome * state.activeDays,
          productList: {
            first: [
              { id: 1, money: 0.3, conditon: '通过第1关' },
              { id: 2, money: 1.0, conditon: '通过第5关' },
            ],
            second: [{ id: 3, money: 5.0, conditon: '通过第10关' }],
            third: [{ id: 4, money: 20.0, conditon: '通过第20关' }],
          },
        },
      };
    }

    if (pathname.endsWith('/gold/dividend/withdraw')) {
      state.orders.unshift({
        amount: 30,
        channel: 1,
        createTime: formatDateTime(),
        status: 1,
        title: '鸭鸭分红(模拟)',
        updateTime: formatDay(),
        subType: 2,
      });
      this.saveState(state);
      return { code: 0, message: 'ok', result: { success: true } };
    }

    // 12. Rank List
    if (pathname.endsWith('/get/rank/list')) {
      const mockNames = [
        '拧螺丝大师',
        '救鸭小能手',
        '金鸭守护者',
        '木板粉碎机',
        '星河小鸭',
        '快乐打工人',
        '解谜达人',
        '冲榜冠军',
        '极速通关王',
        '幸运嘎嘎鸭',
      ];
      const list = mockNames.map((nickName, idx) => ({
        userId: 900001 + idx,
        nickName,
        grade: Math.max(1, 35 - idx * 3),
        image: '',
      }));
      list.push({
        userId: Number(session.userId) || 100001,
        nickName: session.nickName,
        grade: state.passLevel,
        image: session.avatarUrl || '',
      });
      list.sort((a, b) => b.grade - a.grade);
      return { code: 0, message: 'ok', result: list };
    }

    // 13. Barrage (Virtual Users)
    if (pathname.endsWith('/virtual/user/info')) {
      return {
        code: 0,
        message: 'ok',
        result: [
          { nickName: '柠檬鸭鸭', amount: 0.3, money: 0.3, desc: '刚刚成功通关领取了奖励' },
          { nickName: '螺丝奇才', amount: 1.2, money: 1.2, desc: '连过5关解锁了新鸭子图鉴' },
          { nickName: '嘎嘎冒险家', amount: 5.0, money: 5.0, desc: '完成每日任务获得丰厚奖励' },
          { nickName: '木板大师', amount: 0.5, money: 0.5, desc: '刚刚成功救出小黄鸭' },
        ],
      };
    }

    // 14. User Profile / Setting Info
    if (pathname.endsWith('/user/info')) {
      return {
        code: 0,
        message: 'ok',
        result: {
          photoUrl: session.avatarUrl || '',
          anonymousUser: session.isGuest,
          nickName: session.nickName,
          userId: Number(session.userId) || 100001,
          version: 139,
          amount: Math.floor(state.gold * state.cashRate),
          qQCode: '',
          todayAmount: 0,
          grade: state.passLevel,
          upgradeTarget: state.passLevel + 1,
          current: state.passLevel,
          goldAmount: state.gold,
          showInvite: false,
          activeValue: state.activeDays * 10,
        },
      };
    }

    // 15. Level / Merge / Guide Reports
    if (
      pathname.endsWith('/game/pass/report') ||
      pathname.endsWith('/compose/caishen/report') ||
      pathname.endsWith('/round/pass/report') ||
      pathname.endsWith('/compose/detail/report') ||
      pathname.endsWith('/beginner/guidance/dot')
    ) {
      const times = Number(params.get('times') || 0);
      if (times > state.passLevel) {
        state.passLevel = times;
        state.cashRate = this.computeCashRate(state.passLevel);
      } else if (pathname.endsWith('/compose/caishen/report')) {
        state.passLevel += 1;
        state.cashRate = this.computeCashRate(state.passLevel);
      }
      state.composeCount += 1;
      this.saveState(state);
      return {
        code: 0,
        message: 'ok',
        result: {
          passLevel: state.passLevel,
          cashRate: state.cashRate,
        },
      };
    }

    // 16. Cancel User / Feedback / Cert Match / Hot Update / Fallback
    if (pathname.endsWith('/bp/user/cancelUser')) {
      this.resetLocalState();
      return { code: 0, message: 'ok', result: true };
    }

    if (pathname.endsWith('/bp-extra-service/cert/match')) {
      return { code: 0, message: 'ok', result: true };
    }

    if (pathname.endsWith('/save/suggest/info')) {
      return { code: 0, message: '已收到您的反馈', result: true };
    }

    return { code: 0, message: 'ok', result: {} };
  }
}
