import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import { RoomSummary } from '../src/shared/types';
import { parseCookies, SESSION_COOKIE_NAME } from './app';
import { StoredRoomRecord, StoredSessionRecord } from './redisStore';
import { PlatformRuntime } from './runtime';

export function isOriginAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients (e.g. integration tests / CLI) do not send Origin

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (requestHost && originHost === requestHost) return true;

    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      const appHost = new URL(appUrl).host.toLowerCase();
      if (originHost === appHost) return true;
    }

    const vercelUrl = process.env.VERCEL_URL?.trim();
    if (vercelUrl) {
      const vercelHost = vercelUrl.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
      if (vercelHost && originHost === vercelHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function attachWebSocketServer(wss: WebSocketServer, runtime: PlatformRuntime) {
  let globalSubPromise: Promise<void> | null = null;
  let globalUnsub: (() => Promise<void>) | null = null;
  const sessionRoles = new Map<string, StoredSessionRecord['role']>();
  const sessionRooms = new Map<string, string | null>();

  const ensureGlobalSubscription = async () => {
    if (!globalSubPromise) {
      globalSubPromise = (async () => {
        await runtime.ensureReady();

        runtime.roomManager.setLocalRoomEnvelopeHandler((roomId, envelope) => {
          const members = runtime.roomManager.getLocalMembersInRoom(roomId);
          if (members.size === 0) return;

          if (envelope?.type === 'room:summary_sync' && envelope.roomRecord) {
            const rec = envelope.roomRecord as StoredRoomRecord;
            const sessSnap = Array.isArray(envelope.sessionsSnapshot)
              ? (envelope.sessionsSnapshot as StoredSessionRecord[])
              : [];
            const sessionsMap = new Map(sessSnap.map((s) => [s.sessionId, s]));

            for (const sid of Array.from(members)) {
              const viewer = sessionsMap.get(sid) || null;
              const summary = runtime.roomManager.toSummary(rec, sessionsMap, viewer);
              runtime.sessionManager.sendDirectToLocalSocket(sid, {
                type: 'room:updated',
                eventId: envelope.eventId,
                seq: envelope.seq,
                payload: summary,
              });
            }
            return;
          }

          for (const sid of Array.from(members)) {
            runtime.sessionManager.sendDirectToLocalSocket(sid, envelope);
          }
        });

        globalUnsub = await runtime.store.subscribe('awais:global', async (envelope) => {
          if (envelope?.type === 'platform:config') {
            runtime.configStore.invalidateCache();
          }

          if (envelope?.type === 'platform:rooms_sync') {
            const allSummaries = (envelope.payload || []) as RoomSummary[];
            const publicSummaries = allSummaries.filter((r) => !r.isPrivate);
            for (const { sessionId } of runtime.sessionManager.getAllLocalSockets()) {
              const role = sessionRoles.get(sessionId);
              const payload = role === 'owner' || role === 'admin' ? allSummaries : publicSummaries;
              runtime.sessionManager.sendDirectToLocalSocket(sessionId, {
                type: 'platform:rooms',
                eventId: envelope.eventId,
                seq: envelope.seq,
                payload,
              });
            }
            return;
          }

          for (const { sessionId } of runtime.sessionManager.getAllLocalSockets()) {
            runtime.sessionManager.sendDirectToLocalSocket(sessionId, envelope);
          }
        });
      })().catch((err) => {
        globalSubPromise = null;
        throw err;
      });
    }
    await globalSubPromise;
  };

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage) => {
    try {
      if (!isOriginAllowed(req)) {
        ws.close(4003, 'Origin not allowed');
        return;
      }

      await ensureGlobalSubscription();

      const reqUrl = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
      const queryToken = reqUrl.searchParams.get('token');
      const cookieToken = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME] || null;
      const token = queryToken || cookieToken;
      const session = await runtime.sessionManager.getSessionByToken(token);

      if (!session) {
        ws.close(4001, 'Unauthorized WebSocket session');
        return;
      }

      sessionRoles.set(session.sessionId, session.role);
      sessionRooms.set(session.sessionId, session.currentRoomId);

      const connNonce = crypto.randomUUID();
      await runtime.sessionManager.attachSocket(
        session.sessionId,
        ws,
        (envelope) => {
          if (!envelope || typeof envelope !== 'object') return;

          if (envelope.type === 'session:supersede') {
            if (
              envelope.payload?.instanceId !== runtime.instanceId ||
              envelope.payload?.nonce !== connNonce
            ) {
              runtime.sessionManager.closeLocalSocket(
                session.sessionId,
                4001,
                'Superseded by newer tab connection',
                connNonce
              );
            }
            return;
          }

          if (envelope.type === 'session:terminated') {
            runtime.sessionManager.sendDirectToLocalSocket(session.sessionId, envelope);
            runtime.sessionManager.closeLocalSocket(
              session.sessionId,
              4000,
              envelope.payload?.reason || 'Session terminated'
            );
            return;
          }

          if (envelope.type === 'room:joined_sync' && envelope.payload?.room) {
            const room = envelope.payload.room as RoomSummary;
            const prevRoomId = sessionRooms.get(session.sessionId);
            if (prevRoomId && prevRoomId !== room.roomId) {
              void runtime.roomManager.releaseRoomMember(prevRoomId, session.sessionId);
            }
            sessionRooms.set(session.sessionId, room.roomId);
            void runtime.roomManager
              .ensureRoomSubscription(room.roomId, session.sessionId)
              .then(() => {
                runtime.sessionManager.sendDirectToLocalSocket(session.sessionId, {
                  type: 'room:updated',
                  eventId: envelope.eventId,
                  payload: room,
                });
                if (envelope.payload.gameState) {
                  runtime.sessionManager.sendDirectToLocalSocket(session.sessionId, {
                    type: envelope.payload.gameState.type,
                    payload: envelope.payload.gameState.state,
                  });
                }
              });
            return;
          }

          if (envelope.type === 'room:left_sync') {
            const oldRoomId = envelope.payload?.roomId || sessionRooms.get(session.sessionId);
            if (oldRoomId) {
              void runtime.roomManager.releaseRoomMember(oldRoomId, session.sessionId);
            }
            sessionRooms.set(session.sessionId, null);
            return;
          }

          if (envelope.type === 'room:kicked' || envelope.type === 'room:terminated') {
            const oldRoomId = envelope.payload?.roomId || sessionRooms.get(session.sessionId);
            if (oldRoomId) {
              void runtime.roomManager.releaseRoomMember(oldRoomId, session.sessionId);
            }
            sessionRooms.set(session.sessionId, null);
            runtime.sessionManager.sendDirectToLocalSocket(session.sessionId, envelope);
            return;
          }

          runtime.sessionManager.sendDirectToLocalSocket(session.sessionId, envelope);
        },
        connNonce
      );

      // Re-fetch session after attachSocket & reconcile any stale room pointer
      let freshSession = (await runtime.sessionManager.getSessionById(session.sessionId)) || session;
      const activeRoom = freshSession.currentRoomId
        ? await runtime.roomManager.getRoomById(freshSession.currentRoomId)
        : null;
      if (freshSession.currentRoomId && !activeRoom) {
        freshSession =
          (await runtime.sessionManager.patchSession(freshSession.sessionId, {
            currentRoomId: null,
            currentGameId: null,
          })) || { ...freshSession, currentRoomId: null, currentGameId: null };
        sessionRooms.set(freshSession.sessionId, null);
      }

      const [visibleRooms, activeUsers, pubSettings, isFull, players] = await Promise.all([
        runtime.roomManager.getVisibleRoomsForSession(freshSession),
        runtime.sessionManager.getActiveCount(),
        runtime.configStore.getPublicSettings(),
        runtime.sessionManager.isPlatformFull(),
        runtime.sessionManager.getAllPublicSessions(),
      ]);

      runtime.sessionManager.sendDirectToLocalSocket(freshSession.sessionId, {
        type: 'ws:welcome',
        payload: {
          session: runtime.sessionManager.toPublicSession(freshSession),
          activeUsers,
          globalLimit: pubSettings.globalPlayerLimit,
          isFull,
          players,
          rooms: visibleRooms,
          config: pubSettings,
        },
      });

      if (activeRoom) {
        sessionRooms.set(freshSession.sessionId, activeRoom.roomId);
        await runtime.roomManager.ensureRoomSubscription(
          activeRoom.roomId,
          freshSession.sessionId,
          activeRoom
        );
        const view = await runtime.roomManager.getRoomViewForSession(activeRoom, freshSession);
        runtime.sessionManager.sendDirectToLocalSocket(freshSession.sessionId, {
          type: 'room:updated',
          payload: view.room,
        });
        if (view.gameState) {
          runtime.sessionManager.sendDirectToLocalSocket(freshSession.sessionId, {
            type: view.gameState.type,
            payload: view.gameState.state,
          });
        }
      }

      ws.on('message', async (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          const latest = await runtime.sessionManager.patchSession(freshSession.sessionId, {
            lastSeen: Date.now(),
          });
          const active = latest || freshSession;

          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
            return;
          }

          if (msg.type === 'game:action') {
            await runtime.roomManager.handleGameAction(active, msg.payload || {});
            return;
          }

          if (msg.type === 'room:chat') {
            await runtime.roomManager.handleRoomChat(active, String(msg.payload?.text || ''));
            return;
          }

          if (msg.type === 'platform:victory' || msg.type === 'victory:claim') {
            runtime.sessionManager.sendDirectToLocalSocket(active.sessionId, {
              type: 'ws:error',
              payload: {
                message: 'Forbidden: victory events are determined exclusively by the server.',
              },
            });
          }
        } catch (err: any) {
          runtime.sessionManager.sendDirectToLocalSocket(freshSession.sessionId, {
            type: 'ws:error',
            payload: { message: err?.message || 'Action rejected by server.' },
          });
        }
      });

      ws.on('close', () => {
        if (runtime.sessionManager.isActiveLocalSocket(freshSession.sessionId, ws, connNonce)) {
          const rId = sessionRooms.get(freshSession.sessionId);
          if (rId) {
            void runtime.roomManager.releaseRoomMember(rId, freshSession.sessionId);
          }
          sessionRoles.delete(freshSession.sessionId);
          sessionRooms.delete(freshSession.sessionId);
        }
        void runtime.sessionManager.detachSocket(freshSession.sessionId, ws, connNonce);
      });
    } catch (err) {
      console.error('[WS connection error]', err);
      try {
        ws.close(1011, 'Server error');
      } catch {
        // ignore
      }
    }
  });

  return {
    close: async () => {
      if (globalUnsub) {
        await globalUnsub().catch(() => {});
        globalUnsub = null;
      }
    },
  };
}
