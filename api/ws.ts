import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { getSharedRuntime } from '../server/runtime';
import { attachWebSocketServer, isOriginAllowed } from '../server/wsHandler';

const runtime = getSharedRuntime();

const server = http.createServer((_req, res) => {
  res.statusCode = 426;
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      error: 'Upgrade Required: connect using the WebSocket protocol.',
    })
  );
});

const wss = new WebSocketServer({
  server,
  verifyClient: (info: { req: http.IncomingMessage }) => isOriginAllowed(info.req),
});
attachWebSocketServer(wss, runtime);

export default server;
