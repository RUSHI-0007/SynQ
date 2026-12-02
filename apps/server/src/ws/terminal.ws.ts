import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import { parse } from 'url';
import { isOriginAllowed } from '../config/env';
import { ActivityTracker } from '../services/activity.tracker';
import {
  getSandboxProvider,
  SandboxNotFoundError,
  SandboxPtyHandle,
  SandboxReconnectingError,
} from '../services/sandbox';

export function setupTerminalWebSocketServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    if (!request.url || socket.destroyed || !socket.writable) return;
    if (!isOriginAllowed(request.headers.origin)) return;

    const { pathname } = parse(request.url);

    if (pathname?.startsWith('/api/terminal/')) {
      const projectId = pathname.split('/')[3];
      if (!projectId) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, projectId);
      });
    }
  });

  wss.on('connection', async (ws: WebSocket, _req: http.IncomingMessage, projectId: string) => {
    let ptyHandle: SandboxPtyHandle | null = null;
    let isClosed = false;
    let cleanedUp = false;
    let isAlive = true;
    let pingInterval: NodeJS.Timeout | null = null;

    const onPong = () => {
      isAlive = true;
    };

    const onMessage = async (data: Buffer | string) => {
      if (isClosed || !ptyHandle) return;

      ActivityTracker.markActive(projectId);

      // Handle PTY resize control messages
      if (typeof data === 'string' || (data instanceof Buffer && data[0] === 0x7b)) {
        try {
          const msg = JSON.parse(data.toString());
          if (
            msg?.type === 'resize' &&
            typeof msg.cols === 'number' &&
            typeof msg.rows === 'number' &&
            msg.cols > 0 &&
            msg.rows > 0
          ) {
            await ptyHandle.resize(Math.floor(msg.cols), Math.floor(msg.rows)).catch(() => {});
            return;
          }
        } catch {
          // Not JSON — fall through to treat as raw terminal input
        }
      }

      const bytes = typeof data === 'string' ? Buffer.from(data) : new Uint8Array(data);
      try {
        await ptyHandle.sendInput(bytes);
      } catch (err) {
        if (err instanceof SandboxReconnectingError) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send('\r\n\x1b[33m[Terminal] Environment reconnecting — restoring workspace...\x1b[0m\r\n');
            ws.close(4001, 'ENVIRONMENT_RECONNECTING');
          }
          void cleanup();
        }
      }
    };

    const onClose = () => {
      isClosed = true;
      void cleanup();
    };

    const onError = (err: Error) => {
      console.error('[Terminal] WebSocket error:', err.message);
      isClosed = true;
      void cleanup();
    };

    const cleanup = async () => {
      if (cleanedUp) return;
      cleanedUp = true;
      isClosed = true;

      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = null;
      }

      ws.off('message', onMessage);
      ws.off('close', onClose);
      ws.off('error', onError);
      ws.off('pong', onPong);

      const handleToKill = ptyHandle;
      ptyHandle = null;
      if (handleToKill) {
        await handleToKill.kill().catch(() => {});
      }
    };

    // Register lifecycle listeners BEFORE awaiting async sandbox/PTY setup so
    // an early disconnect never leaks a PTY process or event stream.
    ws.on('close', onClose);
    ws.on('error', onError);
    ws.on('pong', onPong);

    try {
      const sandbox = await getSandboxProvider().getSandbox(projectId);
      if (isClosed) {
        await cleanup();
        return;
      }

      const createdPty = await sandbox.createPty({
        cols: 80,
        rows: 24,
        onData: (data: Uint8Array) => {
          if (!isClosed && ws.readyState === WebSocket.OPEN) {
            ws.send(Buffer.from(data));
          }
        },
      });

      if (isClosed) {
        await createdPty.kill().catch(() => {});
        await cleanup();
        return;
      }

      ptyHandle = createdPty;
      ActivityTracker.markActive(projectId);

      ws.on('message', onMessage);

      pingInterval = setInterval(() => {
        if (isClosed) return;
        if (!isAlive) {
          ws.terminate();
          return;
        }
        isAlive = false;
        if (ws.readyState === WebSocket.OPEN) {
          ws.ping();
        }
      }, 30_000);

      if (ws.readyState === WebSocket.OPEN) {
        ws.send('\r\n\x1b[32m[Terminal] Connected to E2B sandbox shell.\x1b[0m\r\n');
      }

      // Close WebSocket cleanly if the remote shell process exits on its own
      void createdPty
        .wait()
        .then(() => {
          if (!isClosed && ws.readyState === WebSocket.OPEN) {
            ws.send('\r\n\x1b[33m[Terminal] Shell session ended.\x1b[0m\r\n');
            ws.close(1000, 'Shell exited');
          }
        })
        .catch(() => {})
        .finally(() => {
          void cleanup();
        });
    } catch (err: any) {
      if (err instanceof SandboxReconnectingError) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            '\r\n\x1b[33m[Terminal] Environment reconnecting — restoring workspace...\x1b[0m\r\n'
          );
          ws.close(4001, 'ENVIRONMENT_RECONNECTING');
        }
        await cleanup();
        return;
      }

      if (err instanceof SandboxNotFoundError) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send('\r\n\x1b[31m[Terminal] Sandbox is not running.\x1b[0m\r\n');
          ws.close(1011, 'Sandbox not running');
        }
        await cleanup();
        return;
      }

      console.error('[Terminal] Setup error:', err?.message ?? err);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(`\r\n\x1b[31m[Terminal Error] ${err?.message ?? 'Setup failed'}\x1b[0m\r\n`);
        ws.close(1011, err?.message ?? 'Setup failed');
      }
      await cleanup();
    }
  });

  console.log('🖥️  Terminal WebSocket server bound to HTTP server upgrade pipeline');
  return wss;
}
