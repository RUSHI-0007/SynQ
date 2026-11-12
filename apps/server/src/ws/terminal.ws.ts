import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import { parse } from 'url';
import { Sandbox } from 'e2b';
import { ActivityTracker } from '../services/activity.tracker';

export function setupTerminalWebSocketServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    if (!request.url) return;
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
    let sandbox: Sandbox | null = null;
    let ptyHandle: any = null;

    const cleanup = async () => {
      if (ptyHandle && sandbox) {
        try {
          await sandbox.pty.kill(ptyHandle.pid);
        } catch (e) {
          // ignore
        }
      }
      ptyHandle = null;
    };

    try {
      // ── Find E2B Sandbox for this project ────────────────────────
      const sandboxes = await Sandbox.list();
      const items: any[] = (sandboxes as any).items ? (sandboxes as any).items : sandboxes;
      const sandboxInfo = items.find((s: any) => s.metadata?.projectId === projectId);

      if (!sandboxInfo) {
        ws.send('\r\n\x1b[31m[Terminal] Sandbox is not running.\x1b[0m\r\n');
        ws.close(1011, 'Sandbox not running');
        return;
      }

      sandbox = await Sandbox.connect(sandboxInfo.sandboxId);

      ws.send('\r\n\x1b[32m[Terminal] Connected to E2B sandbox shell.\x1b[0m\r\n');

      // ── Create interactive PTY ────────────────────────────────────
      ptyHandle = await sandbox.pty.create({
        cols: 80,
        rows: 24,
        cwd: '/workspace',
        onData: (data: Uint8Array) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(Buffer.from(data));
          }
        },
      });

      // ── WebSocket → E2B PTY ──────────────────────────────────────
      ws.on('message', async (data: Buffer | string) => {
        if (!sandbox || !ptyHandle) return;
        
        // Track activity to prevent auto-shutdown
        ActivityTracker.markActive(projectId);

        // Handle PTY resize control messages
        if (typeof data === 'string' || (data instanceof Buffer && data[0] === 0x7b)) {
          try {
            const msg = JSON.parse(data.toString());
            if (msg.type === 'resize' && msg.cols && msg.rows) {
              await sandbox.pty.resize(ptyHandle.pid, { cols: msg.cols, rows: msg.rows }).catch(() => {});
              return;
            }
          } catch {
            // Not JSON — fall through to treat as raw input
          }
        }

        // Send raw keystroke bytes
        const bytes = typeof data === 'string' ? Buffer.from(data) : data;
        await sandbox.pty.sendInput(ptyHandle.pid, bytes).catch(() => {});
      });

      ws.on('close', () => {
        cleanup();
      });

      ws.on('error', (err) => {
        console.error('[Terminal] WebSocket error:', err.message);
        cleanup();
      });

    } catch (err: any) {
      console.error('[Terminal] Setup error:', err.message);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(`\r\n\x1b[31m[Terminal Error] ${err.message}\x1b[0m\r\n`);
        ws.close(1011, err.message);
      }
    }
  });

  console.log('🖥️  Terminal WebSocket server bound to HTTP server upgrade pipeline');
  return wss;
}
