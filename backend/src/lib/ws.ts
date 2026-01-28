import type { Server } from 'http';
import { WebSocket, WebSocketServer } from 'ws';

type BroadcastMessage = {
  event: string;
  data: unknown;
};

let wss: WebSocketServer | null = null;

export function initWebSocket(server: Server) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket) => {
    const hello: BroadcastMessage = { event: 'connected', data: { ok: true } };
    socket.send(JSON.stringify(hello));
  });
}

export function broadcast(event: string, data: unknown) {
  if (!wss) return;

  const message: BroadcastMessage = { event, data };
  const payload = JSON.stringify(message);

  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}
