import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { GameId, PublicPlayerSession, UserRole } from '../src/shared/types';
import { ConfigStore } from './configStore';
import { getSessionSecret } from './env';
import { DistributedStore, StoredSessionRecord } from './redisStore';

export interface ActiveSession {
  sessionId: string;
  tokenHash: string;
  username: string;
  role: UserRole;
  avatarId: string;
  connectedAt: number;
  lastSeen: number;
  wsConnected: boolean;
  disconnectedAt: number | null;
  currentRoomId: string | null;
  currentGameId: GameId | null;
  instanceId: string | null;
}

export function hashSessionToken(token: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(token, 'utf8').digest('hex');
}

export class SessionManager {
  public readonly instanceId: string;
  private store: DistributedStore;
  private configStore: ConfigStore;
  private localSockets = new Map<
    string,
    { ws: WebSocket; nonce: string; onMessage: (envelope: any) => void }
  >();
  private sessionUnsubscribers = new Map<string, () => Promise<void>>();
  private expiryListeners: Array<(session: ActiveSession) => Promise<void> | void> = [];

  public readonly DISCONNECT_GRACE_MS = 45_000;
  public readonly IDLE_TIMEOUT_MS = 30 * 60_000;

  constructor(store: DistributedStore, configStore: ConfigStore, instanceId?: string) {
    this.store = store;
    this.configStore = configStore;
    this.instanceId = instanceId || crypto.randomUUID();
  }

  onSessionExpired(listener: (session: ActiveSession) => Promise<void> | void): void {
    this.expiryListeners.push(listener);
  }

  private fromRecord(rec: StoredSessionRecord): ActiveSession {
    return { ...rec };
  }

  toPublicSession(s: ActiveSession | StoredSessionRecord): PublicPlayerSession {
    return {
      sessionId: s.sessionId,
      username: s.username,
      role: s.role,
      avatarId: s.avatarId,
      connectedAt: s.connectedAt,
      wsConnected: s.wsConnected,
      currentRoomId: s.currentRoomId,
      currentGameId: s.currentGameId,
    };
  }

  async getActiveCount(): Promise<number> {
    const list = await this.store.listSessions();
    return list.length;
  }

  async getNormalPlayerCount(): Promise<number> {
    const list = await this.store.listSessions();
    return list.filter((s) => s.role === 'player').length;
  }

  async getMaxNormalPlayers(): Promise<number> {
    const limit = await this.configStore.getGlobalLimit();
    return Math.max(0, limit - 2);
  }

  async isPlatformFull(): Promise<boolean> {
    const [sessions, limit] = await Promise.all([
      this.store.listSessions(),
      this.configStore.getGlobalLimit(),
    ]);
    const normalCount = sessions.filter((s) => s.role === 'player').length;
    const maxNormal = Math.max(0, limit - 2);
    return sessions.length >= limit || normalCount >= maxNormal;
  }

  async getAllPublicSessions(): Promise<PublicPlayerSession[]> {
    const list = await this.store.listSessions();
    return list.map((s) => this.toPublicSession(s));
  }

  async getAllSessions(): Promise<ActiveSession[]> {
    const list = await this.store.listSessions();
    return list.map((s) => this.fromRecord(s));
  }

  async getSessionByToken(token: string | undefined | null): Promise<ActiveSession | null> {
    if (!token) return null;
    const rec = await this.store.getSessionByTokenHash(hashSessionToken(token), Date.now());
    return rec ? this.fromRecord(rec) : null;
  }

  async getSessionById(sessionId: string): Promise<ActiveSession | null> {
    if (!sessionId) return null;
    const rec = await this.store.getSessionById(sessionId);
    return rec ? this.fromRecord(rec) : null;
  }

  async patchSession(
    sessionId: string,
    patch: Partial<StoredSessionRecord>,
    options?: { requireInstanceId?: string }
  ): Promise<ActiveSession | null> {
    const rec = await this.store.patchSession(sessionId, patch, options);
    return rec ? this.fromRecord(rec) : null;
  }

  async createSession(params: {
    username: string;
    role: UserRole;
    avatarId?: string;
  }): Promise<{ session: ActiveSession; token: string }> {
    const cleanName = params.username.trim();
    if (params.role === 'player') {
      if (cleanName.length < 2 || cleanName.length > 20 || !/^[a-zA-Z0-9_ .-]+$/.test(cleanName)) {
        throw new Error(
          'Username must be 2–20 characters using letters, numbers, spaces, _, ., or -.'
        );
      }
      if (await this.configStore.isPrivilegedUsernameReserved(cleanName)) {
        throw new Error('This username is reserved for platform staff.');
      }
    } else if (cleanName.length < 2 || cleanName.length > 64 || /[\u0000-\u001F\u007F]/.test(cleanName)) {
      throw new Error('Staff username must be 2–64 valid characters.');
    }

    const sessionId = crypto.randomUUID();
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(token);
    const globalLimit = await this.configStore.getGlobalLimit();

    const result = await this.store.acquireSessionSlot({
      sessionId,
      tokenHash,
      username: cleanName,
      role: params.role,
      avatarId:
        params.avatarId ||
        (params.role === 'owner' ? 'crown-gold' : params.role === 'admin' ? 'crown-silver' : 'orb-1'),
      nowMs: Date.now(),
      globalLimit,
    });

    if (!result.ok) {
      throw new Error(result.error);
    }

    // Notify & clean up any replaced or expired sessions across all instances
    for (const old of result.replacedSessions) {
      const reason =
        old.role === params.role && (params.role === 'owner' || params.role === 'admin')
          ? 'Replaced by a new authenticated session.'
          : 'Session expired due to inactivity or disconnection.';
      await this.notifySessionTerminated(old.sessionId, reason);
      await this.runExpiryListeners(this.fromRecord(old));
    }

    await this.broadcastLobbyState();
    return { session: this.fromRecord(result.session), token };
  }

  async attachSocket(
    sessionId: string,
    ws: WebSocket,
    onSessionMessage: (envelope: any) => void,
    providedNonce?: string
  ): Promise<string> {
    const nonce = providedNonce || crypto.randomUUID();
    const prev = this.localSockets.get(sessionId);
    if (prev && prev.ws !== ws && prev.ws.readyState === 1) {
      try {
        prev.ws.close(4001, 'Superseded by newer tab connection');
      } catch {
        // ignore
      }
    }
    this.localSockets.set(sessionId, { ws, nonce, onMessage: onSessionMessage });

    if (!this.sessionUnsubscribers.has(sessionId)) {
      const unsub = await this.store.subscribe(`awais:session:${sessionId}`, (envelope) => {
        this.localSockets.get(sessionId)?.onMessage(envelope);
      });
      this.sessionUnsubscribers.set(sessionId, unsub);
    }

    await this.store.patchSession(sessionId, {
      wsConnected: true,
      disconnectedAt: null,
      lastSeen: Date.now(),
      instanceId: this.instanceId,
    });

    // Notify any older remote tab on another instance to close cleanly
    await this.store.publish(`awais:session:${sessionId}`, {
      type: 'session:supersede',
      payload: {
        instanceId: this.instanceId,
        nonce,
      },
    });

    await this.broadcastLobbyState();
    return nonce;
  }

  async detachSocket(sessionId: string, ws: WebSocket, nonce: string): Promise<void> {
    const cur = this.localSockets.get(sessionId);
    if (!cur || cur.ws !== ws || cur.nonce !== nonce) return;

    this.localSockets.delete(sessionId);
    const unsub = this.sessionUnsubscribers.get(sessionId);
    if (unsub) {
      this.sessionUnsubscribers.delete(sessionId);
      await unsub().catch(() => {});
    }

    await this.store.patchSession(
      sessionId,
      {
        wsConnected: false,
        disconnectedAt: Date.now(),
        instanceId: null,
      },
      { requireInstanceId: this.instanceId }
    );

    await this.broadcastLobbyState();
  }

  getLocalSocket(sessionId: string): { ws: WebSocket; nonce: string } | null {
    return this.localSockets.get(sessionId) || null;
  }

  isActiveLocalSocket(sessionId: string, ws: WebSocket, nonce: string): boolean {
    const cur = this.localSockets.get(sessionId);
    return Boolean(cur && cur.ws === ws && cur.nonce === nonce);
  }

  getAllLocalSockets(): Array<{ sessionId: string; ws: WebSocket; nonce: string }> {
    const list: Array<{ sessionId: string; ws: WebSocket; nonce: string }> = [];
    for (const [sessionId, entry] of this.localSockets.entries()) {
      list.push({ sessionId, ...entry });
    }
    return list;
  }

  sendDirectToLocalSocket(sessionId: string, message: unknown): boolean {
    const entry = this.localSockets.get(sessionId);
    if (!entry || entry.ws.readyState !== 1) return false;
    try {
      entry.ws.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  closeLocalSocket(
    sessionId: string,
    code = 4000,
    reason = 'Session ended',
    expectedNonce?: string
  ): void {
    const entry = this.localSockets.get(sessionId);
    if (!entry) return;
    if (expectedNonce && entry.nonce !== expectedNonce) return;
    this.localSockets.delete(sessionId);
    const unsub = this.sessionUnsubscribers.get(sessionId);
    if (unsub) {
      this.sessionUnsubscribers.delete(sessionId);
      void unsub().catch(() => {});
    }
    try {
      entry.ws.close(code, reason);
    } catch {
      // ignore
    }
  }

  private async notifySessionTerminated(sessionId: string, reason: string): Promise<void> {
    const payload = {
      type: 'session:terminated',
      eventId: crypto.randomUUID(),
      payload: { reason },
    };
    if (this.localSockets.has(sessionId)) {
      this.sendDirectToLocalSocket(sessionId, payload);
      this.closeLocalSocket(sessionId, 4000, reason);
    }
    await this.store.publish(`awais:session:${sessionId}`, payload);
  }

  private async runExpiryListeners(session: ActiveSession): Promise<void> {
    for (const listener of this.expiryListeners) {
      try {
        await listener(session);
      } catch (err) {
        console.error('Session expiry listener error:', err);
      }
    }
  }

  async terminateSession(sessionId: string, reason?: string): Promise<ActiveSession | null> {
    const deleted = await this.store.deleteSession(sessionId);
    if (!deleted) return null;

    const msgReason = reason || 'Your session has ended.';
    await this.notifySessionTerminated(sessionId, msgReason);
    const session = this.fromRecord(deleted);
    await this.runExpiryListeners(session);
    await this.broadcastLobbyState();
    return session;
  }

  async revokeSessionsByRole(role: UserRole, reason: string): Promise<number> {
    const deletedList = await this.store.deleteSessionsByRole(role);
    for (const rec of deletedList) {
      await this.notifySessionTerminated(rec.sessionId, reason);
      await this.runExpiryListeners(this.fromRecord(rec));
    }
    if (deletedList.length > 0) {
      await this.broadcastLobbyState();
    }
    return deletedList.length;
  }

  async sendToSession(sessionId: string, message: unknown): Promise<void> {
    await this.store.publish(`awais:session:${sessionId}`, message);
  }

  async broadcastAll(message: unknown): Promise<void> {
    const seq = await this.store.nextSeq('global');
    const enriched =
      typeof message === 'object' && message !== null
        ? { eventId: crypto.randomUUID(), seq, ...(message as Record<string, any>) }
        : message;
    await this.store.publish('awais:global', enriched);
  }

  async broadcastLobbyState(): Promise<void> {
    const [sessions, limit] = await Promise.all([
      this.store.listSessions(),
      this.configStore.getGlobalLimit(),
    ]);
    const normalCount = sessions.filter((s) => s.role === 'player').length;
    const maxNormal = Math.max(0, limit - 2);
    const seq = await this.store.nextSeq('global');

    await this.store.publish('awais:global', {
      type: 'platform:presence',
      eventId: crypto.randomUUID(),
      seq,
      payload: {
        activeUsers: sessions.length,
        globalLimit: limit,
        isFull: sessions.length >= limit || normalCount >= maxNormal,
        players: sessions.map((s) => this.toPublicSession(s)),
      },
    });
  }

  async cleanupExpiredSessions(): Promise<number> {
    const expired = await this.store.cleanupExpiredSessions(
      Date.now(),
      this.DISCONNECT_GRACE_MS,
      this.IDLE_TIMEOUT_MS
    );
    for (const rec of expired) {
      await this.notifySessionTerminated(
        rec.sessionId,
        'Session expired due to inactivity or disconnection.'
      );
      await this.runExpiryListeners(this.fromRecord(rec));
    }
    if (expired.length > 0) {
      await this.broadcastLobbyState();
    }
    return expired.length;
  }
}
