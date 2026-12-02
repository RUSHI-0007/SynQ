import { WebSocketServer, WebSocket, RawData } from 'ws';
import http from 'http';
import { parse } from 'url';
import { verifyToken } from '@clerk/backend';
import { env, isOriginAllowed } from '../config/env';
import { ActivityTracker } from '../services/activity.tracker';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { setupWSConnection, docs } = require('y-websocket/bin/utils');

interface YjsUpgradeMeta {
  roomId: string;
  projectId: string;
  token?: string | undefined;
}

const WS_CLOSE_TOKEN_REQUIRED = 4401;
const WS_CLOSE_TOKEN_EXPIRED = 4401;
const EMPTY_DOC_GRACE_MS = 30_000;

// Track per-project connection counts to know when a project goes fully idle
const projectConnectionCount = new Map<string, number>();
// Track grace cleanup timers for empty rooms so memory is freed after all peers leave
const emptyRoomTimers = new Map<string, NodeJS.Timeout>();

function extractRoomId(pathname: string): string | null {
  if (!pathname.startsWith('/api/ws/')) return null;
  const raw = pathname.slice('/api/ws/'.length).replace(/\/+$/, '');
  if (!raw) return null;

  try {
    const decoded = decodeURIComponent(raw).trim();
    return decoded || null;
  } catch {
    return raw.trim() || null;
  }
}

function extractProjectId(roomId: string): string {
  const sep = roomId.indexOf(':');
  return sep === -1 ? roomId : roomId.slice(0, sep) || roomId;
}

export const setupYjsWebSocketServer = (server: http.Server) => {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      if (!request.url || socket.destroyed || !socket.writable) return;
      if (!isOriginAllowed(request.headers.origin)) return;

      const { pathname, query } = parse(request.url, true);
      if (!pathname?.startsWith('/api/ws/')) return;

      const roomId = extractRoomId(pathname);
      if (!roomId) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const projectId = extractProjectId(roomId);
      const queryToken = typeof query.token === 'string' ? query.token.trim() : '';
      const authHeaderToken = (request.headers.authorization || '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      const token = queryToken || authHeaderToken || undefined;

      wss.handleUpgrade(request, socket, head, (ws) => {
        const meta: YjsUpgradeMeta = { roomId, projectId, token };
        request.url = '/' + encodeURIComponent(roomId);
        wss.emit('connection', ws, request, meta);
      });
    } catch (err) {
      console.error('[Yjs] Upgrade error:', err);
      if (!socket.destroyed) socket.destroy();
    }
  });

  wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage, meta?: YjsUpgradeMeta) => {
    const roomId = meta?.roomId || extractRoomId(parse(req.url || '').pathname || '') || 'default';
    const projectId = meta?.projectId || extractProjectId(roomId);
    const token = meta?.token;

    // Buffer any early SyncStep1 / Awareness frames that arrive while async token check runs
    const bufferedMessages: Array<{ data: RawData; isBinary: boolean }> = [];
    let closedDuringAuth = false;

    const bufferListener = (data: RawData, isBinary: boolean) => {
      bufferedMessages.push({ data, isBinary });
    };
    const earlyCloseListener = () => {
      closedDuringAuth = true;
    };

    ws.on('message', bufferListener);
    ws.on('close', earlyCloseListener);

    let verifiedUserId: string | undefined;

    try {
      if (token) {
        const payload = await verifyToken(token, {
          secretKey: env.CLERK_SECRET_KEY,
          ...(env.CLERK_JWT_KEY ? { jwtKey: env.CLERK_JWT_KEY } : {}),
        });
        verifiedUserId = payload?.sub;
      } else if (env.NODE_ENV === 'production') {
        console.warn(`[Yjs] Rejected unauthenticated connection for room="${roomId}"`);
        ws.off('message', bufferListener);
        ws.off('close', earlyCloseListener);
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(WS_CLOSE_TOKEN_REQUIRED, 'TOKEN_REQUIRED');
        }
        return;
      } else {
        console.warn(`[Yjs] Connection without Clerk token in ${env.NODE_ENV} mode for room="${roomId}"`);
      }
    } catch (err: any) {
      ws.off('message', bufferListener);
      ws.off('close', earlyCloseListener);

      const reason = String(err?.reason || err?.message || '').toLowerCase();
      const isExpired = reason.includes('expired');
      const closeReason = isExpired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID';

      console.warn(`[Yjs] Auth rejected for room="${roomId}" (${closeReason}):`, err?.message || err);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(WS_CLOSE_TOKEN_EXPIRED, closeReason);
      }
      return;
    }

    ws.off('message', bufferListener);
    ws.off('close', earlyCloseListener);

    if (closedDuringAuth || ws.readyState !== WebSocket.OPEN) {
      return;
    }

    // Cancel any pending empty-room teardown before joining
    const existingTimer = emptyRoomTimers.get(roomId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      emptyRoomTimers.delete(roomId);
    }

    // Increment project refcount; heartbeat on connect so idle timeout resets
    const prev = projectConnectionCount.get(projectId) ?? 0;
    projectConnectionCount.set(projectId, prev + 1);
    ActivityTracker.markActive(projectId);

    // Ensure y-websocket binds this socket cleanly to exact `docName = roomId`
    // (`setupWSConnection` handles sync step 1/2, awareness relay, and ping/pong)
    req.url = '/' + encodeURIComponent(roomId);
    setupWSConnection(ws, req, { docName: roomId });

    // Replay any early client frames captured during Clerk verification
    for (const queued of bufferedMessages) {
      ws.emit('message', queued.data, queued.isBinary);
    }

    const sharedDoc = docs.get(roomId);
    console.log(
      `[Yjs] Connected room="${roomId}" user=${verifiedUserId ?? 'anon'} peers=${sharedDoc?.conns?.size ?? 1}`
    );

    // Reset sandbox idle timer on every Yjs sync/awareness frame
    ws.on('message', () => {
      ActivityTracker.markActive(projectId);
    });

    ws.on('close', () => {
      const remaining = (projectConnectionCount.get(projectId) ?? 1) - 1;
      if (remaining <= 0) {
        projectConnectionCount.delete(projectId);
      } else {
        projectConnectionCount.set(projectId, remaining);
      }

      const activeDoc = docs.get(roomId);
      if (activeDoc && activeDoc.conns.size === 0 && !emptyRoomTimers.has(roomId)) {
        const timer = setTimeout(() => {
          emptyRoomTimers.delete(roomId);
          const currentDoc = docs.get(roomId);
          if (currentDoc && currentDoc.conns.size === 0) {
            try {
              currentDoc.destroy();
            } catch {
              // Ignore destroy errors during cleanup
            }
            docs.delete(roomId);
            console.log(`[Yjs] Cleaned up idle room="${roomId}"`);
          }
        }, EMPTY_DOC_GRACE_MS);
        timer.unref?.();
        emptyRoomTimers.set(roomId, timer);
      }
    });
  });

  console.log('🚀 Yjs WebSocket server bound to HTTP server upgrade pipeline');
  return wss;
};
