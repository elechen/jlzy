import type { IAuthSDK, UserSession } from '../types';

const SESSION_STORAGE_KEY = 'duck_web_auth_session_v1';

function randomHex(len: number): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function createGuestSession(): UserSession {
  const numericUid = String(100000 + Math.floor(Math.random() * 899999));
  const token = randomHex(32);
  const deviceId = `web-${randomHex(16)}`;
  return {
    accessKey: `${token}_${numericUid}`,
    userId: numericUid,
    nickName: `鸭鸭玩家${numericUid.slice(-4)}`,
    avatarUrl: '',
    deviceId,
    isGuest: true,
  };
}

export class GuestAuthProvider implements IAuthSDK {
  private session: UserSession;
  private onLog?: (action: string, detail?: unknown) => void;

  constructor(onLog?: (action: string, detail?: unknown) => void) {
    this.onLog = onLog;
    this.session = this.loadOrCreateSession();
  }

  async init(): Promise<UserSession> {
    this.onLog?.('init', { userId: this.session.userId, isGuest: this.session.isGuest });
    return this.session;
  }

  async login(): Promise<UserSession> {
    if (!this.session || !this.session.accessKey) {
      this.session = createGuestSession();
      this.persist(this.session);
    }
    this.onLog?.('login', { userId: this.session.userId, nickName: this.session.nickName });
    return this.session;
  }

  getSession(): UserSession {
    return this.session;
  }

  async logout(): Promise<void> {
    this.onLog?.('logout', { prevUserId: this.session.userId });
    this.session = createGuestSession();
    this.persist(this.session);
  }

  async onTokenExpired(): Promise<UserSession | null> {
    this.onLog?.('onTokenExpired', { userId: this.session.userId });
    const refreshed: UserSession = {
      ...this.session,
      accessKey: `${randomHex(32)}_${this.session.userId}`,
    };
    this.session = refreshed;
    this.persist(refreshed);
    return refreshed;
  }

  updateNickName(nickName: string): UserSession {
    const trimmed = nickName.trim();
    if (trimmed) {
      this.session = { ...this.session, nickName: trimmed };
      this.persist(this.session);
      this.onLog?.('updateNickName', { nickName: trimmed });
    }
    return this.session;
  }

  private loadOrCreateSession(): UserSession {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserSession;
        if (parsed && parsed.accessKey && parsed.accessKey.includes('_') && parsed.userId) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    const fresh = createGuestSession();
    this.persist(fresh);
    return fresh;
  }

  private persist(session: UserSession): void {
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }
}
