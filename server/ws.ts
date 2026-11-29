import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'node:http';
import { adminAuth, syncFirebaseUser } from './auth.ts';
import { sqlite } from './db.ts';

interface AuthedSocket extends WebSocket {
  uid?: string;
  isAlive?: boolean;
}

const userSockets = new Map<string, Set<AuthedSocket>>();

export function setupWebSocketServer(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws: AuthedSocket, req) => {
    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const token = url.searchParams.get('token');
      if (!token) {
        ws.close(4001, 'Missing token');
        return;
      }

      const decoded = await adminAuth.verifyIdToken(token);
      const user = syncFirebaseUser(decoded);
      if (user.is_suspended) {
        ws.close(4003, 'Account suspended');
        return;
      }

      ws.uid = user.uid;
      ws.isAlive = true;

      if (!userSockets.has(user.uid)) {
        userSockets.set(user.uid, new Set());
      }
      userSockets.get(user.uid)!.add(ws);

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            type?: string;
            conversationId?: string;
          };
          if (msg.type === 'typing' && msg.conversationId && ws.uid) {
            const isMember = sqlite
              .prepare(
                'SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_uid = ?',
              )
              .get(msg.conversationId, ws.uid);
            if (!isMember) return;

            const typingUntil = new Date(Date.now() + 5000).toISOString();
            sqlite
              .prepare(
                'UPDATE conversation_participants SET typing_until = ? WHERE conversation_id = ? AND user_uid = ?',
              )
              .run(typingUntil, msg.conversationId, ws.uid);

            const participants = sqlite
              .prepare('SELECT user_uid FROM conversation_participants WHERE conversation_id = ?')
              .all(msg.conversationId) as { user_uid: string }[];

            emitToUsers(
              participants.map((p) => p.user_uid).filter((u) => u !== ws.uid),
              {
                type: 'conversation:typing',
                payload: {
                  conversationId: msg.conversationId,
                  uid: ws.uid,
                  typingUntil,
                },
              },
            );
          }
        } catch {
          // Ignore malformed client frames
        }
      });

      ws.on('close', () => {
        if (ws.uid && userSockets.has(ws.uid)) {
          userSockets.get(ws.uid)!.delete(ws);
          if (userSockets.get(ws.uid)!.size === 0) {
            userSockets.delete(ws.uid);
          }
        }
      });

      ws.send(JSON.stringify({ type: 'ws:ready', payload: { uid: user.uid } }));
    } catch {
      ws.close(4001, 'Invalid token');
    }
  });

  const interval = setInterval(() => {
    wss.clients.forEach((client) => {
      const sock = client as AuthedSocket;
      if (sock.isAlive === false) {
        sock.terminate();
        return;
      }
      sock.isAlive = false;
      sock.ping();
    });
  }, 30000);

  wss.on('close', () => clearInterval(interval));
  return wss;
}

export function emitToUsers(uids: string[], event: { type: string; payload: unknown }) {
  const serialized = JSON.stringify(event);
  for (const uid of uids) {
    const sockets = userSockets.get(uid);
    if (!sockets) continue;
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }
}
