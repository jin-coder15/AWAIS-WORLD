import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import { createApp } from './server/app';
import { getSharedRuntime } from './server/runtime';
import { attachWebSocketServer, isOriginAllowed } from './server/wsHandler';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const runtime = getSharedRuntime();
  await runtime.ensureReady();

  const app = createApp(runtime);
  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info: { req: http.IncomingMessage }) => isOriginAllowed(info.req),
  });
  attachWebSocketServer(wss, runtime);

  // Local dev / standalone Node housekeeping loop (serverless uses /api/jobs/tick + lazy cleanup)
  const housekeepingInterval = setInterval(() => {
    void runtime.sessionManager.cleanupExpiredSessions().catch(() => {});
  }, 5_000);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `AWAIS WORLD server running on http://0.0.0.0:${PORT} (store=${runtime.store.mode}, db=${
        runtime.configStore.isPostgresBacked() ? 'postgres' : 'local-file'
      })`
    );
  });

  const gracefulShutdown = () => {
    clearInterval(housekeepingInterval);
    void runtime.shutdown().finally(() => {
      server.close(() => process.exit(0));
    });
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
