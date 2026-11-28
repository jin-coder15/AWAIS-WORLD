import crypto from 'node:crypto';
import { GameId, RoomChatMessage, RoomEntryNotice, RoomSummary } from '../src/shared/types';
import { GAME_CATALOG } from '../src/shared/awaisBoardData';
import { ConfigStore } from './configStore';
import { DistributedStore, StoredRoomRecord, StoredSessionRecord } from './redisStore';
import { ActiveSession, SessionManager } from './sessionManager';
import { VictoryService } from './victoryService';
import { SNAKE_TICK_MS, SnakeArenaEngine } from './snakeArenaEngine';
import { AwaisBoardEngine } from './awaisBoardEngine';
import { ChessEngine } from './chessEngine';
import { TicTacToeEngine } from './ticTacToeEngine';

const DEFAULT_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_INVITE_TTL_MS = 10;
const MAX_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class RoomAccessError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export type GameStateSnapshot =
  | { type: 'snake:state'; state: ReturnType<SnakeArenaEngine['getState']> }
  | { type: 'board:state'; state: ReturnType<AwaisBoardEngine['getState']> }
  | { type: 'chess:state'; state: ReturnType<ChessEngine['getState']> }
  | { type: 'ttt:state'; state: ReturnType<TicTacToeEngine['getState']> };

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeTokenEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function generateInviteToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

export function parseJoinTarget(
  rawRoomInput: string,
  explicitInviteToken?: string
): { roomId: string; inviteToken: string | null } {
  const trimmed = rawRoomInput.trim();
  let roomId = trimmed;
  let inviteToken =
    typeof explicitInviteToken === 'string' && explicitInviteToken.trim()
      ? explicitInviteToken.trim()
      : null;

  if (trimmed.includes('://') || trimmed.includes('room=')) {
    try {
      const url = new URL(
        trimmed.startsWith('http') ? trimmed : `https://awais.local/?${trimmed.replace(/^\?/, '')}`
      );
      const r = url.searchParams.get('room');
      const inv = url.searchParams.get('invite');
      if (r) roomId = r.trim();
      if (!inviteToken && inv) inviteToken = inv.trim();
    } catch {
      // fall through
    }
  }

  if (roomId.includes(':')) {
    const [codePart, ...rest] = roomId.split(':');
    roomId = codePart.trim();
    const tokenPart = rest.join(':').trim();
    if (!inviteToken && tokenPart) {
      inviteToken = tokenPart;
    }
  }

  return {
    roomId: roomId.toUpperCase(),
    inviteToken,
  };
}

interface ActiveSnakeRunner {
  roomId: string;
  leaderToken: string;
  engine: SnakeArenaEngine;
  interval: ReturnType<typeof setInterval>;
  ticksSinceSave: number;
  lastLeaseRenewAt: number;
  lastStatus: string;
  stepping: boolean;
}

export class RoomManager {
  private store: DistributedStore;
  private configStore: ConfigStore;
  private sessionManager: SessionManager;
  private victoryService: VictoryService;

  // Local WS-instance caches/watchers (only active when this instance holds pinned sockets)
  private localRoomMembers = new Map<string, Set<string>>();
  private roomChannelUnsubs = new Map<string, () => Promise<void>>();
  private onRoomEnvelope?: (roomId: string, envelope: any) => void;
  private snakeRunners = new Map<string, ActiveSnakeRunner>();
  private watchedBoardDeadlines = new Map<string, number>();
  private boardWatcherTimer: ReturnType<typeof setInterval> | null = null;
  private qstashLastScheduled = new Map<string, number>();

  constructor(params: {
    store: DistributedStore;
    configStore: ConfigStore;
    sessionManager: SessionManager;
    victoryService: VictoryService;
  }) {
    this.store = params.store;
    this.configStore = params.configStore;
    this.sessionManager = params.sessionManager;
    this.victoryService = params.victoryService;

    this.sessionManager.onSessionExpired(async (session) => {
      if (session.currentRoomId) {
        await this.leaveRoom(session);
      }
    });
  }

  setLocalRoomEnvelopeHandler(handler: (roomId: string, envelope: any) => void): void {
    this.onRoomEnvelope = handler;
  }

  async ensureRoomSubscription(roomId: string, sessionId: string, record?: StoredRoomRecord | null): Promise<void> {
    let members = this.localRoomMembers.get(roomId);
    if (!members) {
      members = new Set();
      this.localRoomMembers.set(roomId, members);
    }
    members.add(sessionId);

    if (!this.roomChannelUnsubs.has(roomId)) {
      const unsub = await this.store.subscribe(`awais:room:${roomId}`, (envelope) => {
        if (envelope?.type === 'snake:input') {
          const runner = this.snakeRunners.get(roomId);
          if (runner && envelope.sessionId && envelope.action) {
            try {
              runner.engine.handleAction(
                envelope.sessionId,
                envelope.action,
                envelope.hostSessionId || '',
                envelope.role
              );
            } catch {
              // ignore invalid async steering frame
            }
          }
          return;
        }

        if (envelope?.type === 'snake:state' && envelope.payload) {
          const st = envelope.payload;
          if (st.status === 'countdown' || st.status === 'playing') {
            void this.tryClaimSnakeLeader(roomId);
          } else {
            void this.stopSnakeRunner(roomId);
          }
        }

        if (envelope?.type === 'board:state' && envelope.payload) {
          if (envelope.payload.status === 'playing' && typeof envelope.payload.turnDeadlineAt === 'number') {
            this.watchedBoardDeadlines.set(roomId, envelope.payload.turnDeadlineAt);
            this.ensureBoardDeadlineWatcher();
          } else {
            this.watchedBoardDeadlines.delete(roomId);
          }
        }

        this.onRoomEnvelope?.(roomId, envelope);
      });
      this.roomChannelUnsubs.set(roomId, unsub);
    }

    const rec = record || (await this.store.getRoomRecord(roomId));
    if (rec) {
      if (rec.gameId === 'snake-arena' && (rec.status === 'in_progress' || this.isSnakeActiveFromSnap(rec))) {
        void this.tryClaimSnakeLeader(roomId);
      }
      if (rec.gameId === 'awais-world' && rec.engineSnapshot) {
        try {
          const snap = JSON.parse(rec.engineSnapshot);
          if (snap.status === 'playing' && typeof snap.turnDeadlineAt === 'number') {
            this.watchedBoardDeadlines.set(roomId, snap.turnDeadlineAt);
            this.ensureBoardDeadlineWatcher();
          }
        } catch {
          // ignore
        }
      }
    }
  }

  async releaseRoomMember(roomId: string, sessionId: string): Promise<void> {
    const members = this.localRoomMembers.get(roomId);
    if (!members) return;
    members.delete(sessionId);
    if (members.size === 0) {
      this.localRoomMembers.delete(roomId);
      this.watchedBoardDeadlines.delete(roomId);
      const unsub = this.roomChannelUnsubs.get(roomId);
      if (unsub) {
        this.roomChannelUnsubs.delete(roomId);
        await unsub().catch(() => {});
      }
      await this.stopSnakeRunner(roomId);
    }
    if (this.watchedBoardDeadlines.size === 0 && this.boardWatcherTimer) {
      clearInterval(this.boardWatcherTimer);
      this.boardWatcherTimer = null;
    }
  }

  getLocalMembersInRoom(roomId: string): Set<string> {
    return this.localRoomMembers.get(roomId) || new Set();
  }

  shutdownWatchers(): void {
    for (const runner of this.snakeRunners.values()) {
      clearInterval(runner.interval);
    }
    this.snakeRunners.clear();
    if (this.boardWatcherTimer) {
      clearInterval(this.boardWatcherTimer);
      this.boardWatcherTimer = null;
    }
    this.watchedBoardDeadlines.clear();
  }

  private isSnakeActiveFromSnap(rec: StoredRoomRecord): boolean {
    if (!rec.engineSnapshot) return false;
    try {
      const s = JSON.parse(rec.engineSnapshot);
      return s.status === 'countdown' || s.status === 'playing';
    } catch {
      return false;
    }
  }

  private ensureBoardDeadlineWatcher(): void {
    if (this.boardWatcherTimer) return;
    this.boardWatcherTimer = setInterval(() => {
      const now = Date.now();
      for (const [roomId, deadline] of Array.from(this.watchedBoardDeadlines.entries())) {
        if (now >= deadline) {
          this.watchedBoardDeadlines.delete(roomId);
          void this.evaluateRoomDeadlines(roomId).catch(() => {});
        }
      }
      if (this.watchedBoardDeadlines.size === 0 && this.boardWatcherTimer) {
        clearInterval(this.boardWatcherTimer);
        this.boardWatcherTimer = null;
      }
    }, 1000);
  }

  private async scheduleQStashTickIfConfigured(roomId: string, deadlineAt: number | null): Promise<void> {
    const qstashToken = process.env.QSTASH_TOKEN?.trim();
    const appUrl = process.env.APP_URL?.trim()?.replace(/\/+$/, '');
    if (!qstashToken || !appUrl || !deadlineAt) return;
    const prev = this.qstashLastScheduled.get(roomId);
    if (prev && Math.abs(prev - deadlineAt) < 2000) return;
    this.qstashLastScheduled.set(roomId, deadlineAt);

    const delaySec = Math.max(1, Math.ceil((deadlineAt - Date.now()) / 1000) + 1);
    const qstashBase = (process.env.QSTASH_URL?.trim() || 'https://qstash.upstash.io').replace(/\/+$/, '');
    const targetUrl = `${appUrl}/api/jobs/tick`;

    void fetch(`${qstashBase}/v2/publish/${targetUrl}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${qstashToken}`,
        'Content-Type': 'application/json',
        'Upstash-Delay': `${delaySec}s`,
      },
      body: JSON.stringify({ roomId, deadlineAt }),
    }).catch(() => {});
  }

  private async tryClaimSnakeLeader(roomId: string): Promise<void> {
    if (this.snakeRunners.has(roomId)) return;
    const members = this.localRoomMembers.get(roomId);
    if (!members || members.size === 0) return;

    const leaderToken = `${this.sessionManager.instanceId}:${crypto.randomUUID()}`;
    const lockKey = `snake:leader:${roomId}`;
    const claimed = await this.store.acquireLock(lockKey, leaderToken, 2500);
    if (!claimed) return;

    try {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec || rec.gameId !== 'snake-arena' || !rec.engineSnapshot) {
        await this.store.releaseLock(lockKey, leaderToken);
        return;
      }

      let latestState: any = null;
      const engine = SnakeArenaEngine.fromSnapshot(
        rec.engineSnapshot,
        (st) => {
          latestState = st;
        },
        (vp) => this.victoryService.announceVictory(vp)
      );

      if (engine.getStatus() !== 'countdown' && engine.getStatus() !== 'playing') {
        await this.store.releaseLock(lockKey, leaderToken);
        return;
      }

      const runner: ActiveSnakeRunner = {
        roomId,
        leaderToken,
        engine,
        ticksSinceSave: 0,
        lastLeaseRenewAt: Date.now(),
        lastStatus: engine.getStatus(),
        stepping: false,
        interval: setInterval(() => {
          void this.stepSnakeRunner(runner);
        }, SNAKE_TICK_MS),
      };
      this.snakeRunners.set(roomId, runner);

      // Keep callback publishing over shared Pub/Sub cleanly
      engine['onStateUpdate'] = (st: any) => {
        latestState = st;
      };
      void latestState;
    } catch {
      await this.store.releaseLock(lockKey, leaderToken).catch(() => {});
    }
  }

  private async stepSnakeRunner(runner: ActiveSnakeRunner): Promise<void> {
    if (runner.stepping) return;
    runner.stepping = true;
    try {
      const members = this.localRoomMembers.get(runner.roomId);
      if (!members || members.size === 0) {
        await this.stopSnakeRunner(runner.roomId);
        return;
      }

      const now = Date.now();
      if (now - runner.lastLeaseRenewAt >= 1000) {
        const renewed = await this.store.renewLock(`snake:leader:${runner.roomId}`, runner.leaderToken, 2500);
        if (!renewed) {
          await this.stopSnakeRunner(runner.roomId, true);
          return;
        }
        runner.lastLeaseRenewAt = now;
      }

      const changed = runner.engine.stepTick(now);
      const st = runner.engine.getState();
      const statusChanged = st.status !== runner.lastStatus;
      runner.lastStatus = st.status;

      if (changed || statusChanged) {
        const seq = await this.store.nextSeq(`room:${runner.roomId}`);
        await this.store.publish(`awais:room:${runner.roomId}`, {
          type: 'snake:state',
          eventId: crypto.randomUUID(),
          seq,
          payload: st,
        });
      }

      runner.ticksSinceSave += 1;
      if (statusChanged || st.status === 'finished' || runner.ticksSinceSave >= 5) {
        runner.ticksSinceSave = 0;
        const rec = await this.store.getRoomRecord(runner.roomId);
        if (!rec) {
          await this.stopSnakeRunner(runner.roomId);
          return;
        }
        rec.engineSnapshot = runner.engine.exportSnapshot();
        rec.status =
          st.status === 'playing' || st.status === 'countdown'
            ? 'in_progress'
            : st.status === 'finished'
            ? 'finished'
            : 'waiting';
        rec.updatedAt = now;
        await this.store.saveRoomRecord(rec);

        if (statusChanged) {
          await this.publishRoomSummarySync(rec);
          await this.broadcastRoomsUpdate();
        }
      }

      if (st.status !== 'countdown' && st.status !== 'playing') {
        await this.stopSnakeRunner(runner.roomId);
      }
    } catch (err) {
      console.error(`[SnakeRunner ${runner.roomId} error]`, err);
    } finally {
      runner.stepping = false;
    }
  }

  private async stopSnakeRunner(roomId: string, skipUnlock = false): Promise<void> {
    const runner = this.snakeRunners.get(roomId);
    if (!runner) return;
    this.snakeRunners.delete(roomId);
    clearInterval(runner.interval);
    if (!skipUnlock) {
      await this.store.releaseLock(`snake:leader:${roomId}`, runner.leaderToken).catch(() => {});
    }
  }

  private async generateRoomCode(): Promise<string> {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const existingIds = new Set(await this.store.listRoomIds());
    let code = '';
    do {
      code = 'AW';
      for (let i = 0; i < 4; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
    } while (existingIds.has(code) || (await this.store.isRoomTerminated(code)));
    return code;
  }

  private async buildSessionsMap(): Promise<Map<string, StoredSessionRecord>> {
    const all = await this.store.listSessions();
    return new Map(all.map((s) => [s.sessionId, s]));
  }

  // Authoritative Dynamic Host Priority: Owner > Admin > Eligible Normal Player
  private recomputeRoomHost(rec: StoredRoomRecord, sessionsMap: Map<string, StoredSessionRecord>): void {
    const presentIds = Array.from(new Set([...rec.participantIds, ...rec.observerIds]));
    const presentSessions = presentIds
      .map((sid) => sessionsMap.get(sid))
      .filter((s): s is StoredSessionRecord => Boolean(s));

    if (presentSessions.length === 0) {
      rec.hostSessionId = '';
      return;
    }

    const owner = presentSessions.find((s) => s.role === 'owner');
    if (owner) {
      rec.hostSessionId = owner.sessionId;
      return;
    }

    const admin = presentSessions.find((s) => s.role === 'admin');
    if (admin) {
      rec.hostSessionId = admin.sessionId;
      return;
    }

    if (rec.hostSessionId && rec.participantIds.includes(rec.hostSessionId)) {
      return;
    }

    rec.hostSessionId = rec.participantIds[0] || presentSessions[0].sessionId;
  }

  private hydrateEngineFromRecord(rec: StoredRoomRecord): {
    snakeEngine?: SnakeArenaEngine;
    boardEngine?: AwaisBoardEngine;
    chessEngine?: ChessEngine;
    ticTacToeEngine?: TicTacToeEngine;
  } {
    const noop = () => {};
    if (rec.gameId === 'snake-arena') {
      const snakeEngine = rec.engineSnapshot
        ? SnakeArenaEngine.fromSnapshot(rec.engineSnapshot, noop, (vp) =>
            this.victoryService.announceVictory(vp)
          )
        : new SnakeArenaEngine(rec.roomId, noop, (vp) => this.victoryService.announceVictory(vp));
      return { snakeEngine };
    }
    if (rec.gameId === 'awais-world') {
      const boardEngine = rec.engineSnapshot
        ? AwaisBoardEngine.fromSnapshot(rec.engineSnapshot, noop, (vp) =>
            this.victoryService.announceVictory(vp)
          )
        : new AwaisBoardEngine(rec.roomId, noop, (vp) => this.victoryService.announceVictory(vp));
      return { boardEngine };
    }
    if (rec.gameId === 'chess') {
      const chessEngine = rec.engineSnapshot
        ? ChessEngine.fromSnapshot(rec.engineSnapshot, noop, (vp) =>
            this.victoryService.announceVictory(vp)
          )
        : new ChessEngine(rec.roomId, noop, (vp) => this.victoryService.announceVictory(vp));
      return { chessEngine };
    }
    const ticTacToeEngine = rec.engineSnapshot
      ? TicTacToeEngine.fromSnapshot(rec.engineSnapshot, noop, (vp) =>
          this.victoryService.announceVictory(vp)
        )
      : new TicTacToeEngine(rec.roomId, noop, (vp) => this.victoryService.announceVictory(vp));
    return { ticTacToeEngine };
  }

  private exportEngineToRecord(
    rec: StoredRoomRecord,
    engines: ReturnType<RoomManager['hydrateEngineFromRecord']>
  ): void {
    if (engines.snakeEngine) {
      rec.engineSnapshot = engines.snakeEngine.exportSnapshot();
      const st = engines.snakeEngine.getState().status;
      rec.status = st === 'playing' || st === 'countdown' ? 'in_progress' : st === 'finished' ? 'finished' : 'waiting';
    } else if (engines.boardEngine) {
      rec.engineSnapshot = engines.boardEngine.exportSnapshot();
      const st = engines.boardEngine.getState().status;
      rec.status = st === 'playing' ? 'in_progress' : st === 'finished' ? 'finished' : 'waiting';
    } else if (engines.chessEngine) {
      rec.engineSnapshot = engines.chessEngine.exportSnapshot();
      const st = engines.chessEngine.getState().status;
      rec.status = st === 'playing' ? 'in_progress' : st === 'finished' ? 'finished' : 'waiting';
    } else if (engines.ticTacToeEngine) {
      rec.engineSnapshot = engines.ticTacToeEngine.exportSnapshot();
      const st = engines.ticTacToeEngine.getState().status;
      rec.status = st === 'playing' ? 'in_progress' : st === 'finished' ? 'finished' : 'waiting';
    }
    rec.updatedAt = Date.now();
  }

  getSnapshotFromEngines(engines: ReturnType<RoomManager['hydrateEngineFromRecord']>): GameStateSnapshot | null {
    if (engines.snakeEngine) {
      return { type: 'snake:state', state: engines.snakeEngine.getState() };
    }
    if (engines.boardEngine) {
      return { type: 'board:state', state: engines.boardEngine.getState() };
    }
    if (engines.chessEngine) {
      return { type: 'chess:state', state: engines.chessEngine.getState() };
    }
    if (engines.ticTacToeEngine) {
      return { type: 'ttt:state', state: engines.ticTacToeEngine.getState() };
    }
    return null;
  }

  getRoomStateSnapshot(rec: StoredRoomRecord): GameStateSnapshot | null {
    const engines = this.hydrateEngineFromRecord(rec);
    return this.getSnapshotFromEngines(engines);
  }

  toSummary(
    rec: StoredRoomRecord,
    sessionsMap: Map<string, StoredSessionRecord>,
    viewerSession?: ActiveSession | StoredSessionRecord | null
  ): RoomSummary {
    const players = rec.participantIds
      .map((sid) => sessionsMap.get(sid))
      .filter((s): s is StoredSessionRecord => Boolean(s))
      .map((s) => ({
        sessionId: s.sessionId,
        username: s.username,
        role: s.role,
        avatarId: s.avatarId,
      }));

    const observers = rec.observerIds
      .map((sid) => sessionsMap.get(sid))
      .filter((s): s is StoredSessionRecord => Boolean(s))
      .map((s) => ({
        sessionId: s.sessionId,
        username: s.username,
        role: s.role,
      }));

    const host = sessionsMap.get(rec.hostSessionId);

    const summary: RoomSummary = {
      roomId: rec.roomId,
      gameId: rec.gameId,
      hostSessionId: rec.hostSessionId,
      hostUsername: host?.username || 'Host',
      isPrivate: rec.isPrivate,
      maxPlayers: rec.maxPlayers,
      playerCount: players.length,
      status: rec.status,
      players,
      observers,
      chatMessages: rec.chatMessages.slice(-80),
      createdAt: rec.createdAt,
    };

    if (
      rec.isPrivate &&
      rec.inviteToken &&
      rec.inviteExpiresAt &&
      viewerSession &&
      (viewerSession.sessionId === rec.hostSessionId ||
        viewerSession.role === 'owner' ||
        viewerSession.role === 'admin')
    ) {
      summary.privateInvite = {
        token: rec.inviteToken,
        expiresAt: rec.inviteExpiresAt,
        revoked: rec.inviteRevoked,
      };
    }

    return summary;
  }

  async getRoomById(roomId: string): Promise<StoredRoomRecord | null> {
    if (!roomId) return null;
    const cleanId = roomId.trim().toUpperCase();
    const rec = await this.store.getRoomRecord(cleanId);
    if (!rec) return null;
    if (rec.gameId === 'awais-world' || rec.gameId === 'snake-arena') {
      const updated = await this.evaluateRoomDeadlines(cleanId);
      if (updated) return updated;
    }
    return rec;
  }

  async getRoomSummaries(): Promise<RoomSummary[]> {
    const [records, sessionsMap] = await Promise.all([
      this.store.listRoomRecords(),
      this.buildSessionsMap(),
    ]);
    return records.map((r) => this.toSummary(r, sessionsMap));
  }

  async getVisibleRoomsForSession(session: ActiveSession): Promise<RoomSummary[]> {
    const all = await this.getRoomSummaries();
    if (session.role === 'owner' || session.role === 'admin') {
      return all;
    }
    return all.filter((r) => !r.isPrivate);
  }

  async getRoomViewForSession(
    rec: StoredRoomRecord,
    viewerSession: ActiveSession
  ): Promise<{ room: RoomSummary; gameState: GameStateSnapshot | null }> {
    const sessionsMap = await this.buildSessionsMap();
    return {
      room: this.toSummary(rec, sessionsMap, viewerSession),
      gameState: this.getRoomStateSnapshot(rec),
    };
  }

  async createRoom(
    host: ActiveSession,
    params: { gameId: GameId; isPrivate?: boolean; maxPlayers?: number; inviteTtlMs?: number }
  ): Promise<StoredRoomRecord> {
    const game = GAME_CATALOG.find((g) => g.id === params.gameId);
    if (!game) throw new RoomAccessError(400, 'Invalid game selection.');
    if (!(await this.configStore.isGameEnabled(game.id))) {
      throw new RoomAccessError(403, `${game.title} is currently disabled by the Owner.`);
    }
    if (game.status !== 'playable') {
      throw new RoomAccessError(
        400,
        `${game.title} is Coming Soon and its multiplayer engine is not connected yet.`
      );
    }
    const pubSettings = await this.configStore.getPublicSettings();
    if (params.isPrivate && !pubSettings.allowPrivateRooms) {
      throw new RoomAccessError(403, 'Private rooms are currently disabled by platform settings.');
    }

    if (host.currentRoomId) {
      await this.leaveRoom(host);
    }

    const requestedMax = Math.floor(Number(params.maxPlayers || game.maxPlayers));
    const maxPlayers = Math.max(
      game.minPlayers,
      Math.min(game.maxPlayers, Math.min(pubSettings.globalPlayerLimit, requestedMax))
    );

    const isPrivate = Boolean(params.isPrivate);
    const ttlMs =
      typeof params.inviteTtlMs === 'number' && Number.isFinite(params.inviteTtlMs)
        ? Math.max(MIN_INVITE_TTL_MS, Math.min(MAX_INVITE_TTL_MS, Math.floor(params.inviteTtlMs)))
        : DEFAULT_INVITE_TTL_MS;

    const roomId = await this.generateRoomCode();
    const rec: StoredRoomRecord = {
      roomId,
      gameId: game.id,
      hostSessionId: host.sessionId,
      isPrivate,
      inviteToken: isPrivate ? generateInviteToken() : null,
      inviteExpiresAt: isPrivate ? Date.now() + ttlMs : null,
      inviteRevoked: false,
      maxPlayers,
      status: 'waiting',
      participantIds: [host.sessionId],
      observerIds: [],
      bannedSessionIds: [],
      chatMessages: [],
      createdAt: Date.now(),
      engineSnapshot: null,
      updatedAt: Date.now(),
    };

    const sessionsMap = await this.buildSessionsMap();
    const engines = this.hydrateEngineFromRecord(rec);
    this.recomputeRoomHost(rec, sessionsMap);

    const participants = rec.participantIds
      .map((sid) => sessionsMap.get(sid))
      .filter((s): s is StoredSessionRecord => Boolean(s))
      .map((s) => ({ sessionId: s.sessionId, username: s.username, role: s.role }));

    engines.snakeEngine?.syncPlayers(participants);
    engines.boardEngine?.syncPlayers(participants);
    engines.chessEngine?.syncPlayers(participants);
    engines.ticTacToeEngine?.syncPlayers(participants);

    this.exportEngineToRecord(rec, engines);
    await this.store.saveRoomRecord(rec);

    host.currentRoomId = roomId;
    host.currentGameId = game.id;
    await this.sessionManager.patchSession(host.sessionId, {
      currentRoomId: roomId,
      currentGameId: game.id,
    });

    await this.sendRoomSnapshotToSession(rec, host.sessionId);
    await this.broadcastRoomsUpdate();
    await this.sessionManager.broadcastLobbyState();
    return rec;
  }

  async joinRoom(
    session: ActiveSession,
    rawRoomInput: string,
    rawInviteToken?: string,
    options?: { observe?: boolean }
  ): Promise<StoredRoomRecord> {
    const parsed = parseJoinTarget(rawRoomInput, rawInviteToken);
    const roomId = parsed.roomId;

    if (await this.store.isRoomTerminated(roomId)) {
      throw new RoomAccessError(
        410,
        'This room was terminated by the Owner or Admin and can no longer be reopened.'
      );
    }

    if (session.currentRoomId && session.currentRoomId !== roomId) {
      await this.leaveRoom(session);
    }

    return this.store.withLock(`room:${roomId}`, 5000, async () => {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec) throw new RoomAccessError(404, 'Room not found or already closed.');

      const sessionsMap = await this.buildSessionsMap();

      if (rec.participantIds.includes(session.sessionId) || rec.observerIds.includes(session.sessionId)) {
        this.recomputeRoomHost(rec, sessionsMap);
        await this.store.saveRoomRecord(rec);
        await this.sendRoomSnapshotToSession(rec, session.sessionId);
        return rec;
      }

      const isStaff = session.role === 'owner' || session.role === 'admin';
      if (!isStaff && rec.bannedSessionIds.includes(session.sessionId)) {
        throw new RoomAccessError(403, 'You were removed from this room and cannot rejoin.');
      }

      if (rec.isPrivate && !isStaff) {
        if (rec.inviteRevoked) {
          throw new RoomAccessError(403, 'This private room invitation has been revoked by the host.');
        }
        if (!rec.inviteToken || !rec.inviteExpiresAt || Date.now() > rec.inviteExpiresAt) {
          throw new RoomAccessError(403, 'This private room invitation has expired.');
        }
        if (!parsed.inviteToken || !timingSafeTokenEqual(parsed.inviteToken, rec.inviteToken)) {
          throw new RoomAccessError(
            403,
            'A valid invitation token or link is required to join this private room.'
          );
        }
      }

      const engines = this.hydrateEngineFromRecord(rec);
      engines.boardEngine?.evaluateDeadlines();
      engines.snakeEngine?.advanceCountdown();
      this.exportEngineToRecord(rec, engines);

      if (!isStaff && rec.status === 'finished') {
        throw new RoomAccessError(400, 'This room has ended and is no longer accepting players.');
      }

      const roomAtCapacity = rec.participantIds.length >= rec.maxPlayers;
      const matchInProgress = rec.status === 'in_progress';

      if (!isStaff) {
        if (roomAtCapacity) {
          throw new RoomAccessError(400, 'This room is already full.');
        }
        if (rec.gameId === 'awais-world' && engines.boardEngine?.getState().status === 'playing') {
          throw new RoomAccessError(400, 'This AWAIS WORLD match has already started.');
        }
      }

      const joinAsObserver = isStaff && (Boolean(options?.observe) || roomAtCapacity || matchInProgress);
      if (joinAsObserver) {
        rec.observerIds.push(session.sessionId);
      } else {
        rec.participantIds.push(session.sessionId);
      }

      session.currentRoomId = roomId;
      session.currentGameId = rec.gameId;
      await this.sessionManager.patchSession(session.sessionId, {
        currentRoomId: roomId,
        currentGameId: rec.gameId,
      });

      const refreshedMap = await this.buildSessionsMap();
      this.recomputeRoomHost(rec, refreshedMap);

      if (!joinAsObserver) {
        const participants = rec.participantIds
          .map((sid) => refreshedMap.get(sid))
          .filter((s): s is StoredSessionRecord => Boolean(s))
          .map((s) => ({ sessionId: s.sessionId, username: s.username, role: s.role }));

        engines.snakeEngine?.syncPlayers(participants);
        engines.boardEngine?.syncPlayers(participants);
        engines.chessEngine?.syncPlayers(participants);
        engines.ticTacToeEngine?.syncPlayers(participants);
        this.exportEngineToRecord(rec, engines);

        if (engines.snakeEngine && this.snakeRunners.has(roomId)) {
          this.snakeRunners.get(roomId)!.engine.syncPlayers(participants);
        }
      }

      await this.store.saveRoomRecord(rec);
      await this.publishRoomSummarySync(rec);

      const snapshot = this.getSnapshotFromEngines(engines);
      if (snapshot) {
        await this.publishToRoom(rec.roomId, {
          type: snapshot.type,
          payload: snapshot.state,
        });
      }

      await this.sendRoomSnapshotToSession(rec, session.sessionId);

      if (session.role === 'owner' || session.role === 'admin') {
        const notice: RoomEntryNotice = {
          eventId: crypto.randomUUID(),
          roomId: rec.roomId,
          gameId: rec.gameId,
          role: session.role,
          username: session.username,
          headline:
            session.role === 'owner'
              ? 'OWNER HAS ENTERED YOUR GAME'
              : 'ADMIN HAS ENTERED YOUR ROOM',
          subline: session.role === 'admin' ? `Admin: ${session.username}` : undefined,
          timestamp: Date.now(),
        };
        await this.publishToRoom(rec.roomId, {
          type: 'room:staff_entry',
          eventId: notice.eventId,
          payload: notice,
        });
      }

      await this.broadcastRoomsUpdate();
      await this.sessionManager.broadcastLobbyState();
      return rec;
    });
  }

  async leaveRoom(session: ActiveSession): Promise<void> {
    const freshSession = (await this.sessionManager.getSessionById(session.sessionId)) || session;
    const roomId = freshSession.currentRoomId || session.currentRoomId;
    if (!roomId) return;

    session.currentRoomId = null;
    session.currentGameId = null;
    await this.sessionManager.patchSession(session.sessionId, {
      currentRoomId: null,
      currentGameId: null,
    });

    await this.sessionManager.sendToSession(session.sessionId, {
      type: 'room:left_sync',
      payload: { roomId },
    });

    await this.store.withLock(`room:${roomId}`, 5000, async () => {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec) return;

      const wasParticipant = rec.participantIds.includes(session.sessionId);
      const wasObserver = rec.observerIds.includes(session.sessionId);

      rec.participantIds = rec.participantIds.filter((id) => id !== session.sessionId);
      rec.observerIds = rec.observerIds.filter((id) => id !== session.sessionId);

      if (rec.participantIds.length === 0 && rec.observerIds.length === 0) {
        await this.stopSnakeRunner(rec.roomId);
        await this.store.deleteRoomRecord(rec.roomId);
      } else {
        const sessionsMap = await this.buildSessionsMap();
        this.recomputeRoomHost(rec, sessionsMap);

        if (wasParticipant) {
          const engines = this.hydrateEngineFromRecord(rec);
          const participants = rec.participantIds
            .map((sid) => sessionsMap.get(sid))
            .filter((s): s is StoredSessionRecord => Boolean(s))
            .map((s) => ({ sessionId: s.sessionId, username: s.username, role: s.role }));

          engines.snakeEngine?.syncPlayers(participants);
          engines.boardEngine?.syncPlayers(participants);
          engines.chessEngine?.syncPlayers(participants);
          engines.ticTacToeEngine?.syncPlayers(participants);
          this.exportEngineToRecord(rec, engines);

          if (engines.snakeEngine && this.snakeRunners.has(rec.roomId)) {
            this.snakeRunners.get(rec.roomId)!.engine.syncPlayers(participants);
          }

          await this.store.saveRoomRecord(rec);
          const snap = this.getSnapshotFromEngines(engines);
          if (snap) {
            await this.publishToRoom(rec.roomId, {
              type: snap.type,
              payload: snap.state,
            });
          }
        } else {
          await this.store.saveRoomRecord(rec);
        }

        if (wasParticipant || wasObserver) {
          await this.publishRoomSummarySync(rec);
        }
      }
    });

    await this.broadcastRoomsUpdate();
    await this.sessionManager.broadcastLobbyState();
  }

  async revokeInvite(actor: ActiveSession, rawRoomId: string): Promise<StoredRoomRecord> {
    const roomId = rawRoomId.trim().toUpperCase();
    return this.store.withLock(`room:${roomId}`, 5000, async () => {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec) throw new RoomAccessError(404, 'Room not found.');
      if (!rec.isPrivate) throw new RoomAccessError(400, 'Only private rooms have invitation links.');
      const canManage =
        actor.sessionId === rec.hostSessionId || actor.role === 'owner' || actor.role === 'admin';
      if (!canManage) {
        throw new RoomAccessError(403, 'Only the room host or staff can revoke invitation links.');
      }
      rec.inviteRevoked = true;
      rec.updatedAt = Date.now();
      await this.store.saveRoomRecord(rec);
      await this.publishRoomSummarySync(rec);
      return rec;
    });
  }

  async regenerateInvite(
    actor: ActiveSession,
    rawRoomId: string,
    ttlMs?: number
  ): Promise<StoredRoomRecord> {
    const roomId = rawRoomId.trim().toUpperCase();
    return this.store.withLock(`room:${roomId}`, 5000, async () => {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec) throw new RoomAccessError(404, 'Room not found.');
      if (!rec.isPrivate) throw new RoomAccessError(400, 'Only private rooms have invitation links.');
      const canManage =
        actor.sessionId === rec.hostSessionId || actor.role === 'owner' || actor.role === 'admin';
      if (!canManage) {
        throw new RoomAccessError(403, 'Only the room host or staff can regenerate invitation links.');
      }
      const effectiveTtl =
        typeof ttlMs === 'number' && Number.isFinite(ttlMs)
          ? Math.max(MIN_INVITE_TTL_MS, Math.min(MAX_INVITE_TTL_MS, Math.floor(ttlMs)))
          : DEFAULT_INVITE_TTL_MS;

      rec.inviteToken = generateInviteToken();
      rec.inviteExpiresAt = Date.now() + effectiveTtl;
      rec.inviteRevoked = false;
      rec.updatedAt = Date.now();
      await this.store.saveRoomRecord(rec);
      await this.publishRoomSummarySync(rec);
      return rec;
    });
  }

  async kickFromRoom(actor: ActiveSession, targetSessionId: string, rawRoomId: string): Promise<void> {
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new RoomAccessError(403, 'Unauthorized: Staff permissions required.');
    }
    const roomId = rawRoomId.trim().toUpperCase();
    const target = await this.sessionManager.getSessionById(targetSessionId);
    if (!target) throw new RoomAccessError(404, 'Target player session not found.');
    if (target.role === 'owner') {
      throw new RoomAccessError(403, 'Cannot kick the Owner.');
    }
    if (actor.role === 'admin' && target.role === 'admin') {
      throw new RoomAccessError(403, 'Admin cannot kick another Admin.');
    }
    if (target.currentRoomId !== roomId) {
      throw new RoomAccessError(400, 'Target player is not in that room.');
    }

    if (target.role === 'player') {
      await this.store.withLock(`room:${roomId}`, 5000, async () => {
        const rec = await this.store.getRoomRecord(roomId);
        if (rec && !rec.bannedSessionIds.includes(target.sessionId)) {
          rec.bannedSessionIds.push(target.sessionId);
          await this.store.saveRoomRecord(rec);
        }
      });
    }

    await this.leaveRoom(target);
    await this.sessionManager.sendToSession(target.sessionId, {
      type: 'room:kicked',
      eventId: crypto.randomUUID(),
      payload: {
        roomId,
        byRole: actor.role,
        reason: `You were removed from room ${roomId} by ${actor.role === 'owner' ? 'the Owner' : 'an Admin'}.`,
      },
    });
  }

  async kickFromPlatform(actor: ActiveSession, targetSessionId: string): Promise<void> {
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new RoomAccessError(403, 'Unauthorized: Staff permissions required.');
    }
    const target = await this.sessionManager.getSessionById(targetSessionId);
    if (!target) throw new RoomAccessError(404, 'Target player session not found.');
    if (target.role === 'owner') {
      throw new RoomAccessError(403, 'Cannot kick the Owner.');
    }
    if (actor.role === 'admin' && target.role !== 'player') {
      throw new RoomAccessError(403, 'Admin can only kick normal players.');
    }

    if (target.currentRoomId) {
      await this.leaveRoom(target);
    }
    await this.sessionManager.terminateSession(
      target.sessionId,
      `You were kicked from AWAIS WORLD by ${actor.role === 'owner' ? 'the Owner' : 'an Admin'}.`
    );
  }

  async terminateRoom(actor: ActiveSession, rawRoomId: string): Promise<void> {
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new RoomAccessError(
        403,
        'Unauthorized: Only the Owner or an Admin can terminate a room.'
      );
    }
    const roomId = rawRoomId.trim().toUpperCase();

    const occupantIds = await this.store.withLock(`room:${roomId}`, 5000, async () => {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec) {
        throw new RoomAccessError(404, 'Room not found or already closed.');
      }
      const occupants = Array.from(new Set([...rec.participantIds, ...rec.observerIds]));
      await this.stopSnakeRunner(roomId);
      await this.store.deleteRoomRecord(roomId);
      await this.store.markRoomTerminated(roomId, 30 * 24 * 60 * 60);
      return occupants;
    });

    const reason = `Room ${roomId} was terminated by ${actor.role === 'owner' ? 'the Owner' : 'an Admin'}.`;
    const now = Date.now();
    for (const sid of occupantIds) {
      await this.sessionManager.patchSession(sid, {
        currentRoomId: null,
        currentGameId: null,
      });
      await this.sessionManager.sendToSession(sid, {
        type: 'room:terminated',
        eventId: crypto.randomUUID(),
        payload: {
          roomId,
          byRole: actor.role,
          byUsername: actor.username,
          reason,
          timestamp: now,
        },
      });
    }

    await this.broadcastRoomsUpdate();
    await this.sessionManager.broadcastLobbyState();
  }

  async handleRoomChat(session: ActiveSession, rawText: string): Promise<void> {
    const freshSession = (await this.sessionManager.getSessionById(session.sessionId)) || session;
    const roomId = freshSession.currentRoomId;
    if (!roomId) {
      throw new Error('You must be inside a game room to send chat messages.');
    }
    const clean = String(rawText || '').trim().replace(/\s+/g, ' ').slice(0, 300);
    if (!clean) {
      throw new Error('Message cannot be empty.');
    }

    const msg: RoomChatMessage = {
      id: crypto.randomUUID(),
      roomId,
      sessionId: freshSession.sessionId,
      username: freshSession.username,
      role: freshSession.role,
      text: clean,
      timestamp: Date.now(),
    };

    await this.store.withLock(`room:${roomId}`, 5000, async () => {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec) throw new Error('Room no longer exists.');
      const inRoom =
        rec.participantIds.includes(freshSession.sessionId) ||
        rec.observerIds.includes(freshSession.sessionId);
      if (!inRoom) {
        throw new Error('You are not a member of this room.');
      }
      rec.chatMessages.push(msg);
      if (rec.chatMessages.length > 80) {
        rec.chatMessages.shift();
      }
      rec.updatedAt = Date.now();
      await this.store.saveRoomRecord(rec);
    });

    await this.publishToRoom(roomId, {
      type: 'room:chat',
      eventId: msg.id,
      payload: msg,
    });
  }

  async handleGameAction(session: ActiveSession, payload: any): Promise<void> {
    const freshSession = (await this.sessionManager.getSessionById(session.sessionId)) || session;
    const roomId = freshSession.currentRoomId;
    if (!roomId) {
      throw new Error('You are not currently inside a game room.');
    }

    const actionType = String(payload?.type || '');

    // Fast-path high-frequency Snake IO steering/boost inputs when match is playing
    if (
      freshSession.currentGameId === 'snake-arena' &&
      (actionType === 'steer_angle' || actionType === 'steer' || actionType === 'boost')
    ) {
      const localRunner = this.snakeRunners.get(roomId);
      if (localRunner) {
        localRunner.engine.handleAction(
          freshSession.sessionId,
          payload,
          '',
          freshSession.role
        );
        return;
      }
      // Forward input to remote Snake leader instance via room Pub/Sub
      await this.store.publish(`awais:room:${roomId}`, {
        type: 'snake:input',
        sessionId: freshSession.sessionId,
        action: payload,
        role: freshSession.role,
      });
      return;
    }

    await this.store.withLock(`room:${roomId}`, 5000, async () => {
      const rec = await this.store.getRoomRecord(roomId);
      if (!rec) throw new Error('Room no longer exists.');

      const isParticipant = rec.participantIds.includes(freshSession.sessionId);
      const isHostOrStaff =
        freshSession.sessionId === rec.hostSessionId ||
        freshSession.role === 'owner' ||
        freshSession.role === 'admin';
      const isHostLifecycleAction =
        isHostOrStaff &&
        ((rec.gameId === 'snake-arena' &&
          (actionType === 'start_match' || actionType === 'reset_match')) ||
          (rec.gameId === 'awais-world' &&
            (actionType === 'start_game' || actionType === 'reset_game')));

      if (!isParticipant && !isHostLifecycleAction) {
        throw new Error('Staff observers cannot submit player moves while inspecting.');
      }

      const engines = this.hydrateEngineFromRecord(rec);

      // Evaluate any pending overdue deadline before applying new action
      engines.boardEngine?.evaluateDeadlines();
      engines.snakeEngine?.advanceCountdown();

      if (rec.gameId === 'snake-arena' && engines.snakeEngine) {
        engines.snakeEngine.handleAction(
          freshSession.sessionId,
          payload,
          rec.hostSessionId,
          freshSession.role
        );
        if (actionType === 'reset_match') {
          await this.stopSnakeRunner(roomId);
        }
      } else if (rec.gameId === 'awais-world' && engines.boardEngine) {
        engines.boardEngine.handleAction(
          freshSession.sessionId,
          payload,
          rec.hostSessionId,
          freshSession.role
        );
      } else if (rec.gameId === 'chess' && engines.chessEngine) {
        engines.chessEngine.handleAction(freshSession.sessionId, payload);
      } else if (rec.gameId === 'tic-tac-toe' && engines.ticTacToeEngine) {
        engines.ticTacToeEngine.handleAction(freshSession.sessionId, payload);
      } else {
        throw new Error('This game does not have an active server engine yet.');
      }

      const prevStatus = rec.status;
      this.exportEngineToRecord(rec, engines);
      await this.store.saveRoomRecord(rec);

      const snapshot = this.getSnapshotFromEngines(engines);
      if (snapshot) {
        await this.publishToRoom(rec.roomId, {
          type: snapshot.type,
          eventId: crypto.randomUUID(),
          payload: snapshot.state,
        });
      }

      if (rec.gameId === 'awais-world' && engines.boardEngine) {
        const dl = engines.boardEngine.getTurnDeadlineAt();
        if (dl) {
          void this.scheduleQStashTickIfConfigured(rec.roomId, dl);
        }
      }

      if (rec.status !== prevStatus) {
        await this.publishRoomSummarySync(rec);
        await this.broadcastRoomsUpdate();
      }
    });
  }

  async evaluateRoomDeadlines(roomId: string): Promise<StoredRoomRecord | null> {
    const cleanId = roomId.trim().toUpperCase();
    return this.store.withLock(`room:${cleanId}`, 4000, async () => {
      const rec = await this.store.getRoomRecord(cleanId);
      if (!rec) return null;

      let changed = false;
      const engines = this.hydrateEngineFromRecord(rec);

      if (rec.gameId === 'awais-world' && engines.boardEngine) {
        changed = engines.boardEngine.evaluateDeadlines();
      } else if (rec.gameId === 'snake-arena' && engines.snakeEngine) {
        changed = engines.snakeEngine.advanceCountdown();
      }

      if (!changed) return rec;

      const prevStatus = rec.status;
      this.exportEngineToRecord(rec, engines);
      await this.store.saveRoomRecord(rec);

      const snap = this.getSnapshotFromEngines(engines);
      if (snap) {
        await this.publishToRoom(rec.roomId, {
          type: snap.type,
          eventId: crypto.randomUUID(),
          payload: snap.state,
        });
      }

      if (rec.gameId === 'awais-world' && engines.boardEngine) {
        const dl = engines.boardEngine.getTurnDeadlineAt();
        if (dl) void this.scheduleQStashTickIfConfigured(rec.roomId, dl);
      }

      if (rec.status !== prevStatus) {
        await this.publishRoomSummarySync(rec);
        await this.broadcastRoomsUpdate();
      }

      return rec;
    });
  }

  /**
   * Distributed periodic tick handler called by /api/jobs/tick or local dev ticker.
   * Sweeps expired sessions and evaluates any overdue board/snake room deadlines.
   */
  async runBackgroundTick(): Promise<{ expiredSessions: number; evaluatedRooms: number; skipped?: boolean }> {
    const lockOwner = `${this.sessionManager.instanceId}:${crypto.randomUUID()}`;
    const locked = await this.store.acquireLock('jobs:tick', lockOwner, 20_000);
    if (!locked) {
      return { expiredSessions: 0, evaluatedRooms: 0, skipped: true };
    }

    try {
      const expiredSessions = await this.sessionManager.cleanupExpiredSessions();
      const roomIds = await this.store.listRoomIds();
      let evaluatedRooms = 0;

      for (const roomId of roomIds) {
        const updated = await this.evaluateRoomDeadlines(roomId).catch(() => null);
        if (updated) evaluatedRooms++;
      }

      return { expiredSessions, evaluatedRooms };
    } finally {
      await this.store.releaseLock('jobs:tick', lockOwner).catch(() => {});
    }
  }

  async sendRoomSnapshotToSession(rec: StoredRoomRecord, sessionId: string): Promise<void> {
    const [sessionsMap, viewer] = await Promise.all([
      this.buildSessionsMap(),
      this.sessionManager.getSessionById(sessionId),
    ]);
    const summary = this.toSummary(rec, sessionsMap, viewer);
    const snapshot = this.getRoomStateSnapshot(rec);

    await this.sessionManager.sendToSession(sessionId, {
      type: 'room:joined_sync',
      eventId: crypto.randomUUID(),
      payload: {
        room: summary,
        gameState: snapshot,
      },
    });
  }

  private async publishToRoom(roomId: string, message: Record<string, any>): Promise<void> {
    const seq = await this.store.nextSeq(`room:${roomId}`);
    await this.store.publish(`awais:room:${roomId}`, {
      eventId: crypto.randomUUID(),
      seq,
      ...message,
    });
  }

  private async publishRoomSummarySync(rec: StoredRoomRecord): Promise<void> {
    const sessionsMap = await this.buildSessionsMap();
    const seq = await this.store.nextSeq(`room:${rec.roomId}`);
    await this.store.publish(`awais:room:${rec.roomId}`, {
      type: 'room:summary_sync',
      eventId: crypto.randomUUID(),
      seq,
      roomRecord: rec,
      sessionsSnapshot: Array.from(sessionsMap.values()),
    });
  }

  async broadcastRoomsUpdate(): Promise<void> {
    const summaries = await this.getRoomSummaries();
    const seq = await this.store.nextSeq('global');
    await this.store.publish('awais:global', {
      type: 'platform:rooms_sync',
      eventId: crypto.randomUUID(),
      seq,
      payload: summaries,
    });
  }
}
