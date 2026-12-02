import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { ConfigStore } from '../server/configStore';
import { assertProductionEnv, sanitizeErrorMessage, validateProductionEnv } from '../server/env';
import { createDistributedStore, InMemorySharedBus } from '../server/redisStore';
import { createPlatformRuntime, PlatformRuntime } from '../server/runtime';
import { createApp } from '../server/app';
import { attachWebSocketServer, isOriginAllowed } from '../server/wsHandler';

interface TestServer {
  runtime: PlatformRuntime;
  server: http.Server;
  wss: WebSocketServer;
  baseUrl: string;
  wsBaseUrl: string;
  close: () => Promise<void>;
}

async function startTestInstance(
  instanceId: string,
  sharedBus: InMemorySharedBus,
  configFilePath: string
): Promise<TestServer> {
  const configStore = new ConfigStore({
    databaseUrl: null,
    filePath: configFilePath,
    allowLocalFileFallback: true,
  });
  const runtime = createPlatformRuntime({
    instanceId,
    sharedBus,
    sharedConfigStore: configStore,
  });
  await runtime.ensureReady();

  const app = createApp(runtime);
  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info: { req: http.IncomingMessage }) => isOriginAllowed(info.req),
  });
  const wsControl = attachWebSocketServer(wss, runtime);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;

  return {
    runtime,
    server,
    wss,
    baseUrl,
    wsBaseUrl,
    close: async () => {
      await wsControl.close();
      for (const client of wss.clients) {
        try {
          client.close();
        } catch {
          // ignore
        }
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await runtime.shutdown();
    },
  };
}

class WsClientHelper {
  public ws: WebSocket;
  public messages: any[] = [];
  private waiters: Array<{
    predicate: (msg: any) => boolean;
    resolve: (msg: any) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  constructor(url: string, options?: { origin?: string }) {
    this.ws = new WebSocket(url, options?.origin ? { origin: options.origin } : undefined);
    this.ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        this.messages.push(msg);
        for (let i = this.waiters.length - 1; i >= 0; i--) {
          const w = this.waiters[i];
          if (w.predicate(msg)) {
            clearTimeout(w.timer);
            this.waiters.splice(i, 1);
            w.resolve(msg);
          }
        }
      } catch {
        // ignore
      }
    });
  }

  waitFor(predicate: (msg: any) => boolean, timeoutMs = 4000): Promise<any> {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for WS message after ${timeoutMs}ms`));
      }, timeoutMs);
      this.waiters.push({ predicate, resolve, reject, timer });
    });
  }

  waitForNext(predicate: (msg: any) => boolean, afterIndex: number, timeoutMs = 4000): Promise<any> {
    const existing = this.messages.slice(afterIndex).find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for next WS message after ${timeoutMs}ms`));
      }, timeoutMs);
      this.waiters.push({
        predicate: (m) => this.messages.indexOf(m) >= afterIndex && predicate(m),
        resolve,
        reject,
        timer,
      });
    });
  }

  send(msg: unknown) {
    this.ws.send(JSON.stringify(msg));
  }

  async close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return;
    await new Promise<void>((resolve) => {
      this.ws.once('close', () => resolve());
      this.ws.close();
    });
  }
}

let ipCounter = 10;
function nextTestIp(): string {
  ipCounter += 1;
  return `10.20.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

async function apiJson(
  baseUrl: string,
  pathname: string,
  options: { method?: string; token?: string; body?: unknown; headers?: Record<string, string>; ip?: string } = {}
): Promise<{ status: number; data: any }> {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.ip ? { 'X-Forwarded-For': options.ip } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('AWAIS WORLD Distributed Multi-Instance Integration Suite', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'awais-vercel-test-'));
  const configFilePath = path.join(tmpDir, 'config.json');
  const sharedBus = new InMemorySharedBus();

  let instanceA: TestServer;
  let instanceB: TestServer;

  let ownerToken = '';
  let ownerSessionId = '';
  let adminToken = '';
  let adminSessionId = '';

  before(async () => {
    instanceA = await startTestInstance('vercel-fn-A', sharedBus, configFilePath);
    instanceB = await startTestInstance('vercel-fn-B', sharedBus, configFilePath);
  });

  after(async () => {
    await instanceA.close();
    await instanceB.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. Bootstraps Owner on Instance A, persists config across cold restart, configures Admin & logs in on Instance B', async () => {
    const boot = await apiJson(instanceA.baseUrl, '/api/auth/bootstrap-owner', {
      method: 'POST',
      body: { username: 'AwaisOwner', password: 'OwnerPassword123!' },
    });
    assert.equal(boot.status, 201);
    ownerToken = boot.data.token;
    ownerSessionId = boot.data.session.sessionId;
    assert.equal(boot.data.session.role, 'owner');

    // Second claim must fail
    const boot2 = await apiJson(instanceB.baseUrl, '/api/auth/bootstrap-owner', {
      method: 'POST',
      body: { username: 'FakeOwner', password: 'Password123!' },
    });
    assert.equal(boot2.status, 400);

    // Owner configures Admin on Instance A
    const setAdmin = await apiJson(instanceA.baseUrl, '/api/owner/set-admin', {
      method: 'POST',
      token: ownerToken,
      body: { username: 'AwaisAdmin', password: 'AdminPassword123!' },
    });
    assert.equal(setAdmin.status, 200);
    assert.equal(setAdmin.data.adminUsername, 'AwaisAdmin');

    // Verify cold-restarted ConfigStore remembers hashed Owner & Admin
    const coldConfig = new ConfigStore({
      databaseUrl: null,
      filePath: configFilePath,
      allowLocalFileFallback: true,
    });
    assert.equal(await coldConfig.verifyOwnerCredentials('AwaisOwner', 'OwnerPassword123!'), 'AwaisOwner');
    assert.equal(await coldConfig.verifyAdminCredentials('AwaisAdmin', 'AdminPassword123!'), 'AwaisAdmin');

    // Admin logs in on Instance B
    const adminLogin = await apiJson(instanceB.baseUrl, '/api/auth/login-staff', {
      method: 'POST',
      body: { portal: 'admin', username: 'AwaisAdmin', password: 'AdminPassword123!' },
    });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.data.token;
    adminSessionId = adminLogin.data.session.sessionId;
    assert.equal(adminLogin.data.session.role, 'admin');

    // Privilege separation: Admin cannot access Owner endpoints
    const adminForbidden = await apiJson(instanceA.baseUrl, '/api/owner/overview', {
      token: adminToken,
    });
    assert.equal(adminForbidden.status, 403);
  });

  it('2. Enforces 12-user global limit (1 Owner + 1 Admin + 10 Normal Players) & rejects reserved/duplicate names across instances', async () => {
    const reserved = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      body: { username: 'AwaisOwner' },
    });
    assert.equal(reserved.status, 400);

    // Concurrent entry for 11 normal players split between Instance A and Instance B
    const entries = await Promise.all(
      Array.from({ length: 11 }, (_, idx) => {
        const target = idx % 2 === 0 ? instanceA.baseUrl : instanceB.baseUrl;
        return apiJson(target, '/api/auth/enter-player', {
          method: 'POST',
          ip: nextTestIp(),
          body: { username: `Player_${idx + 1}` },
        });
      })
    );

    const succeeded = entries.filter((e) => e.status === 201);
    const rejected = entries.filter((e) => e.status === 429);
    assert.equal(succeeded.length, 10);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].data.error, 'AWAIS WORLD is currently full. Please try again later.');

    // Free 1 slot, then verify duplicate username is rejected with 400
    await apiJson(instanceA.baseUrl, '/api/auth/logout', {
      method: 'POST',
      token: succeeded[9].data.token,
    });
    const dup = await apiJson(instanceB.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      body: { username: 'Player_1' },
    });
    assert.equal(dup.status, 400);

    // Clean up remaining temporary capacity players via logout
    await Promise.all(
      succeeded.slice(0, 9).map((e) =>
        apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: e.data.token })
      )
    );
  });

  it('3. Rejects unauthorized / wrong-origin WebSockets, supports cross-instance WS reconnect & Pub/Sub presence', async () => {
    // Reject wrong Origin header (CSWSH defense) during HTTP upgrade
    await assert.rejects(async () => {
      const badWs = new WebSocket(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(ownerToken)}`, {
        origin: 'https://evil-attacker.example',
      });
      await new Promise((resolve, reject) => {
        badWs.once('error', reject);
        badWs.once('unexpected-response', (_req, res) =>
          reject(new Error(`unexpected-response:${res.statusCode}`))
        );
        badWs.once('open', () => resolve(true));
      });
    });

    const p1 = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      body: { username: 'AliceWS' },
    });
    assert.equal(p1.status, 201);
    const p1Token = p1.data.token;

    // Connect Alice on Instance A
    const wsA = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(p1Token)}`);
    const welcome1 = await wsA.waitFor((m) => m.type === 'ws:welcome');
    assert.equal(welcome1.payload.session.username, 'AliceWS');

    // Ping/Pong heartbeat
    wsA.send({ type: 'ping' });
    const pong = await wsA.waitFor((m) => m.type === 'pong');
    assert.equal(pong.type, 'pong');

    // Simulate Function instance expiry -> Alice reconnects to Instance B
    await wsA.close();
    const wsB = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(p1Token)}`);
    const welcome2 = await wsB.waitFor((m) => m.type === 'ws:welcome');
    assert.equal(welcome2.payload.session.sessionId, welcome1.payload.session.sessionId);

    await wsB.close();
    await apiJson(instanceB.baseUrl, '/api/auth/logout', { method: 'POST', token: p1Token });
  });

  it('4. Enforces Public/Private rooms, invite revocation/regeneration, staff entry banners, dynamic host transfer, kick & 410 termination across instances', async () => {
    const p1 = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'HostAlice' },
    });
    const p2 = await apiJson(instanceB.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'GuestBob' },
    });
    const p3 = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'SneakyEve' },
    });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 201);
    assert.equal(p3.status, 201);

    const ws1 = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(p1.data.token)}`);
    const ws2 = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(p2.data.token)}`);
    const wsAdmin = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(adminToken)}`);
    await Promise.all([
      ws1.waitFor((m) => m.type === 'ws:welcome'),
      ws2.waitFor((m) => m.type === 'ws:welcome'),
      wsAdmin.waitFor((m) => m.type === 'ws:welcome'),
    ]);

    // HostAlice creates Private Chess room on Instance A
    const created = await apiJson(instanceA.baseUrl, '/api/rooms', {
      method: 'POST',
      token: p1.data.token,
      body: { gameId: 'chess', isPrivate: true },
    });
    assert.equal(created.status, 201);
    const roomId = created.data.room.roomId;
    const inviteToken = created.data.room.privateInvite.token;
    assert.ok(inviteToken);

    // Private room must NOT appear in normal player lobby on Instance B, MUST appear for Admin
    const lobbyPlayer = await apiJson(instanceB.baseUrl, '/api/lobby', { token: p2.data.token });
    assert.equal(lobbyPlayer.data.rooms.some((r: any) => r.roomId === roomId), false);
    const lobbyAdmin = await apiJson(instanceB.baseUrl, '/api/lobby', { token: adminToken });
    assert.equal(lobbyAdmin.data.rooms.some((r: any) => r.roomId === roomId), true);

    // Wrong / missing invite rejected (403)
    const noInvite = await apiJson(instanceB.baseUrl, `/api/rooms/${roomId}/join`, {
      method: 'POST',
      token: p2.data.token,
      body: {},
    });
    assert.equal(noInvite.status, 403);

    // Valid invite succeeds on Instance B & never exposes privateInvite to GuestBob
    const validJoin = await apiJson(instanceB.baseUrl, `/api/rooms/${roomId}/join`, {
      method: 'POST',
      token: p2.data.token,
      body: { inviteToken },
    });
    assert.equal(validJoin.status, 200);
    assert.equal(validJoin.data.room.privateInvite, undefined);

    // Chat sync across Instance A -> Instance B
    ws1.send({ type: 'room:chat', payload: { text: 'Hello across Vercel instances!' } });
    const chatOnB = await ws2.waitFor((m) => m.type === 'room:chat' && m.payload.text.includes('Vercel'));
    assert.equal(chatOnB.payload.username, 'HostAlice');

    // Revoke & regenerate invite
    const revRes = await apiJson(instanceA.baseUrl, `/api/rooms/${roomId}/invite/revoke`, {
      method: 'POST',
      token: p1.data.token,
    });
    assert.equal(revRes.status, 200);
    const eveJoinRevoked = await apiJson(instanceA.baseUrl, `/api/rooms/${roomId}/join`, {
      method: 'POST',
      token: p3.data.token,
      body: { inviteToken },
    });
    assert.equal(eveJoinRevoked.status, 403);

    await apiJson(instanceA.baseUrl, `/api/rooms/${roomId}/invite/regenerate`, {
      method: 'POST',
      token: p1.data.token,
    });

    // Admin enters private room directly (on Instance B) -> HostAlice (Instance A) gets ADMIN ENTRY notice + Host becomes Admin!
    const adminJoin = await apiJson(instanceB.baseUrl, `/api/rooms/${roomId}/join`, {
      method: 'POST',
      token: adminToken,
      body: { observe: true },
    });
    assert.equal(adminJoin.status, 200);
    assert.equal(adminJoin.data.room.hostSessionId, adminSessionId);

    const entryNotice = await ws1.waitFor((m) => m.type === 'room:staff_entry');
    assert.equal(entryNotice.payload.headline, 'ADMIN HAS ENTERED YOUR ROOM');

    // Admin kicks GuestBob from room -> GuestBob notified on Instance B and banned from rejoining
    const kickRes = await apiJson(instanceA.baseUrl, '/api/moderation/kick-room', {
      method: 'POST',
      token: adminToken,
      body: { targetSessionId: p2.data.session.sessionId, roomId },
    });
    assert.equal(kickRes.status, 200);
    const kickedEvt = await ws2.waitFor((m) => m.type === 'room:kicked');
    assert.equal(kickedEvt.payload.roomId, roomId);

    // Owner terminates room -> HostAlice & Admin notified via WS + subsequent join gets HTTP 410
    const termRes = await apiJson(instanceB.baseUrl, '/api/moderation/terminate-room', {
      method: 'POST',
      token: ownerToken,
      body: { roomId },
    });
    assert.equal(termRes.status, 200);
    const termEvt = await ws1.waitFor((m) => m.type === 'room:terminated');
    assert.equal(termEvt.payload.roomId, roomId);

    const rejoinTerminated = await apiJson(instanceA.baseUrl, `/api/rooms/${roomId}/join`, {
      method: 'POST',
      token: p3.data.token,
    });
    assert.equal(rejoinTerminated.status, 410);

    await Promise.all([ws1.close(), ws2.close(), wsAdmin.close()]);
    await Promise.all([
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p1.data.token }),
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p2.data.token }),
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p3.data.token }),
    ]);
  });

  it('5. Plays real-time cross-instance Chess & Tic Tac Toe and broadcasts global Victory events', async () => {
    const p1 = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'ChessWhite' },
    });
    const p2 = await apiJson(instanceB.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'ChessBlack' },
    });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 201);

    const ws1 = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(p1.data.token)}`);
    const ws2 = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(p2.data.token)}`);
    await Promise.all([
      ws1.waitFor((m) => m.type === 'ws:welcome'),
      ws2.waitFor((m) => m.type === 'ws:welcome'),
    ]);

    // Chess room
    const chessRoom = await apiJson(instanceA.baseUrl, '/api/rooms', {
      method: 'POST',
      token: p1.data.token,
      body: { gameId: 'chess', isPrivate: false },
    });
    const chessRoomId = chessRoom.data.room.roomId;
    await apiJson(instanceB.baseUrl, `/api/rooms/${chessRoomId}/join`, {
      method: 'POST',
      token: p2.data.token,
    });

    await ws2.waitFor((m) => m.type === 'chess:state' && m.payload.status === 'playing');

    // White plays e2 -> e4 on Instance A
    const idxBeforeMove = ws2.messages.length;
    ws1.send({ type: 'game:action', payload: { type: 'make_move', from: 'e2', to: 'e4' } });
    const afterE4 = await ws2.waitForNext(
      (m) => m.type === 'chess:state' && m.payload.turn === 'b',
      idxBeforeMove
    );
    assert.equal(afterE4.payload.lastMove.to, 'e4');

    // Black resigns on Instance B -> Global Victory broadcast reaches Instance A
    ws2.send({ type: 'game:action', payload: { type: 'resign' } });
    const chessWin = await ws1.waitFor((m) => m.type === 'platform:victory' && m.payload.gameId === 'chess');
    assert.equal(chessWin.payload.winnerUsername, 'ChessWhite');

    // Tic Tac Toe room
    const tttRoom = await apiJson(instanceA.baseUrl, '/api/rooms', {
      method: 'POST',
      token: p1.data.token,
      body: { gameId: 'tic-tac-toe', isPrivate: false },
    });
    const tttRoomId = tttRoom.data.room.roomId;
    await apiJson(instanceB.baseUrl, `/api/rooms/${tttRoomId}/join`, {
      method: 'POST',
      token: p2.data.token,
    });
    await ws1.waitFor((m) => m.type === 'ttt:state' && m.payload.status === 'playing');

    // X: 0, O: 3, X: 1, O: 4, X: 2 (X wins top row across Instance A & B)
    ws1.send({ type: 'game:action', payload: { type: 'make_move', index: 0 } });
    await ws2.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 1);
    ws2.send({ type: 'game:action', payload: { type: 'make_move', index: 3 } });
    await ws1.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 2);
    ws1.send({ type: 'game:action', payload: { type: 'make_move', index: 1 } });
    await ws2.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 3);
    ws2.send({ type: 'game:action', payload: { type: 'make_move', index: 4 } });
    await ws1.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 4);
    ws1.send({ type: 'game:action', payload: { type: 'make_move', index: 2 } });

    const tttWin = await ws2.waitFor((m) => m.type === 'platform:victory' && m.payload.gameId === 'tic-tac-toe');
    assert.equal(tttWin.payload.winnerUsername, 'ChessWhite');

    await Promise.all([ws1.close(), ws2.close()]);
    await Promise.all([
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p1.data.token }),
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p2.data.token }),
    ]);
  });

  it('6. Runs Snake IO distributed leader ticker and AWAIS WORLD Monopoly + deadline tick recovery across instances', async () => {
    const p1 = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'TycoonOne' },
    });
    const p2 = await apiJson(instanceB.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'TycoonTwo' },
    });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 201);

    const ws1 = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(p1.data.token)}`);
    const ws2 = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(p2.data.token)}`);
    await Promise.all([
      ws1.waitFor((m) => m.type === 'ws:welcome'),
      ws2.waitFor((m) => m.type === 'ws:welcome'),
    ]);

    // A) Snake IO cross-instance countdown + leader ticks + steering input
    const snakeRoom = await apiJson(instanceA.baseUrl, '/api/rooms', {
      method: 'POST',
      token: p1.data.token,
      body: { gameId: 'snake-arena', isPrivate: false },
    });
    const snakeId = snakeRoom.data.room.roomId;
    await apiJson(instanceB.baseUrl, `/api/rooms/${snakeId}/join`, {
      method: 'POST',
      token: p2.data.token,
    });
    ws1.send({ type: 'game:action', payload: { type: 'start_match' } });
    const playingSnake = await ws2.waitFor(
      (m) => m.type === 'snake:state' && m.payload.status === 'playing' && m.payload.tickCount >= 2,
      5000
    );
    assert.equal(playingSnake.payload.snakes.length, 2);

    // Steering from Instance B reaches leader on Instance A
    ws2.send({ type: 'game:action', payload: { type: 'steer_angle', angle: 0.75 } });
    const steered = await ws1.waitFor(
      (m) =>
        m.type === 'snake:state' &&
        m.payload.snakes.some((s: any) => s.username === 'TycoonTwo' && Math.abs(s.targetAngle - 0.75) < 0.01),
      2000
    );
    assert.ok(steered);
    ws1.send({ type: 'game:action', payload: { type: 'reset_match' } });
    await ws2.waitFor((m) => m.type === 'snake:state' && m.payload.status === 'waiting');

    // B) Monopoly (AWAIS WORLD) cross-instance start, roll, overdue deadline evaluation via /api/jobs/tick, and bankruptcy win
    const boardRoom = await apiJson(instanceA.baseUrl, '/api/rooms', {
      method: 'POST',
      token: p1.data.token,
      body: { gameId: 'awais-world', isPrivate: false },
    });
    const boardId = boardRoom.data.room.roomId;
    await apiJson(instanceB.baseUrl, `/api/rooms/${boardId}/join`, {
      method: 'POST',
      token: p2.data.token,
    });
    ws1.send({ type: 'game:action', payload: { type: 'start_game' } });
    await ws2.waitFor((m) => m.type === 'board:state' && m.payload.status === 'playing');

    // Roll dice on Instance A
    ws1.send({ type: 'game:action', payload: { type: 'roll_dice' } });
    await ws2.waitFor((m) => m.type === 'board:state' && m.payload.matchStats.totalRolls === 1);

    // Force turn deadline into past directly in Redis record & invoke /api/jobs/tick on Instance B to prove serverless timeout recovery!
    const stored = await sharedBus.rooms.get(boardId)!;
    const snap = JSON.parse(stored.engineSnapshot!);
    snap.turnDeadlineAt = Date.now() - 1000;
    stored.engineSnapshot = JSON.stringify(snap);

    const tickRes = await apiJson(instanceB.baseUrl, '/api/jobs/tick', { method: 'POST' });
    assert.equal(tickRes.status, 200);
    assert.ok(tickRes.data.evaluatedRooms >= 1);

    // Owner/player live config update propagation test
    const cfgRes = await apiJson(instanceA.baseUrl, '/api/owner/settings', {
      method: 'POST',
      token: ownerToken,
      body: { announcementBanner: 'Vercel Serverless Live!' },
    });
    assert.equal(cfgRes.status, 200);
    const cfgBroadcast = await ws2.waitFor(
      (m) => m.type === 'platform:config' && m.payload.announcementBanner === 'Vercel Serverless Live!'
    );
    assert.equal(cfgBroadcast.payload.announcementBanner, 'Vercel Serverless Live!');

    // Bankruptcy on active player triggers victory announcement across instances
    const afterTickSnap = JSON.parse(sharedBus.rooms.get(boardId)!.engineSnapshot!);
    const activeTurnSid = afterTickSnap.turnOrder[afterTickSnap.currentTurnIndex];
    const bankruptWs = activeTurnSid === p1.data.session.sessionId ? ws1 : ws2;
    const expectedWinner = activeTurnSid === p1.data.session.sessionId ? 'TycoonTwo' : 'TycoonOne';
    const listenerWs = activeTurnSid === p1.data.session.sessionId ? ws2 : ws1;

    bankruptWs.send({ type: 'game:action', payload: { type: 'declare_bankruptcy' } });
    const monoWin = await listenerWs.waitFor(
      (m) => m.type === 'platform:victory' && m.payload.gameId === 'awais-world'
    );
    assert.equal(monoWin.payload.winnerUsername, expectedWinner);

    await Promise.all([ws1.close(), ws2.close()]);
    await Promise.all([
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p1.data.token }),
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p2.data.token }),
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: ownerToken }),
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: adminToken }),
    ]);
  });

  it('7. Enforces shared per-IP rate limiting across instances and validates CRON_SECRET on /api/jobs/tick', async () => {
    const burstIp = '198.51.100.77';
    let hit429 = false;
    for (let i = 0; i < 22; i++) {
      const target = i % 2 === 0 ? instanceA.baseUrl : instanceB.baseUrl;
      const res = await apiJson(target, '/api/auth/enter-player', {
        method: 'POST',
        ip: burstIp,
        body: { username: '' }, // fast 400 validation after rate limiter runs
      });
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true);

    const prevSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'test-cron-secret-xyz';
    try {
      const unauth = await apiJson(instanceA.baseUrl, '/api/jobs/tick', { method: 'GET' });
      assert.equal(unauth.status, 401);

      const wrong = await apiJson(instanceB.baseUrl, '/api/jobs/tick', {
        method: 'POST',
        token: 'wrong-secret',
      });
      assert.equal(wrong.status, 401);

      const ok = await apiJson(instanceB.baseUrl, '/api/jobs/tick', {
        method: 'GET',
        token: 'test-cron-secret-xyz',
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.data.ok, true);
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
    }
  });

  it('8. Validates strict Vercel production environment variables and blocks silent memory/file fallbacks', async () => {
    const missing = validateProductionEnv({ VERCEL: '1' } as any);
    assert.equal(missing.valid, false);
    assert.ok(missing.errors.some((e) => e.includes('DATABASE_URL')));
    assert.ok(missing.errors.some((e) => e.includes('REDIS_URL')));
    assert.ok(missing.errors.some((e) => e.includes('SESSION_SECRET')));
    assert.ok(missing.errors.some((e) => e.includes('CRON_SECRET')));
    assert.ok(missing.errors.some((e) => e.includes('APP_URL')));

    const badFormats = validateProductionEnv({
      VERCEL: '1',
      DATABASE_URL: 'mysql://bad-host/db',
      REDIS_URL: 'http://not-redis.example',
      SESSION_SECRET: 'placeholder-changeme-secret-1234567890',
      CRON_SECRET: 'short',
      APP_URL: 'http://insecure.example.com',
    } as any);
    assert.equal(badFormats.valid, false);
    assert.equal(badFormats.errors.length, 5);

    const validEnv = {
      VERCEL: '1',
      DATABASE_URL: 'postgresql://user:pass@ep-cool-host.neon.tech/neondb?sslmode=require',
      REDIS_URL: 'rediss://default:secretpass@guided-redis.upstash.io:6379',
      SESSION_SECRET: 'a'.repeat(48),
      CRON_SECRET: 'b'.repeat(24),
      APP_URL: 'https://awais-world.vercel.app',
    } as any;
    assert.equal(validateProductionEnv(validEnv).valid, true);
    assert.doesNotThrow(() => assertProductionEnv(validEnv));

    const redacted = sanitizeErrorMessage(
      'Failed connecting to postgresql://admin:TopSecret123@db.example.com:5432/app and rediss://default:RedisPw99@cache.example.com:6379'
    );
    assert.equal(redacted.includes('TopSecret123'), false);
    assert.equal(redacted.includes('RedisPw99'), false);

    // Ensure createDistributedStore & ConfigStore refuse silent fallbacks when VERCEL=1
    const prevVercel = process.env.VERCEL;
    const prevRedis = process.env.REDIS_URL;
    const prevDb = process.env.DATABASE_URL;
    process.env.VERCEL = '1';
    delete process.env.REDIS_URL;
    delete process.env.DATABASE_URL;
    try {
      assert.throws(() => createDistributedStore(), /REDIS_URL is missing/i);
      const strictCfg = new ConfigStore();
      await assert.rejects(() => strictCfg.ensureReady(), /DATABASE_URL is missing/i);
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevRedis !== undefined) process.env.REDIS_URL = prevRedis;
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    }
  });

  it('9. Verifies /api/health, QStash current/next JWT verification, and distributed tick concurrency lock', async () => {
    const health = await apiJson(instanceA.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.storeMode, 'memory');

    const signQStash = (payloadObj: Record<string, any>, rawBody: string, secretKey: string) => {
      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const bodyHash = crypto.createHash('sha256').update(rawBody).digest('base64url');
      const payload = Buffer.from(
        JSON.stringify({ iss: 'Upstash', body: bodyHash, ...payloadObj })
      ).toString('base64url');
      const sig = crypto
        .createHmac('sha256', secretKey)
        .update(`${header}.${payload}`)
        .digest('base64url');
      return `${header}.${payload}.${sig}`;
    };

    const prevCurr = process.env.QSTASH_CURRENT_SIGNING_KEY;
    const prevNext = process.env.QSTASH_NEXT_SIGNING_KEY;
    const prevCron = process.env.CRON_SECRET;
    process.env.QSTASH_CURRENT_SIGNING_KEY = 'qstash-curr-key-123456';
    process.env.QSTASH_NEXT_SIGNING_KEY = 'qstash-next-key-789012';
    delete process.env.CRON_SECRET;

    try {
      const bodyStr = JSON.stringify({ roomId: 'AW0001' });
      const nowSec = Math.floor(Date.now() / 1000);

      const sigCurr = signQStash({ exp: nowSec + 120, nbf: nowSec - 10 }, bodyStr, 'qstash-curr-key-123456');
      const okCurr = await apiJson(instanceA.baseUrl, '/api/jobs/tick', {
        method: 'POST',
        headers: { 'Upstash-Signature': sigCurr },
        body: { roomId: 'AW0001' },
      });
      assert.equal(okCurr.status, 200);

      const sigNext = signQStash({ exp: nowSec + 120, nbf: nowSec - 10 }, bodyStr, 'qstash-next-key-789012');
      const okNext = await apiJson(instanceB.baseUrl, '/api/jobs/tick', {
        method: 'POST',
        headers: { 'Upstash-Signature': sigNext },
        body: { roomId: 'AW0001' },
      });
      assert.equal(okNext.status, 200);

      const sigExpired = signQStash({ exp: nowSec - 60, nbf: nowSec - 120 }, bodyStr, 'qstash-curr-key-123456');
      const badExp = await apiJson(instanceA.baseUrl, '/api/jobs/tick', {
        method: 'POST',
        headers: { 'Upstash-Signature': sigExpired },
        body: { roomId: 'AW0001' },
      });
      assert.equal(badExp.status, 401);

      const badBody = await apiJson(instanceA.baseUrl, '/api/jobs/tick', {
        method: 'POST',
        headers: { 'Upstash-Signature': sigCurr },
        body: { roomId: 'TAMPERED' },
      });
      assert.equal(badBody.status, 401);

      // Concurrent tick lock skips overlapping invocation cleanly
      await sharedBus.locks.set('jobs:tick', { ownerId: 'other-worker', expiresAt: Date.now() + 10_000 });
      const skipped = await apiJson(instanceA.baseUrl, '/api/jobs/tick', {
        method: 'POST',
        headers: { 'Upstash-Signature': sigCurr },
        body: { roomId: 'AW0001' },
      });
      assert.equal(skipped.status, 200);
      assert.equal(skipped.data.skipped, true);
      sharedBus.locks.delete('jobs:tick');
    } finally {
      if (prevCurr === undefined) delete process.env.QSTASH_CURRENT_SIGNING_KEY;
      else process.env.QSTASH_CURRENT_SIGNING_KEY = prevCurr;
      if (prevNext === undefined) delete process.env.QSTASH_NEXT_SIGNING_KEY;
      else process.env.QSTASH_NEXT_SIGNING_KEY = prevNext;
      if (prevCron !== undefined) process.env.CRON_SECRET = prevCron;
    }
  });

  it('10. Restores room membership on cross-instance WS reconnect & handles same-instance socket superseding without dropping room events', async () => {
    const p1 = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'ReconnectPro' },
    });
    const p2 = await apiJson(instanceB.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'PartnerTwo' },
    });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 201);

    const ws1 = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(p1.data.token)}`);
    const ws2 = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(p2.data.token)}`);
    await Promise.all([
      ws1.waitFor((m) => m.type === 'ws:welcome'),
      ws2.waitFor((m) => m.type === 'ws:welcome'),
    ]);

    const created = await apiJson(instanceA.baseUrl, '/api/rooms', {
      method: 'POST',
      token: p1.data.token,
      body: { gameId: 'tic-tac-toe', isPrivate: false },
    });
    const roomId = created.data.room.roomId;
    await apiJson(instanceB.baseUrl, `/api/rooms/${roomId}/join`, {
      method: 'POST',
      token: p2.data.token,
    });

    // Simulate same-instance socket replacement (second tab opens on Instance A for p1)
    const ws1Replacement = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(p1.data.token)}`);
    const welcomeRepl = await ws1Replacement.waitFor((m) => m.type === 'ws:welcome');
    assert.equal(welcomeRepl.payload.session.currentRoomId, roomId);
    await ws1Replacement.waitFor((m) => m.type === 'ttt:state' && m.payload.roomId === roomId);

    // Wait briefly so old ws1 close handler runs; replacement must STILL receive room broadcasts
    await new Promise((r) => setTimeout(r, 40));
    ws2.send({ type: 'room:chat', payload: { text: 'Still subscribed after tab switch!' } });
    const chatMsg = await ws1Replacement.waitFor(
      (m) => m.type === 'room:chat' && m.payload.text === 'Still subscribed after tab switch!'
    );
    assert.equal(chatMsg.payload.username, 'PartnerTwo');

    // Cross-instance WS reconnect (ws1Replacement closes -> reconnects to Instance B) recovers room + game state
    await ws1Replacement.close();
    const ws1OnB = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(p1.data.token)}`);
    const welcomeB = await ws1OnB.waitFor((m) => m.type === 'ws:welcome');
    assert.equal(welcomeB.payload.session.currentRoomId, roomId);
    const recoveredTtt = await ws1OnB.waitFor((m) => m.type === 'ttt:state' && m.payload.roomId === roomId);
    assert.equal(recoveredTtt.payload.roomId, roomId);

    await Promise.all([ws1.close(), ws1OnB.close(), ws2.close()]);
    await Promise.all([
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: p1.data.token }),
      apiJson(instanceB.baseUrl, '/api/auth/logout', { method: 'POST', token: p2.data.token }),
    ]);
  });

  it('11. Configures Neon PostgreSQL pooled endpoints safely and verifies live connection when DATABASE_URL is provided', async () => {
    const neonCfg = new ConfigStore({
      databaseUrl:
        'postgresql://neondb_owner:secret@ep-rough-frog-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require',
      allowLocalFileFallback: false,
    });
    assert.equal(neonCfg.isPostgresBacked(), true);
    assert.equal(neonCfg.isNeonDatabase(), true);
    await neonCfg.close();

    assert.throws(
      () =>
        new ConfigStore({
          databaseUrl: 'https://invalid-not-postgres.neon.tech',
          allowLocalFileFallback: false,
        }),
      /postgres:\/\//i
    );

    if (process.env.DATABASE_URL?.trim()) {
      const liveCfg = new ConfigStore({ allowLocalFileFallback: false });
      try {
        await liveCfg.ensureReady();
        await liveCfg.ping();
        const pub = await liveCfg.getPublicSettings(true);
        assert.ok(pub.globalPlayerLimit >= 2);
      } finally {
        await liveCfg.close();
      }
    }
  });

  it('12. Supports spaced Owner/Admin usernames, exposes ownerEnvManaged, and ignores empty-quote env placeholders', async () => {
    const spacedTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'awais-spaced-owner-'));
    const spacedCfgPath = path.join(spacedTmp, 'config.json');
    const spacedBus = new InMemorySharedBus();
    const prevOwnerUser = process.env.OWNER_USERNAME;
    const prevOwnerPass = process.env.OWNER_PASSWORD;
    process.env.OWNER_USERNAME = '""';
    process.env.OWNER_PASSWORD = '""';

    const spacedSrv = await startTestInstance('vercel-fn-spaced', spacedBus, spacedCfgPath);
    try {
      const statusBefore = await apiJson(spacedSrv.baseUrl, '/api/platform/status');
      assert.equal(statusBefore.status, 200);
      assert.equal(statusBefore.data.ownerConfigured, false);
      assert.equal(statusBefore.data.ownerEnvManaged, false);

      const claim = await apiJson(spacedSrv.baseUrl, '/api/auth/bootstrap-owner', {
        method: 'POST',
        body: { username: 'Syed Awais', password: 'OwnerPassword123!' },
      });
      assert.equal(claim.status, 201);
      assert.equal(claim.data.session.username, 'Syed Awais');
      assert.equal(claim.data.session.role, 'owner');

      await apiJson(spacedSrv.baseUrl, '/api/auth/logout', {
        method: 'POST',
        token: claim.data.token,
      });

      const login = await apiJson(spacedSrv.baseUrl, '/api/auth/login-staff', {
        method: 'POST',
        body: { portal: 'owner', username: 'syed awais', password: 'OwnerPassword123!' },
      });
      assert.equal(login.status, 200);
      assert.equal(login.data.session.username, 'Syed Awais');
      assert.equal(login.data.session.role, 'owner');

      const statusAfter = await apiJson(spacedSrv.baseUrl, '/api/platform/status');
      assert.equal(statusAfter.status, 200);
      assert.equal(statusAfter.data.ownerConfigured, true);
      assert.equal(statusAfter.data.ownerEnvManaged, false);
    } finally {
      if (prevOwnerUser === undefined) delete process.env.OWNER_USERNAME;
      else process.env.OWNER_USERNAME = prevOwnerUser;
      if (prevOwnerPass === undefined) delete process.env.OWNER_PASSWORD;
      else process.env.OWNER_PASSWORD = prevOwnerPass;
      await spacedSrv.close();
      fs.rmSync(spacedTmp, { recursive: true, force: true });
    }
  });

  it('13. Handles uninitialized Admin with 403, Vercel env-var Admin credentials (>24 chars/quotes), and HttpOnly cookie /api/auth/me persistence', async () => {
    const adminTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'awais-admin-login-'));
    const adminCfgPath = path.join(adminTmp, 'config.json');
    const adminBus = new InMemorySharedBus();
    const prevAdminUser = process.env.ADMIN_USERNAME;
    const prevAdminPass = process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_USERNAME;
    delete process.env.ADMIN_PASSWORD;

    const srv = await startTestInstance('vercel-fn-admin-check', adminBus, adminCfgPath);
    try {
      // Uninitialized Admin must return 403 setup message rather than misleading 401 Invalid credentials
      const uninitStatus = await apiJson(srv.baseUrl, '/api/platform/status');
      assert.equal(uninitStatus.status, 200);
      assert.equal(uninitStatus.data.adminConfigured, false);
      assert.equal(uninitStatus.data.adminEnvManaged, false);

      const uninitLogin = await apiJson(srv.baseUrl, '/api/auth/login-staff', {
        method: 'POST',
        body: { portal: 'admin', username: 'Anyone', password: 'SomePassword123!' },
      });
      assert.equal(uninitLogin.status, 403);
      assert.match(uninitLogin.data.error, /not initialized yet/i);

      // Vercel env-managed Admin credentials with quotes, CR/LF, and email-length (>24 char) username
      process.env.ADMIN_USERNAME = '"admin.moderator@awais-world.vercel.app"\r\n';
      process.env.ADMIN_PASSWORD = '"SuperStrongEnvAdminPass!99"\r\n';

      const envStatus = await apiJson(srv.baseUrl, '/api/platform/status');
      assert.equal(envStatus.status, 200);
      assert.equal(envStatus.data.adminConfigured, true);
      assert.equal(envStatus.data.adminEnvManaged, true);

      const envLoginRes = await fetch(`${srv.baseUrl}/api/auth/login-staff`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          portal: 'admin',
          username: 'Admin.Moderator@awais-world.vercel.app',
          password: 'SuperStrongEnvAdminPass!99',
        }),
      });
      assert.equal(envLoginRes.status, 200);
      const envLoginData = await envLoginRes.json();
      assert.equal(envLoginData.session.role, 'admin');
      assert.equal(envLoginData.session.username, 'admin.moderator@awais-world.vercel.app');

      // Extract HttpOnly session cookie and verify /api/auth/me restores Admin session without Bearer header
      const setCookie = envLoginRes.headers.get('set-cookie') || '';
      const cookiePair = setCookie.split(';')[0];
      assert.ok(cookiePair.includes('awais_session='));

      const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: {
          Cookie: cookiePair,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      assert.equal(meRes.status, 200);
      const meData = await meRes.json();
      assert.equal(meData.session.role, 'admin');
      assert.equal(meData.session.username, 'admin.moderator@awais-world.vercel.app');
    } finally {
      if (prevAdminUser === undefined) delete process.env.ADMIN_USERNAME;
      else process.env.ADMIN_USERNAME = prevAdminUser;
      if (prevAdminPass === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = prevAdminPass;
      await srv.close();
      fs.rmSync(adminTmp, { recursive: true, force: true });
    }
  });

  it("14. Broadcasts ADMINS WIN for Admin victories and KING'S WIN for Owner victories with winner username", async () => {
    const ownerRes = await apiJson(instanceA.baseUrl, '/api/auth/login-staff', {
      method: 'POST',
      body: { portal: 'owner', username: 'AwaisOwner', password: 'OwnerPassword123!' },
    });
    const adminRes = await apiJson(instanceB.baseUrl, '/api/auth/login-staff', {
      method: 'POST',
      body: { portal: 'admin', username: 'AwaisAdmin', password: 'AdminPassword123!' },
    });
    const playerRes = await apiJson(instanceA.baseUrl, '/api/auth/enter-player', {
      method: 'POST',
      ip: nextTestIp(),
      body: { username: 'ChallengerOne' },
    });
    assert.equal(ownerRes.status, 200);
    assert.equal(adminRes.status, 200);
    assert.equal(playerRes.status, 201);

    const wsOwner = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(ownerRes.data.token)}`);
    const wsAdmin = new WsClientHelper(`${instanceB.wsBaseUrl}?token=${encodeURIComponent(adminRes.data.token)}`);
    const wsPlayer = new WsClientHelper(`${instanceA.wsBaseUrl}?token=${encodeURIComponent(playerRes.data.token)}`);
    await Promise.all([
      wsOwner.waitFor((m) => m.type === 'ws:welcome'),
      wsAdmin.waitFor((m) => m.type === 'ws:welcome'),
      wsPlayer.waitFor((m) => m.type === 'ws:welcome'),
    ]);

    // Admin wins Tic Tac Toe -> ADMINS WIN
    const adminRoom = await apiJson(instanceB.baseUrl, '/api/rooms', {
      method: 'POST',
      token: adminRes.data.token,
      body: { gameId: 'tic-tac-toe', isPrivate: false },
    });
    assert.equal(adminRoom.status, 201);
    await apiJson(instanceA.baseUrl, `/api/rooms/${adminRoom.data.room.roomId}/join`, {
      method: 'POST',
      token: playerRes.data.token,
    });
    await wsAdmin.waitFor((m) => m.type === 'ttt:state' && m.payload.status === 'playing');

    wsAdmin.send({ type: 'game:action', payload: { type: 'make_move', index: 0 } });
    await wsPlayer.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 1);
    wsPlayer.send({ type: 'game:action', payload: { type: 'make_move', index: 3 } });
    await wsAdmin.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 2);
    wsAdmin.send({ type: 'game:action', payload: { type: 'make_move', index: 1 } });
    await wsPlayer.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 3);
    wsPlayer.send({ type: 'game:action', payload: { type: 'make_move', index: 4 } });
    await wsAdmin.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 4);
    wsAdmin.send({ type: 'game:action', payload: { type: 'make_move', index: 2 } });

    const adminVictory = await wsPlayer.waitFor(
      (m) => m.type === 'platform:victory' && m.payload.winnerUsername === 'AwaisAdmin'
    );
    assert.equal(adminVictory.payload.title, 'ADMINS WIN');
    assert.equal(adminVictory.payload.winnerUsername, 'AwaisAdmin');

    await apiJson(instanceB.baseUrl, '/api/rooms/leave', { method: 'POST', token: adminRes.data.token });
    await apiJson(instanceA.baseUrl, '/api/rooms/leave', { method: 'POST', token: playerRes.data.token });

    // Owner wins Tic Tac Toe -> KING'S WIN
    const ownerRoom = await apiJson(instanceA.baseUrl, '/api/rooms', {
      method: 'POST',
      token: ownerRes.data.token,
      body: { gameId: 'tic-tac-toe', isPrivate: false },
    });
    assert.equal(ownerRoom.status, 201);
    await apiJson(instanceA.baseUrl, `/api/rooms/${ownerRoom.data.room.roomId}/join`, {
      method: 'POST',
      token: playerRes.data.token,
    });
    await wsOwner.waitFor((m) => m.type === 'ttt:state' && m.payload.status === 'playing');

    const idxBeforeOwnerMatch = wsPlayer.messages.length;
    wsOwner.send({ type: 'game:action', payload: { type: 'make_move', index: 0 } });
    await wsPlayer.waitForNext((m) => m.type === 'ttt:state' && m.payload.moveCount === 1, idxBeforeOwnerMatch);
    wsPlayer.send({ type: 'game:action', payload: { type: 'make_move', index: 3 } });
    await wsOwner.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 2 && m.payload.roomId === ownerRoom.data.room.roomId);
    wsOwner.send({ type: 'game:action', payload: { type: 'make_move', index: 1 } });
    await wsPlayer.waitForNext((m) => m.type === 'ttt:state' && m.payload.moveCount === 3, idxBeforeOwnerMatch);
    wsPlayer.send({ type: 'game:action', payload: { type: 'make_move', index: 4 } });
    await wsOwner.waitFor((m) => m.type === 'ttt:state' && m.payload.moveCount === 4 && m.payload.roomId === ownerRoom.data.room.roomId);
    wsOwner.send({ type: 'game:action', payload: { type: 'make_move', index: 2 } });

    const ownerVictory = await wsPlayer.waitForNext(
      (m) => m.type === 'platform:victory' && m.payload.winnerUsername === 'AwaisOwner',
      idxBeforeOwnerMatch
    );
    assert.equal(ownerVictory.payload.title, "KING'S WIN");
    assert.equal(ownerVictory.payload.winnerUsername, 'AwaisOwner');

    await Promise.all([wsOwner.close(), wsAdmin.close(), wsPlayer.close()]);
    await Promise.all([
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: ownerRes.data.token }),
      apiJson(instanceB.baseUrl, '/api/auth/logout', { method: 'POST', token: adminRes.data.token }),
      apiJson(instanceA.baseUrl, '/api/auth/logout', { method: 'POST', token: playerRes.data.token }),
    ]);
  });
});
