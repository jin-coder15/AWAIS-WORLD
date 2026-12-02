import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import { GAME_CATALOG } from '../src/shared/awaisBoardData';
import { GameId } from '../src/shared/types';
import { isStrictProductionRuntime, sanitizeErrorMessage } from './env';
import { ActiveSession } from './sessionManager';
import { RoomAccessError } from './roomManager';
import { PlatformRuntime } from './runtime';

export const SESSION_COOKIE_NAME = 'awais_session';

export interface AuthedRequest extends Request {
  session?: ActiveSession;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function isRequestHttps(req: Request): boolean {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || fwdProto === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const https = isRequestHttps(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isRequestHttps(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractToken(req: Request): { token: string | null; viaCookie: boolean } {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return { token: header.slice(7).trim(), viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function verifyCookieCsrf(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!origin || !host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

function base64UrlDecode(input: string): Buffer {
  const norm = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, 'base64');
}

function verifyQStashJwt(signatureHeader: string, rawBody: string, key: string): boolean {
  try {
    const parts = signatureHeader.split('.');
    if (parts.length !== 3) return false;
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    if (header?.alg !== 'HS256') return false;

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto.createHmac('sha256', key).update(signingInput).digest();
    const actualSig = base64UrlDecode(sigB64);
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      return false;
    }

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp < nowSec) return false;
    if (typeof payload.nbf === 'number' && payload.nbf > nowSec) return false;
    if (payload.iss && payload.iss !== 'Upstash') return false;

    if (typeof payload.body === 'string' && payload.body.length > 0) {
      const digest = crypto.createHash('sha256').update(rawBody);
      const bodyHashUrl = digest.digest('base64url');
      const bodyHashStd = crypto.createHash('sha256').update(rawBody).digest('base64');
      if (payload.body !== bodyHashUrl && payload.body !== bodyHashStd) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function asyncRoute(fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void>) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function createApp(runtime: PlatformRuntime) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '64kb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Ensure Postgres & Redis stores are ready before handling API routes
  app.use(
    '/api',
    asyncRoute(async (_req, _res, next) => {
      await runtime.ensureReady();
      next();
    })
  );

  const rateLimit = (maxHits: number, windowMs: number) =>
    asyncRoute(async (req, res, next) => {
      const fwdFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const clientIp = fwdFor || req.ip || 'unknown';
      const key = `${clientIp}:${req.path}`;
      const result = await runtime.store.checkRateLimit(key, maxHits, windowMs);
      if (!result.allowed) {
        res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
        return;
      }
      next();
    });

  const requireAuth = asyncRoute(async (req, res, next) => {
    const { token, viaCookie } = extractToken(req);
    const session = await runtime.sessionManager.getSessionByToken(token);
    if (!session) {
      if (viaCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }
    if (
      viaCookie &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !verifyCookieCsrf(req)
    ) {
      res.status(403).json({ error: 'Forbidden: cross-origin mutation blocked.' });
      return;
    }
    req.session = session;
    next();
  });

  const requireRole = (...roles: ActiveSession['role'][]) => {
    return (req: AuthedRequest, res: Response, next: NextFunction) => {
      if (!req.session || !roles.includes(req.session.role)) {
        res.status(403).json({ error: 'Forbidden: insufficient permissions.' });
        return;
      }
      next();
    };
  };

  // ==========================================
  // HEALTH & DISTRIBUTED TICK JOB
  // ==========================================
  app.get(
    '/api/health',
    asyncRoute(async (_req, res) => {
      await Promise.all([runtime.store.ping(), runtime.configStore.ping()]);
      res.json({
        ok: true,
        storeMode: runtime.store.mode,
        dbMode: runtime.configStore.isPostgresBacked() ? 'postgres' : 'local-file',
        dbProvider: runtime.configStore.isPostgresBacked()
          ? runtime.configStore.isNeonDatabase()
            ? 'neon-postgres'
            : 'postgres'
          : 'local-file',
      });
    })
  );

  const handleJobsTick = asyncRoute(async (req: any, res) => {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const qstashCurr = process.env.QSTASH_CURRENT_SIGNING_KEY?.trim();
    const qstashNext = process.env.QSTASH_NEXT_SIGNING_KEY?.trim();

    let authorized = false;
    const authHeader = req.headers.authorization;
    if (cronSecret && typeof authHeader === 'string') {
      const prefix = 'Bearer ';
      if (authHeader.startsWith(prefix)) {
        const provided = Buffer.from(authHeader.slice(prefix.length), 'utf8');
        const expected = Buffer.from(cronSecret, 'utf8');
        if (provided.length === expected.length && crypto.timingSafeEqual(provided, expected)) {
          authorized = true;
        }
      }
    }

    const upstashSig = req.headers['upstash-signature'];
    if (!authorized && typeof upstashSig === 'string' && (qstashCurr || qstashNext)) {
      const rawBody = typeof req.rawBody === 'string' ? req.rawBody : '';
      if (
        (qstashCurr && verifyQStashJwt(upstashSig, rawBody, qstashCurr)) ||
        (qstashNext && verifyQStashJwt(upstashSig, rawBody, qstashNext))
      ) {
        authorized = true;
      }
    }

    // Allow unauthenticated invocation ONLY in local non-production dev when no secrets are configured
    if (
      !authorized &&
      !cronSecret &&
      !qstashCurr &&
      !qstashNext &&
      process.env.NODE_ENV !== 'production' &&
      !isStrictProductionRuntime()
    ) {
      authorized = true;
    }

    if (!authorized) {
      res.status(401).json({ error: 'Unauthorized job trigger.' });
      return;
    }

    const summary = await runtime.roomManager.runBackgroundTick();
    res.json({ ok: true, ...summary });
  });

  app.post('/api/jobs/tick', handleJobsTick);
  app.get('/api/jobs/tick', handleJobsTick);

  // ==========================================
  // PUBLIC STATUS
  // ==========================================
  app.get(
    '/api/platform/status',
    asyncRoute(async (_req, res) => {
      const [pub, activeUsers, isFull, normalPlayerCount, maxNormalPlayers] = await Promise.all([
        runtime.configStore.getPublicSettings(true),
        runtime.sessionManager.getActiveCount(),
        runtime.sessionManager.isPlatformFull(),
        runtime.sessionManager.getNormalPlayerCount(),
        runtime.sessionManager.getMaxNormalPlayers(),
      ]);

      res.json({
        activeUsers,
        globalLimit: pub.globalPlayerLimit,
        isFull,
        normalPlayerCount,
        maxNormalPlayers,
        ownerConfigured: pub.ownerConfigured,
        adminConfigured: pub.adminConfigured,
        ownerEnvManaged: pub.ownerEnvManaged,
        adminEnvManaged: pub.adminEnvManaged,
        maintenanceMode: pub.maintenanceMode,
        allowPrivateRooms: pub.allowPrivateRooms,
        announcementBanner: pub.announcementBanner,
        gameAvailability: pub.gameAvailability,
      });
    })
  );

  // ==========================================
  // CENTRALIZED AUTHENTICATION & ENTRANCE PATHS
  // ==========================================
  app.post(
    '/api/auth/enter-player',
    rateLimit(20, 60_000),
    asyncRoute(async (req, res) => {
      try {
        const { username, avatarId } = req.body || {};
        if (typeof username !== 'string') {
          res.status(400).json({ error: 'Username is required.' });
          return;
        }
        if ((await runtime.configStore.getPublicSettings()).maintenanceMode) {
          res.status(503).json({ error: 'AWAIS WORLD is currently in maintenance mode. Staff access only.' });
          return;
        }
        const { session, token } = await runtime.sessionManager.createSession({
          username,
          role: 'player',
          avatarId: typeof avatarId === 'string' ? avatarId : undefined,
        });
        setSessionCookie(req, res, token);
        res.status(201).json({
          token,
          session: runtime.sessionManager.toPublicSession(session),
        });
      } catch (err: any) {
        const msg = err?.message || 'Unable to enter platform.';
        const status = msg.includes('currently full') ? 429 : 400;
        res.status(status).json({ error: msg });
      }
    })
  );

  app.post(
    '/api/auth/bootstrap-owner',
    rateLimit(10, 60_000),
    asyncRoute(async (req, res) => {
      try {
        const { username, password } = req.body || {};
        if (typeof username !== 'string' || typeof password !== 'string') {
          res.status(400).json({ error: 'Username and password are required.' });
          return;
        }
        const claimed = await runtime.configStore.claimOwnerAccount(username, password);
        const { session, token } = await runtime.sessionManager.createSession({
          username: claimed.username,
          role: 'owner',
        });
        setSessionCookie(req, res, token);
        res.status(201).json({
          token,
          session: runtime.sessionManager.toPublicSession(session),
        });
      } catch (err: any) {
        const msg = err?.message || 'Unable to claim Owner account.';
        const status = msg.includes('currently full') ? 429 : 400;
        res.status(status).json({ error: msg });
      }
    })
  );

  app.post(
    '/api/auth/login-staff',
    rateLimit(12, 60_000),
    asyncRoute(async (req, res) => {
      try {
        const { portal, username, password } = req.body || {};
        if (
          (portal !== 'admin' && portal !== 'owner') ||
          typeof username !== 'string' ||
          typeof password !== 'string'
        ) {
          res.status(400).json({ error: 'Valid portal, username, and password are required.' });
          return;
        }

        if (portal === 'owner') {
          if (!(await runtime.configStore.isOwnerConfigured(true))) {
            res.status(403).json({
              error: 'Owner account is not initialized yet. Please claim the Owner account first.',
            });
            return;
          }
          const verifiedOwner = await runtime.configStore.verifyOwnerCredentials(username, password);
          if (verifiedOwner) {
            const { session, token } = await runtime.sessionManager.createSession({
              username: verifiedOwner,
              role: 'owner',
            });
            setSessionCookie(req, res, token);
            res.json({
              token,
              session: runtime.sessionManager.toPublicSession(session),
            });
            return;
          }
        }

        if (portal === 'admin') {
          if (!(await runtime.configStore.isAdminConfigured(true))) {
            res.status(403).json({
              error:
                'Admin account is not initialized yet. Ask the Owner to configure Admin credentials in the Owner Dashboard (or set ADMIN_USERNAME and ADMIN_PASSWORD in Vercel Environment Variables).',
            });
            return;
          }
          const verifiedAdmin = await runtime.configStore.verifyAdminCredentials(username, password);
          if (verifiedAdmin) {
            const { session, token } = await runtime.sessionManager.createSession({
              username: verifiedAdmin,
              role: 'admin',
            });
            setSessionCookie(req, res, token);
            res.json({
              token,
              session: runtime.sessionManager.toPublicSession(session),
            });
            return;
          }
        }

        res.status(401).json({ error: 'Invalid credentials.' });
      } catch (err: any) {
        const msg = err?.message || 'Authentication failed.';
        const status = msg.includes('currently full') ? 429 : 400;
        res.status(status).json({ error: msg });
      }
    })
  );

  app.post(
    '/api/auth/login-owner',
    rateLimit(12, 60_000),
    asyncRoute(async (req, res) => {
      try {
        const { username, password } = req.body || {};
        if (typeof username !== 'string' || typeof password !== 'string') {
          res.status(400).json({ error: 'Username and password are required.' });
          return;
        }
        if (!(await runtime.configStore.isOwnerConfigured(true))) {
          res.status(403).json({
            error: 'Owner account is not initialized yet. Please claim the Owner account first.',
          });
          return;
        }
        const verifiedUsername = await runtime.configStore.verifyOwnerCredentials(username, password);
        if (!verifiedUsername) {
          res.status(401).json({ error: 'Invalid credentials.' });
          return;
        }
        const { session, token } = await runtime.sessionManager.createSession({
          username: verifiedUsername,
          role: 'owner',
        });
        setSessionCookie(req, res, token);
        res.json({
          token,
          session: runtime.sessionManager.toPublicSession(session),
        });
      } catch (err: any) {
        const msg = err?.message || 'Owner login failed.';
        const status = msg.includes('currently full') ? 429 : 400;
        res.status(status).json({ error: msg });
      }
    })
  );

  app.post(
    '/api/auth/login-admin',
    rateLimit(12, 60_000),
    asyncRoute(async (req, res) => {
      try {
        const { username, password } = req.body || {};
        if (typeof username !== 'string' || typeof password !== 'string') {
          res.status(400).json({ error: 'Username and password are required.' });
          return;
        }
        if (!(await runtime.configStore.isAdminConfigured(true))) {
          res.status(403).json({
            error:
              'Admin account is not initialized yet. Ask the Owner to configure Admin credentials in the Owner Dashboard (or set ADMIN_USERNAME and ADMIN_PASSWORD in Vercel Environment Variables).',
          });
          return;
        }
        const verifiedUsername = await runtime.configStore.verifyAdminCredentials(username, password);
        if (!verifiedUsername) {
          res.status(401).json({ error: 'Invalid credentials.' });
          return;
        }
        const { session, token } = await runtime.sessionManager.createSession({
          username: verifiedUsername,
          role: 'admin',
        });
        setSessionCookie(req, res, token);
        res.json({
          token,
          session: runtime.sessionManager.toPublicSession(session),
        });
      } catch (err: any) {
        const msg = err?.message || 'Admin login failed.';
        const status = msg.includes('currently full') ? 429 : 400;
        res.status(status).json({ error: msg });
      }
    })
  );

  app.post(
    '/api/auth/logout',
    requireAuth,
    asyncRoute(async (req, res) => {
      const s = req.session!;
      if (s.currentRoomId) await runtime.roomManager.leaveRoom(s);
      await runtime.sessionManager.terminateSession(s.sessionId, 'Logged out cleanly.');
      clearSessionCookie(req, res);
      res.json({ ok: true });
    })
  );

  app.get(
    '/api/auth/me',
    requireAuth,
    asyncRoute(async (req, res) => {
      let s = req.session!;
      const room = s.currentRoomId ? await runtime.roomManager.getRoomById(s.currentRoomId) : null;
      if (s.currentRoomId && !room) {
        s =
          (await runtime.sessionManager.patchSession(s.sessionId, {
            currentRoomId: null,
            currentGameId: null,
          })) || { ...s, currentRoomId: null, currentGameId: null };
      }
      const view = room ? await runtime.roomManager.getRoomViewForSession(room, s) : null;
      res.json({
        session: runtime.sessionManager.toPublicSession(s),
        currentRoom: view ? view.room : null,
        gameState: view ? view.gameState : null,
      });
    })
  );

  // ==========================================
  // LOBBY & ROOMS
  // ==========================================
  app.get(
    '/api/lobby',
    requireAuth,
    asyncRoute(async (req, res) => {
      const s = req.session!;
      const [rooms, players, globalLimit, activeUsers] = await Promise.all([
        runtime.roomManager.getVisibleRoomsForSession(s),
        runtime.sessionManager.getAllPublicSessions(),
        runtime.configStore.getGlobalLimit(),
        runtime.sessionManager.getActiveCount(),
      ]);

      res.json({
        players,
        rooms,
        games: GAME_CATALOG,
        globalLimit,
        activeUsers,
      });
    })
  );

  app.get(
    '/api/rooms/current',
    requireAuth,
    asyncRoute(async (req, res) => {
      let s = req.session!;
      const room = s.currentRoomId ? await runtime.roomManager.getRoomById(s.currentRoomId) : null;
      if (s.currentRoomId && !room) {
        s =
          (await runtime.sessionManager.patchSession(s.sessionId, {
            currentRoomId: null,
            currentGameId: null,
          })) || { ...s, currentRoomId: null, currentGameId: null };
      }
      const view = room ? await runtime.roomManager.getRoomViewForSession(room, s) : null;
      res.json({
        room: view ? view.room : null,
        gameState: view ? view.gameState : null,
      });
    })
  );

  app.post(
    '/api/rooms',
    requireAuth,
    asyncRoute(async (req, res) => {
      try {
        const { gameId, isPrivate, maxPlayers, inviteTtlMs } = req.body || {};
        const room = await runtime.roomManager.createRoom(req.session!, {
          gameId: gameId as GameId,
          isPrivate: Boolean(isPrivate),
          maxPlayers: maxPlayers ? Number(maxPlayers) : undefined,
          inviteTtlMs: typeof inviteTtlMs === 'number' ? inviteTtlMs : undefined,
        });
        const view = await runtime.roomManager.getRoomViewForSession(room, req.session!);
        res.status(201).json({
          room: view.room,
          gameState: view.gameState,
        });
      } catch (err: any) {
        const code = err instanceof RoomAccessError ? err.statusCode : 400;
        res.status(code).json({ error: err?.message || 'Failed to create room.' });
      }
    })
  );

  app.post(
    '/api/rooms/:roomId/join',
    requireAuth,
    asyncRoute(async (req, res) => {
      try {
        const roomId = String(req.params.roomId || '');
        const inviteToken =
          typeof req.body?.inviteToken === 'string'
            ? req.body.inviteToken
            : typeof req.query?.invite === 'string'
            ? String(req.query.invite)
            : undefined;
        const observe = Boolean(req.body?.observe);
        const room = await runtime.roomManager.joinRoom(req.session!, roomId, inviteToken, { observe });
        const view = await runtime.roomManager.getRoomViewForSession(room, req.session!);
        res.json({
          room: view.room,
          gameState: view.gameState,
        });
      } catch (err: any) {
        const code = err instanceof RoomAccessError ? err.statusCode : 400;
        res.status(code).json({ error: err?.message || 'Failed to join room.' });
      }
    })
  );

  app.post(
    '/api/rooms/:roomId/invite/revoke',
    requireAuth,
    asyncRoute(async (req, res) => {
      try {
        const room = await runtime.roomManager.revokeInvite(
          req.session!,
          String(req.params.roomId || '')
        );
        const view = await runtime.roomManager.getRoomViewForSession(room, req.session!);
        res.json({ room: view.room });
      } catch (err: any) {
        const code = err instanceof RoomAccessError ? err.statusCode : 400;
        res.status(code).json({ error: err?.message || 'Failed to revoke invite.' });
      }
    })
  );

  app.post(
    '/api/rooms/:roomId/invite/regenerate',
    requireAuth,
    asyncRoute(async (req, res) => {
      try {
        const ttlMs = typeof req.body?.inviteTtlMs === 'number' ? req.body.inviteTtlMs : undefined;
        const room = await runtime.roomManager.regenerateInvite(
          req.session!,
          String(req.params.roomId || ''),
          ttlMs
        );
        const view = await runtime.roomManager.getRoomViewForSession(room, req.session!);
        res.json({ room: view.room });
      } catch (err: any) {
        const code = err instanceof RoomAccessError ? err.statusCode : 400;
        res.status(code).json({ error: err?.message || 'Failed to regenerate invite.' });
      }
    })
  );

  app.post(
    '/api/rooms/leave',
    requireAuth,
    asyncRoute(async (req, res) => {
      await runtime.roomManager.leaveRoom(req.session!);
      res.json({ ok: true });
    })
  );

  // ==========================================
  // MODERATION (OWNER & ADMIN)
  // ==========================================
  app.post(
    '/api/moderation/kick-platform',
    requireAuth,
    requireRole('owner', 'admin'),
    asyncRoute(async (req, res) => {
      try {
        const { targetSessionId } = req.body || {};
        await runtime.roomManager.kickFromPlatform(req.session!, String(targetSessionId || ''));
        res.json({ ok: true });
      } catch (err: any) {
        res.status(403).json({ error: err?.message || 'Kick rejected.' });
      }
    })
  );

  app.post(
    '/api/moderation/kick-room',
    requireAuth,
    requireRole('owner', 'admin'),
    asyncRoute(async (req, res) => {
      try {
        const { targetSessionId, roomId } = req.body || {};
        await runtime.roomManager.kickFromRoom(
          req.session!,
          String(targetSessionId || ''),
          String(roomId || '')
        );
        res.json({ ok: true });
      } catch (err: any) {
        res.status(403).json({ error: err?.message || 'Room kick rejected.' });
      }
    })
  );

  app.post(
    '/api/moderation/terminate-room',
    requireAuth,
    requireRole('owner', 'admin'),
    asyncRoute(async (req, res) => {
      try {
        const { roomId } = req.body || {};
        await runtime.roomManager.terminateRoom(req.session!, String(roomId || ''));
        res.json({ ok: true });
      } catch (err: any) {
        const code = err instanceof RoomAccessError ? err.statusCode : 403;
        res.status(code).json({ error: err?.message || 'Room termination rejected.' });
      }
    })
  );

  // ==========================================
  // ADMIN DASHBOARD ROUTES
  // ==========================================
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireRole('admin', 'owner'),
    asyncRoute(async (_req, res) => {
      const [pub, activeUsers, players, rooms] = await Promise.all([
        runtime.configStore.getPublicSettings(),
        runtime.sessionManager.getActiveCount(),
        runtime.sessionManager.getAllPublicSessions(),
        runtime.roomManager.getRoomSummaries(),
      ]);
      res.json({
        activeUsers,
        globalLimit: pub.globalPlayerLimit,
        players,
        rooms,
        canChangeOwnPassword: pub.adminCanChangePassword,
      });
    })
  );

  app.post(
    '/api/admin/change-password',
    requireAuth,
    requireRole('admin'),
    asyncRoute(async (req, res) => {
      try {
        const { currentPassword, newPassword } = req.body || {};
        await runtime.configStore.changeAdminPasswordByAdmin(
          String(currentPassword || ''),
          String(newPassword || '')
        );
        res.json({ ok: true });
      } catch (err: any) {
        res.status(403).json({ error: err?.message || 'Cannot change password.' });
      }
    })
  );

  // ==========================================
  // OWNER DASHBOARD ROUTES
  // ==========================================
  app.get(
    '/api/owner/overview',
    requireAuth,
    requireRole('owner'),
    asyncRoute(async (_req, res) => {
      const [activeUsers, settings, players, rooms] = await Promise.all([
        runtime.sessionManager.getActiveCount(),
        runtime.configStore.getPublicSettings(),
        runtime.sessionManager.getAllPublicSessions(),
        runtime.roomManager.getRoomSummaries(),
      ]);
      res.json({
        activeUsers,
        settings,
        players,
        rooms,
        ownerEnvManaged: runtime.configStore.isOwnerEnvConfigured(),
        adminEnvManaged: runtime.configStore.isAdminEnvConfigured(),
      });
    })
  );

  app.post(
    '/api/owner/settings',
    requireAuth,
    requireRole('owner'),
    asyncRoute(async (req, res) => {
      try {
        const {
          globalPlayerLimit,
          maintenanceMode,
          allowPrivateRooms,
          announcementBanner,
          adminCanChangePassword,
          gameAvailability,
        } = req.body || {};

        if (globalPlayerLimit !== undefined) {
          await runtime.configStore.setGlobalLimit(Number(globalPlayerLimit));
        }
        const updated = await runtime.configStore.updatePlatformSettings({
          maintenanceMode,
          allowPrivateRooms,
          announcementBanner,
          adminCanChangePassword,
          gameAvailability,
        });

        await runtime.sessionManager.broadcastLobbyState();
        await runtime.sessionManager.broadcastAll({
          type: 'platform:config',
          payload: updated,
        });

        res.json({ settings: updated });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to update settings.' });
      }
    })
  );

  app.post(
    '/api/owner/change-password',
    requireAuth,
    requireRole('owner'),
    asyncRoute(async (req, res) => {
      try {
        const { currentPassword, newPassword } = req.body || {};
        await runtime.configStore.changeOwnerPassword(
          String(currentPassword || ''),
          String(newPassword || '')
        );
        res.json({ ok: true });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to update Owner password.' });
      }
    })
  );

  app.post(
    '/api/owner/set-admin',
    requireAuth,
    requireRole('owner'),
    asyncRoute(async (req, res) => {
      try {
        const { username, password } = req.body || {};
        const result = await runtime.configStore.setAdminCredentialsByOwner(
          String(username || ''),
          String(password || '')
        );
        const revokedAdminSessions = await runtime.sessionManager.revokeSessionsByRole(
          'admin',
          'Admin credentials were updated by the Owner. Please sign in again.'
        );
        res.json({ adminUsername: result.username, revokedAdminSessions });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to configure Admin account.' });
      }
    })
  );

  app.post(
    '/api/owner/update-admin-username',
    requireAuth,
    requireRole('owner'),
    asyncRoute(async (req, res) => {
      try {
        const { newUsername } = req.body || {};
        const result = await runtime.configStore.changeAdminUsernameByOwner(String(newUsername || ''));
        const revokedAdminSessions = await runtime.sessionManager.revokeSessionsByRole(
          'admin',
          'Admin username was updated by the Owner. Please sign in again.'
        );
        res.json({ adminUsername: result.username, revokedAdminSessions });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to update Admin username.' });
      }
    })
  );

  app.post(
    '/api/owner/reset-admin-password',
    requireAuth,
    requireRole('owner'),
    asyncRoute(async (req, res) => {
      try {
        const { newPassword } = req.body || {};
        await runtime.configStore.resetAdminPasswordByOwner(String(newPassword || ''));
        const revokedAdminSessions = await runtime.sessionManager.revokeSessionsByRole(
          'admin',
          'Admin password was reset by the Owner. Please sign in again.'
        );
        res.json({ ok: true, revokedAdminSessions });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to reset Admin password.' });
      }
    })
  );

  app.post(
    '/api/owner/revoke-admin-sessions',
    requireAuth,
    requireRole('owner'),
    asyncRoute(async (_req, res) => {
      const revokedAdminSessions = await runtime.sessionManager.revokeSessionsByRole(
        'admin',
        'Your Admin session was revoked by the Owner.'
      );
      res.json({ ok: true, revokedAdminSessions });
    })
  );

  // Global API error handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const safeMsg = sanitizeErrorMessage(err?.message || 'Internal server error.');
    console.error('[API Error]', safeMsg);
    if (res.headersSent) return;
    res.status(err?.statusCode || 500).json({
      error: safeMsg,
    });
  });

  return app;
}
