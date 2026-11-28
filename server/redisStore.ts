import crypto from 'node:crypto';
import Redis from 'ioredis';
import { GameId, RoomChatMessage, UserRole } from '../src/shared/types';
import { isStrictProductionRuntime, sanitizeErrorMessage, validateRedisUrl } from './env';

export interface StoredSessionRecord {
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

export interface StoredRoomRecord {
  roomId: string;
  gameId: GameId;
  hostSessionId: string;
  isPrivate: boolean;
  inviteToken: string | null;
  inviteExpiresAt: number | null;
  inviteRevoked: boolean;
  maxPlayers: number;
  status: 'waiting' | 'in_progress' | 'finished';
  participantIds: string[];
  observerIds: string[];
  bannedSessionIds: string[];
  chatMessages: RoomChatMessage[];
  createdAt: number;
  engineSnapshot: string | null;
  updatedAt: number;
}

export interface AcquireSessionParams {
  sessionId: string;
  tokenHash: string;
  username: string;
  role: UserRole;
  avatarId: string;
  nowMs: number;
  globalLimit: number;
}

export type AcquireSessionResult =
  | {
      ok: true;
      session: StoredSessionRecord;
      replacedSessions: StoredSessionRecord[];
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    };

export interface DistributedStore {
  readonly mode: 'redis' | 'memory';
  ensureReady(): Promise<void>;
  ping(): Promise<void>;
  close(): Promise<void>;

  acquireSessionSlot(params: AcquireSessionParams): Promise<AcquireSessionResult>;
  getSessionByTokenHash(tokenHash: string, touchNowMs?: number): Promise<StoredSessionRecord | null>;
  getSessionById(sessionId: string): Promise<StoredSessionRecord | null>;
  patchSession(
    sessionId: string,
    patch: Partial<StoredSessionRecord>,
    options?: { requireInstanceId?: string }
  ): Promise<StoredSessionRecord | null>;
  deleteSession(sessionId: string): Promise<StoredSessionRecord | null>;
  deleteSessionsByRole(role: UserRole): Promise<StoredSessionRecord[]>;
  listSessions(): Promise<StoredSessionRecord[]>;
  cleanupExpiredSessions(nowMs: number, graceMs: number, idleMs: number): Promise<StoredSessionRecord[]>;

  getRoomRecord(roomId: string): Promise<StoredRoomRecord | null>;
  saveRoomRecord(room: StoredRoomRecord): Promise<void>;
  deleteRoomRecord(roomId: string): Promise<void>;
  listRoomIds(): Promise<string[]>;
  listRoomRecords(): Promise<StoredRoomRecord[]>;
  markRoomTerminated(roomId: string, ttlSeconds?: number): Promise<void>;
  isRoomTerminated(roomId: string): Promise<boolean>;

  acquireLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean>;
  renewLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean>;
  releaseLock(lockKey: string, ownerId: string): Promise<void>;
  withLock<T>(lockKey: string, ttlMs: number, fn: () => Promise<T>): Promise<T>;

  checkRateLimit(key: string, maxHits: number, windowMs: number): Promise<{ allowed: boolean; count: number }>;
  nextSeq(scopeKey: string): Promise<number>;
  markEventSeen(eventId: string, ttlMs: number): Promise<boolean>;

  publish(channel: string, message: unknown): Promise<void>;
  subscribe(channel: string, handler: (message: any) => void): Promise<() => Promise<void>>;
}

const KEY_SESSIONS_HASH = 'awais:sessions';
const KEY_TOKENS_HASH = 'awais:tokens';
const KEY_USERNAMES_HASH = 'awais:usernames';
const KEY_ROOMS_SET = 'awais:rooms:index';
const roomKey = (roomId: string) => `awais:room:${roomId}`;
const terminatedKey = (roomId: string) => `awais:terminated:${roomId}`;
const rateKey = (key: string) => `awais:ratelimit:${key}`;
const seqKey = (scope: string) => `awais:seq:${scope}`;
const eventSeenKey = (id: string) => `awais:seen:${id}`;

const LUA_ACQUIRE_SESSION = `
local sessionsKey = KEYS[1]
local tokensKey = KEYS[2]
local usernamesKey = KEYS[3]

local sessionId = ARGV[1]
local tokenHash = ARGV[2]
local username = ARGV[3]
local usernameLower = ARGV[4]
local role = ARGV[5]
local avatarId = ARGV[6]
local nowMs = tonumber(ARGV[7])
local globalLimit = tonumber(ARGV[8])
local graceMs = tonumber(ARGV[9])
local idleMs = tonumber(ARGV[10])

local replaced = {}

-- First purge any expired sessions atomically so stale disconnected tabs don't block slots
local allVals = redis.call('HVALS', sessionsKey)
for _, raw in ipairs(allVals) do
  local ok, s = pcall(cjson.decode, raw)
  if ok and type(s) == 'table' then
    local discExpired = (not s.wsConnected) and (s.disconnectedAt ~= nil) and (s.disconnectedAt ~= cjson.null) and ((nowMs - tonumber(s.disconnectedAt)) > graceMs)
    local idleExpired = (nowMs - tonumber(s.lastSeen)) > idleMs
    if discExpired or idleExpired then
      redis.call('HDEL', sessionsKey, s.sessionId)
      if s.tokenHash then redis.call('HDEL', tokensKey, s.tokenHash) end
      if s.username then redis.call('HDEL', usernamesKey, string.lower(s.username)) end
      table.insert(replaced, s)
    end
  end
end

-- Exclusive single-session replacement for Owner / Admin
if role == 'owner' or role == 'admin' then
  local curVals = redis.call('HVALS', sessionsKey)
  for _, raw in ipairs(curVals) do
    local ok, s = pcall(cjson.decode, raw)
    if ok and type(s) == 'table' and s.role == role then
      redis.call('HDEL', sessionsKey, s.sessionId)
      if s.tokenHash then redis.call('HDEL', tokensKey, s.tokenHash) end
      if s.username then redis.call('HDEL', usernamesKey, string.lower(s.username)) end
      table.insert(replaced, s)
    end
  end
end

local totalCount = 0
local playerCount = 0
local remainingVals = redis.call('HVALS', sessionsKey)
for _, raw in ipairs(remainingVals) do
  local ok, s = pcall(cjson.decode, raw)
  if ok and type(s) == 'table' then
    totalCount = totalCount + 1
    if s.role == 'player' then
      playerCount = playerCount + 1
    end
  end
end

local maxPlayers = math.max(0, globalLimit - 2)
if role == 'player' then
  if totalCount >= globalLimit or playerCount >= maxPlayers then
    return cjson.encode({ ok = false, statusCode = 429, error = 'AWAIS WORLD is currently full. Please try again later.' })
  end
else
  if totalCount >= globalLimit then
    return cjson.encode({ ok = false, statusCode = 429, error = 'AWAIS WORLD is currently full. Please try again later.' })
  end
end

local existingUserSid = redis.call('HGET', usernamesKey, usernameLower)
if existingUserSid then
  return cjson.encode({ ok = false, statusCode = 400, error = 'That username is already active on AWAIS WORLD. Please choose another.' })
end

local newSession = {
  sessionId = sessionId,
  tokenHash = tokenHash,
  username = username,
  role = role,
  avatarId = avatarId,
  connectedAt = nowMs,
  lastSeen = nowMs,
  wsConnected = false,
  disconnectedAt = cjson.null,
  currentRoomId = cjson.null,
  currentGameId = cjson.null,
  instanceId = cjson.null
}

redis.call('HSET', sessionsKey, sessionId, cjson.encode(newSession))
redis.call('HSET', tokensKey, tokenHash, sessionId)
redis.call('HSET', usernamesKey, usernameLower, sessionId)

return cjson.encode({
  ok = true,
  session = newSession,
  replacedSessions = replaced
})
`;

const LUA_GET_BY_TOKEN = `
local sessionsKey = KEYS[1]
local tokensKey = KEYS[2]
local tokenHash = ARGV[1]
local touchNowMs = tonumber(ARGV[2])

local sid = redis.call('HGET', tokensKey, tokenHash)
if not sid then return nil end

local raw = redis.call('HGET', sessionsKey, sid)
if not raw then
  redis.call('HDEL', tokensKey, tokenHash)
  return nil
end

if touchNowMs and touchNowMs > 0 then
  local ok, s = pcall(cjson.decode, raw)
  if ok and type(s) == 'table' then
    s.lastSeen = touchNowMs
    local updated = cjson.encode(s)
    redis.call('HSET', sessionsKey, sid, updated)
    return updated
  end
end

return raw
`;

const LUA_PATCH_SESSION = `
local sessionsKey = KEYS[1]
local sessionId = ARGV[1]
local patchJson = ARGV[2]
local requireInstanceId = ARGV[3]

local raw = redis.call('HGET', sessionsKey, sessionId)
if not raw then return nil end

local ok1, s = pcall(cjson.decode, raw)
local ok2, patch = pcall(cjson.decode, patchJson)
if not ok1 or not ok2 or type(s) ~= 'table' or type(patch) ~= 'table' then
  return nil
end

if requireInstanceId ~= '' and s.instanceId ~= requireInstanceId then
  return raw
end

for k, v in pairs(patch) do
  s[k] = v
end

local updated = cjson.encode(s)
redis.call('HSET', sessionsKey, sessionId, updated)
return updated
`;

const LUA_DELETE_SESSION = `
local sessionsKey = KEYS[1]
local tokensKey = KEYS[2]
local usernamesKey = KEYS[3]
local sessionId = ARGV[1]

local raw = redis.call('HGET', sessionsKey, sessionId)
if not raw then return nil end

local ok, s = pcall(cjson.decode, raw)
redis.call('HDEL', sessionsKey, sessionId)
if ok and type(s) == 'table' then
  if s.tokenHash then redis.call('HDEL', tokensKey, s.tokenHash) end
  if s.username then redis.call('HDEL', usernamesKey, string.lower(s.username)) end
end
return raw
`;

const LUA_DELETE_BY_ROLE = `
local sessionsKey = KEYS[1]
local tokensKey = KEYS[2]
local usernamesKey = KEYS[3]
local targetRole = ARGV[1]

local removed = {}
local allVals = redis.call('HVALS', sessionsKey)
for _, raw in ipairs(allVals) do
  local ok, s = pcall(cjson.decode, raw)
  if ok and type(s) == 'table' and s.role == targetRole then
    redis.call('HDEL', sessionsKey, s.sessionId)
    if s.tokenHash then redis.call('HDEL', tokensKey, s.tokenHash) end
    if s.username then redis.call('HDEL', usernamesKey, string.lower(s.username)) end
    table.insert(removed, s)
  end
end
return cjson.encode(removed)
`;

const LUA_CLEANUP_EXPIRED = `
local sessionsKey = KEYS[1]
local tokensKey = KEYS[2]
local usernamesKey = KEYS[3]
local nowMs = tonumber(ARGV[1])
local graceMs = tonumber(ARGV[2])
local idleMs = tonumber(ARGV[3])

local expired = {}
local allVals = redis.call('HVALS', sessionsKey)
for _, raw in ipairs(allVals) do
  local ok, s = pcall(cjson.decode, raw)
  if ok and type(s) == 'table' then
    local discExpired = (not s.wsConnected) and (s.disconnectedAt ~= nil) and (s.disconnectedAt ~= cjson.null) and ((nowMs - tonumber(s.disconnectedAt)) > graceMs)
    local idleExpired = (nowMs - tonumber(s.lastSeen)) > idleMs
    if discExpired or idleExpired then
      redis.call('HDEL', sessionsKey, s.sessionId)
      if s.tokenHash then redis.call('HDEL', tokensKey, s.tokenHash) end
      if s.username then redis.call('HDEL', usernamesKey, string.lower(s.username)) end
      table.insert(expired, s)
    end
  end
end
return cjson.encode(expired)
`;

const LUA_RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

const LUA_RENEW_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]))
end
return 0
`;

const LUA_RATE_LIMIT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return count
`;

function normalizeSession(raw: any): StoredSessionRecord {
  return {
    sessionId: String(raw.sessionId),
    tokenHash: String(raw.tokenHash),
    username: String(raw.username),
    role: raw.role,
    avatarId: String(raw.avatarId || 'orb-1'),
    connectedAt: Number(raw.connectedAt),
    lastSeen: Number(raw.lastSeen),
    wsConnected: Boolean(raw.wsConnected),
    disconnectedAt: typeof raw.disconnectedAt === 'number' ? raw.disconnectedAt : null,
    currentRoomId: typeof raw.currentRoomId === 'string' && raw.currentRoomId ? raw.currentRoomId : null,
    currentGameId: typeof raw.currentGameId === 'string' && raw.currentGameId ? (raw.currentGameId as GameId) : null,
    instanceId: typeof raw.instanceId === 'string' && raw.instanceId ? raw.instanceId : null,
  };
}

export class RedisDistributedStore implements DistributedStore {
  public readonly mode = 'redis' as const;
  private cmd: Redis;
  private sub: Redis;
  private channelHandlers = new Map<string, Set<(message: any) => void>>();
  private readyPromise: Promise<void> | null = null;
  private subAttached = false;

  constructor(redisUrl: string) {
    const useTls = redisUrl.startsWith('rediss://');
    const commonOpts = {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      ...(useTls ? { tls: { rejectUnauthorized: false } } : {}),
    };
    this.cmd = new Redis(redisUrl, commonOpts);
    this.sub = new Redis(redisUrl, {
      ...commonOpts,
      enableReadyCheck: false,
      maxRetriesPerRequest: null,
    });

    this.cmd.on('error', (err) => {
      console.error('[Redis cmd error]', sanitizeErrorMessage(err?.message || String(err)));
    });
    this.sub.on('error', (err) => {
      console.error('[Redis sub error]', sanitizeErrorMessage(err?.message || String(err)));
    });
  }

  async ping(): Promise<void> {
    await this.ensureReady();
    await this.cmd.ping();
  }

  async ensureReady(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        if (this.cmd.status === 'wait') {
          await this.cmd.connect();
        }
        if (this.sub.status === 'wait') {
          await this.sub.connect();
        }
        if (!this.subAttached) {
          this.subAttached = true;
          this.sub.on('message', (channel: string, raw: string) => {
            const handlers = this.channelHandlers.get(channel);
            if (!handlers || handlers.size === 0) return;
            let parsed: any = raw;
            try {
              parsed = JSON.parse(raw);
            } catch {
              // keep raw string
            }
            for (const handler of Array.from(handlers)) {
              try {
                handler(parsed);
              } catch (err) {
                console.error(`[Redis pubsub handler error on ${channel}]`, err);
              }
            }
          });
        }
      })().catch((err) => {
        this.readyPromise = null;
        throw err;
      });
    }
    await this.readyPromise;
  }

  async close(): Promise<void> {
    this.readyPromise = null;
    await Promise.allSettled([this.cmd.quit(), this.sub.quit()]);
  }

  async acquireSessionSlot(params: AcquireSessionParams): Promise<AcquireSessionResult> {
    await this.ensureReady();
    const raw = await this.cmd.eval(
      LUA_ACQUIRE_SESSION,
      3,
      KEY_SESSIONS_HASH,
      KEY_TOKENS_HASH,
      KEY_USERNAMES_HASH,
      params.sessionId,
      params.tokenHash,
      params.username,
      params.username.trim().toLowerCase(),
      params.role,
      params.avatarId,
      String(params.nowMs),
      String(params.globalLimit),
      '45000',
      String(30 * 60_000)
    );
    const parsed = JSON.parse(String(raw));
    if (!parsed.ok) {
      return {
        ok: false,
        statusCode: parsed.statusCode || 400,
        error: parsed.error || 'Unable to acquire session.',
      };
    }
    return {
      ok: true,
      session: normalizeSession(parsed.session),
      replacedSessions: Array.isArray(parsed.replacedSessions)
        ? parsed.replacedSessions.map(normalizeSession)
        : [],
    };
  }

  async getSessionByTokenHash(tokenHash: string, touchNowMs?: number): Promise<StoredSessionRecord | null> {
    await this.ensureReady();
    const raw = await this.cmd.eval(
      LUA_GET_BY_TOKEN,
      2,
      KEY_SESSIONS_HASH,
      KEY_TOKENS_HASH,
      tokenHash,
      String(touchNowMs || 0)
    );
    if (!raw) return null;
    return normalizeSession(JSON.parse(String(raw)));
  }

  async getSessionById(sessionId: string): Promise<StoredSessionRecord | null> {
    await this.ensureReady();
    const raw = await this.cmd.hget(KEY_SESSIONS_HASH, sessionId);
    if (!raw) return null;
    return normalizeSession(JSON.parse(raw));
  }

  async patchSession(
    sessionId: string,
    patch: Partial<StoredSessionRecord>,
    options?: { requireInstanceId?: string }
  ): Promise<StoredSessionRecord | null> {
    await this.ensureReady();
    const raw = await this.cmd.eval(
      LUA_PATCH_SESSION,
      1,
      KEY_SESSIONS_HASH,
      sessionId,
      JSON.stringify(patch),
      options?.requireInstanceId || ''
    );
    if (!raw) return null;
    return normalizeSession(JSON.parse(String(raw)));
  }

  async deleteSession(sessionId: string): Promise<StoredSessionRecord | null> {
    await this.ensureReady();
    const raw = await this.cmd.eval(
      LUA_DELETE_SESSION,
      3,
      KEY_SESSIONS_HASH,
      KEY_TOKENS_HASH,
      KEY_USERNAMES_HASH,
      sessionId
    );
    if (!raw) return null;
    return normalizeSession(JSON.parse(String(raw)));
  }

  async deleteSessionsByRole(role: UserRole): Promise<StoredSessionRecord[]> {
    await this.ensureReady();
    const raw = await this.cmd.eval(
      LUA_DELETE_BY_ROLE,
      3,
      KEY_SESSIONS_HASH,
      KEY_TOKENS_HASH,
      KEY_USERNAMES_HASH,
      role
    );
    const list = JSON.parse(String(raw || '[]'));
    return Array.isArray(list) ? list.map(normalizeSession) : [];
  }

  async listSessions(): Promise<StoredSessionRecord[]> {
    await this.ensureReady();
    const vals = await this.cmd.hvals(KEY_SESSIONS_HASH);
    const out: StoredSessionRecord[] = [];
    for (const raw of vals) {
      try {
        out.push(normalizeSession(JSON.parse(raw)));
      } catch {
        // skip corrupted entry
      }
    }
    return out;
  }

  async cleanupExpiredSessions(
    nowMs: number,
    graceMs: number,
    idleMs: number
  ): Promise<StoredSessionRecord[]> {
    await this.ensureReady();
    const raw = await this.cmd.eval(
      LUA_CLEANUP_EXPIRED,
      3,
      KEY_SESSIONS_HASH,
      KEY_TOKENS_HASH,
      KEY_USERNAMES_HASH,
      String(nowMs),
      String(graceMs),
      String(idleMs)
    );
    const list = JSON.parse(String(raw || '[]'));
    return Array.isArray(list) ? list.map(normalizeSession) : [];
  }

  async getRoomRecord(roomId: string): Promise<StoredRoomRecord | null> {
    await this.ensureReady();
    const raw = await this.cmd.get(roomKey(roomId));
    if (!raw) return null;
    return JSON.parse(raw) as StoredRoomRecord;
  }

  async saveRoomRecord(room: StoredRoomRecord): Promise<void> {
    await this.ensureReady();
    const multi = this.cmd.multi();
    multi.set(roomKey(room.roomId), JSON.stringify(room), 'EX', 24 * 60 * 60);
    multi.sadd(KEY_ROOMS_SET, room.roomId);
    await multi.exec();
  }

  async deleteRoomRecord(roomId: string): Promise<void> {
    await this.ensureReady();
    const multi = this.cmd.multi();
    multi.del(roomKey(roomId));
    multi.srem(KEY_ROOMS_SET, roomId);
    await multi.exec();
  }

  async listRoomIds(): Promise<string[]> {
    await this.ensureReady();
    return this.cmd.smembers(KEY_ROOMS_SET);
  }

  async listRoomRecords(): Promise<StoredRoomRecord[]> {
    await this.ensureReady();
    const ids = await this.cmd.smembers(KEY_ROOMS_SET);
    if (ids.length === 0) return [];
    const raws = await this.cmd.mget(ids.map(roomKey));
    const rooms: StoredRoomRecord[] = [];
    const staleIds: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      const raw = raws[i];
      if (!raw) {
        staleIds.push(ids[i]);
      } else {
        try {
          rooms.push(JSON.parse(raw) as StoredRoomRecord);
        } catch {
          staleIds.push(ids[i]);
        }
      }
    }
    if (staleIds.length > 0) {
      await this.cmd.srem(KEY_ROOMS_SET, ...staleIds);
    }
    return rooms;
  }

  async markRoomTerminated(roomId: string, ttlSeconds = 30 * 24 * 60 * 60): Promise<void> {
    await this.ensureReady();
    await this.cmd.set(terminatedKey(roomId), '1', 'EX', ttlSeconds);
  }

  async isRoomTerminated(roomId: string): Promise<boolean> {
    await this.ensureReady();
    const exists = await this.cmd.exists(terminatedKey(roomId));
    return exists === 1;
  }

  async acquireLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean> {
    await this.ensureReady();
    const res = await this.cmd.set(`awais:lock:${lockKey}`, ownerId, 'PX', ttlMs, 'NX');
    return res === 'OK';
  }

  async renewLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean> {
    await this.ensureReady();
    const res = await this.cmd.eval(LUA_RENEW_LOCK, 1, `awais:lock:${lockKey}`, ownerId, String(ttlMs));
    return Number(res) === 1;
  }

  async releaseLock(lockKey: string, ownerId: string): Promise<void> {
    await this.ensureReady();
    await this.cmd.eval(LUA_RELEASE_LOCK, 1, `awais:lock:${lockKey}`, ownerId);
  }

  async withLock<T>(lockKey: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
    const ownerId = crypto.randomUUID();
    const deadline = Date.now() + Math.max(2500, ttlMs);
    let acquired = false;
    while (Date.now() < deadline) {
      acquired = await this.acquireLock(lockKey, ownerId, ttlMs);
      if (acquired) break;
      await new Promise((r) => setTimeout(r, 15 + Math.floor(Math.random() * 25)));
    }
    if (!acquired) {
      throw new Error('Server is busy processing a concurrent room action. Please retry.');
    }
    try {
      return await fn();
    } finally {
      await this.releaseLock(lockKey, ownerId).catch(() => {});
    }
  }

  async checkRateLimit(
    key: string,
    maxHits: number,
    windowMs: number
  ): Promise<{ allowed: boolean; count: number }> {
    await this.ensureReady();
    const count = Number(await this.cmd.eval(LUA_RATE_LIMIT, 1, rateKey(key), String(windowMs)));
    return { allowed: count <= maxHits, count };
  }

  async nextSeq(scopeKey: string): Promise<number> {
    await this.ensureReady();
    return Number(await this.cmd.incr(seqKey(scopeKey)));
  }

  async markEventSeen(eventId: string, ttlMs: number): Promise<boolean> {
    await this.ensureReady();
    const res = await this.cmd.set(eventSeenKey(eventId), '1', 'PX', ttlMs, 'NX');
    return res === 'OK';
  }

  async publish(channel: string, message: unknown): Promise<void> {
    await this.ensureReady();
    await this.cmd.publish(channel, JSON.stringify(message));
  }

  async subscribe(channel: string, handler: (message: any) => void): Promise<() => Promise<void>> {
    await this.ensureReady();
    let set = this.channelHandlers.get(channel);
    const needsSub = !set || set.size === 0;
    if (!set) {
      set = new Set();
      this.channelHandlers.set(channel, set);
    }
    set.add(handler);
    if (needsSub) {
      await this.sub.subscribe(channel);
    }
    return async () => {
      const curr = this.channelHandlers.get(channel);
      if (!curr) return;
      curr.delete(handler);
      if (curr.size === 0) {
        this.channelHandlers.delete(channel);
        await this.sub.unsubscribe(channel).catch(() => {});
      }
    };
  }
}

/**
 * Shared in-memory backend that simulates Redis + Pub/Sub across multiple
 * isolated server/WebSocket runtime instances in local development and tests.
 */
export class InMemorySharedBus {
  public sessions = new Map<string, StoredSessionRecord>();
  public tokenIndex = new Map<string, string>();
  public usernameIndex = new Map<string, string>();
  public rooms = new Map<string, StoredRoomRecord>();
  public terminated = new Map<string, number>();
  public locks = new Map<string, { ownerId: string; expiresAt: number }>();
  public rateLimits = new Map<string, { count: number; resetAt: number }>();
  public seqs = new Map<string, number>();
  public seenEvents = new Map<string, number>();
  public channels = new Map<string, Set<(message: any) => void>>();
}

export class InMemoryDistributedStore implements DistributedStore {
  public readonly mode = 'memory' as const;
  private bus: InMemorySharedBus;

  constructor(sharedBus?: InMemorySharedBus) {
    this.bus = sharedBus || new InMemorySharedBus();
  }

  async ensureReady(): Promise<void> {}
  async ping(): Promise<void> {}
  async close(): Promise<void> {}

  private purgeExpiredSync(nowMs: number, graceMs: number, idleMs: number): StoredSessionRecord[] {
    const expired: StoredSessionRecord[] = [];
    for (const s of Array.from(this.bus.sessions.values())) {
      const discExpired = !s.wsConnected && s.disconnectedAt !== null && nowMs - s.disconnectedAt > graceMs;
      const idleExpired = nowMs - s.lastSeen > idleMs;
      if (discExpired || idleExpired) {
        this.bus.sessions.delete(s.sessionId);
        this.bus.tokenIndex.delete(s.tokenHash);
        this.bus.usernameIndex.delete(s.username.trim().toLowerCase());
        expired.push({ ...s });
      }
    }
    return expired;
  }

  async acquireSessionSlot(params: AcquireSessionParams): Promise<AcquireSessionResult> {
    const replaced: StoredSessionRecord[] = this.purgeExpiredSync(params.nowMs, 45_000, 30 * 60_000);

    if (params.role === 'owner' || params.role === 'admin') {
      for (const existing of Array.from(this.bus.sessions.values())) {
        if (existing.role === params.role) {
          this.bus.sessions.delete(existing.sessionId);
          this.bus.tokenIndex.delete(existing.tokenHash);
          this.bus.usernameIndex.delete(existing.username.trim().toLowerCase());
          replaced.push({ ...existing });
        }
      }
    }

    let playerCount = 0;
    for (const s of this.bus.sessions.values()) {
      if (s.role === 'player') playerCount++;
    }
    const maxNormalPlayers = Math.max(0, params.globalLimit - 2);

    if (params.role === 'player') {
      if (this.bus.sessions.size >= params.globalLimit || playerCount >= maxNormalPlayers) {
        return {
          ok: false,
          statusCode: 429,
          error: 'AWAIS WORLD is currently full. Please try again later.',
        };
      }
    } else if (this.bus.sessions.size >= params.globalLimit) {
      return {
        ok: false,
        statusCode: 429,
        error: 'AWAIS WORLD is currently full. Please try again later.',
      };
    }

    const lower = params.username.trim().toLowerCase();
    if (this.bus.usernameIndex.has(lower)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'That username is already active on AWAIS WORLD. Please choose another.',
      };
    }

    const session: StoredSessionRecord = {
      sessionId: params.sessionId,
      tokenHash: params.tokenHash,
      username: params.username.trim(),
      role: params.role,
      avatarId: params.avatarId,
      connectedAt: params.nowMs,
      lastSeen: params.nowMs,
      wsConnected: false,
      disconnectedAt: null,
      currentRoomId: null,
      currentGameId: null,
      instanceId: null,
    };

    this.bus.sessions.set(session.sessionId, session);
    this.bus.tokenIndex.set(session.tokenHash, session.sessionId);
    this.bus.usernameIndex.set(lower, session.sessionId);

    return { ok: true, session: { ...session }, replacedSessions: replaced };
  }

  async getSessionByTokenHash(tokenHash: string, touchNowMs?: number): Promise<StoredSessionRecord | null> {
    const sid = this.bus.tokenIndex.get(tokenHash);
    if (!sid) return null;
    const s = this.bus.sessions.get(sid);
    if (!s) {
      this.bus.tokenIndex.delete(tokenHash);
      return null;
    }
    if (touchNowMs && touchNowMs > 0) {
      s.lastSeen = touchNowMs;
    }
    return { ...s };
  }

  async getSessionById(sessionId: string): Promise<StoredSessionRecord | null> {
    const s = this.bus.sessions.get(sessionId);
    return s ? { ...s } : null;
  }

  async patchSession(
    sessionId: string,
    patch: Partial<StoredSessionRecord>,
    options?: { requireInstanceId?: string }
  ): Promise<StoredSessionRecord | null> {
    const s = this.bus.sessions.get(sessionId);
    if (!s) return null;
    if (options?.requireInstanceId && s.instanceId !== options.requireInstanceId) {
      return { ...s };
    }
    Object.assign(s, patch);
    return { ...s };
  }

  async deleteSession(sessionId: string): Promise<StoredSessionRecord | null> {
    const s = this.bus.sessions.get(sessionId);
    if (!s) return null;
    this.bus.sessions.delete(sessionId);
    this.bus.tokenIndex.delete(s.tokenHash);
    this.bus.usernameIndex.delete(s.username.trim().toLowerCase());
    return { ...s };
  }

  async deleteSessionsByRole(role: UserRole): Promise<StoredSessionRecord[]> {
    const removed: StoredSessionRecord[] = [];
    for (const s of Array.from(this.bus.sessions.values())) {
      if (s.role === role) {
        this.bus.sessions.delete(s.sessionId);
        this.bus.tokenIndex.delete(s.tokenHash);
        this.bus.usernameIndex.delete(s.username.trim().toLowerCase());
        removed.push({ ...s });
      }
    }
    return removed;
  }

  async listSessions(): Promise<StoredSessionRecord[]> {
    return Array.from(this.bus.sessions.values()).map((s) => ({ ...s }));
  }

  async cleanupExpiredSessions(
    nowMs: number,
    graceMs: number,
    idleMs: number
  ): Promise<StoredSessionRecord[]> {
    return this.purgeExpiredSync(nowMs, graceMs, idleMs);
  }

  async getRoomRecord(roomId: string): Promise<StoredRoomRecord | null> {
    const r = this.bus.rooms.get(roomId);
    return r ? JSON.parse(JSON.stringify(r)) : null;
  }

  async saveRoomRecord(room: StoredRoomRecord): Promise<void> {
    this.bus.rooms.set(room.roomId, JSON.parse(JSON.stringify(room)));
  }

  async deleteRoomRecord(roomId: string): Promise<void> {
    this.bus.rooms.delete(roomId);
  }

  async listRoomIds(): Promise<string[]> {
    return Array.from(this.bus.rooms.keys());
  }

  async listRoomRecords(): Promise<StoredRoomRecord[]> {
    return Array.from(this.bus.rooms.values()).map((r) => JSON.parse(JSON.stringify(r)));
  }

  async markRoomTerminated(roomId: string, ttlSeconds = 30 * 24 * 60 * 60): Promise<void> {
    this.bus.terminated.set(roomId, Date.now() + ttlSeconds * 1000);
  }

  async isRoomTerminated(roomId: string): Promise<boolean> {
    const exp = this.bus.terminated.get(roomId);
    if (!exp) return false;
    if (Date.now() > exp) {
      this.bus.terminated.delete(roomId);
      return false;
    }
    return true;
  }

  async acquireLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean> {
    const now = Date.now();
    const cur = this.bus.locks.get(lockKey);
    if (cur && cur.expiresAt > now) {
      return false;
    }
    this.bus.locks.set(lockKey, { ownerId, expiresAt: now + ttlMs });
    return true;
  }

  async renewLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean> {
    const cur = this.bus.locks.get(lockKey);
    if (!cur || cur.ownerId !== ownerId) return false;
    cur.expiresAt = Date.now() + ttlMs;
    return true;
  }

  async releaseLock(lockKey: string, ownerId: string): Promise<void> {
    const cur = this.bus.locks.get(lockKey);
    if (cur && cur.ownerId === ownerId) {
      this.bus.locks.delete(lockKey);
    }
  }

  async withLock<T>(lockKey: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
    const ownerId = crypto.randomUUID();
    const deadline = Date.now() + Math.max(2500, ttlMs);
    let acquired = false;
    while (Date.now() < deadline) {
      acquired = await this.acquireLock(lockKey, ownerId, ttlMs);
      if (acquired) break;
      await new Promise((r) => setTimeout(r, 10 + Math.floor(Math.random() * 20)));
    }
    if (!acquired) {
      throw new Error('Server is busy processing a concurrent room action. Please retry.');
    }
    try {
      return await fn();
    } finally {
      await this.releaseLock(lockKey, ownerId);
    }
  }

  async checkRateLimit(
    key: string,
    maxHits: number,
    windowMs: number
  ): Promise<{ allowed: boolean; count: number }> {
    const now = Date.now();
    const b = this.bus.rateLimits.get(key);
    if (!b || now > b.resetAt) {
      this.bus.rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, count: 1 };
    }
    b.count += 1;
    return { allowed: b.count <= maxHits, count: b.count };
  }

  async nextSeq(scopeKey: string): Promise<number> {
    const next = (this.bus.seqs.get(scopeKey) || 0) + 1;
    this.bus.seqs.set(scopeKey, next);
    return next;
  }

  async markEventSeen(eventId: string, ttlMs: number): Promise<boolean> {
    const now = Date.now();
    const exp = this.bus.seenEvents.get(eventId);
    if (exp && exp > now) return false;
    this.bus.seenEvents.set(eventId, now + ttlMs);
    return true;
  }

  async publish(channel: string, message: unknown): Promise<void> {
    const handlers = this.bus.channels.get(channel);
    if (!handlers || handlers.size === 0) return;
    const cloned = JSON.parse(JSON.stringify(message));
    // Simulate async Pub/Sub delivery tick cleanly across listeners
    queueMicrotask(() => {
      for (const handler of Array.from(handlers)) {
        try {
          handler(cloned);
        } catch (err) {
          console.error(`[InMemory pubsub handler error on ${channel}]`, err);
        }
      }
    });
  }

  async subscribe(channel: string, handler: (message: any) => void): Promise<() => Promise<void>> {
    let set = this.bus.channels.get(channel);
    if (!set) {
      set = new Set();
      this.bus.channels.set(channel, set);
    }
    set.add(handler);
    return async () => {
      const curr = this.bus.channels.get(channel);
      if (!curr) return;
      curr.delete(handler);
      if (curr.size === 0) {
        this.bus.channels.delete(channel);
      }
    };
  }
}

export function createDistributedStore(options?: {
  redisUrl?: string;
  sharedBus?: InMemorySharedBus;
}): DistributedStore {
  if (options?.sharedBus) {
    return new InMemoryDistributedStore(options.sharedBus);
  }
  const redisUrl = (options?.redisUrl ?? process.env.REDIS_URL)?.trim();
  if (redisUrl) {
    const urlErr = validateRedisUrl(redisUrl);
    if (urlErr) {
      throw new Error(`Redis configuration error: ${urlErr}`);
    }
    return new RedisDistributedStore(redisUrl);
  }
  if (isStrictProductionRuntime()) {
    throw new Error(
      'Production environment configuration error: REDIS_URL is missing. Production cannot fall back to in-memory storage.'
    );
  }
  return new InMemoryDistributedStore();
}
