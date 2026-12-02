import { useEffect, useRef, useCallback, useState } from 'react';
import { getWsUrl } from '@/lib/api-client';

// Resize message sent to the backend when xterm dimensions change
interface ResizeMessage {
  type: 'resize';
  cols: number;
  rows: number;
}

export interface UseTerminalReturn {
  /** Attach this as the WebSocket ref — useTerminal manages the connection internally */
  wsRef: React.MutableRefObject<WebSocket | null>;
  /** Connection status for UI display */
  status: 'connecting' | 'reconnecting' | 'connected' | 'disconnected' | 'error';
  /** Send raw bytes (keystrokes) to the sandbox shell */
  sendData: (data: string) => void;
  /** Notify the server about an xterm resize so the sandbox PTY is resized too */
  sendResize: (cols: number, rows: number) => void;
  /** Register a callback that fires whenever the server sends data (Sandbox → xterm) */
  onData: (handler: (data: string) => void) => void;
  /** Manually trigger a reconnect */
  reconnect: () => void;
}

const MAX_RETRIES = 5;
const MAX_RECONNECTING_RETRIES = 24;
const RETRY_DELAY_MS = 2000;

export function useTerminal(projectId: string): UseTerminalReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const dataHandlerRef = useRef<((data: string) => void) | null>(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<UseTerminalReturn['status']>('connecting');

  const connect = useCallback(
    (isReconnect = false) => {
      if (!mountedRef.current) return;
      if (wsRef.current?.readyState === WebSocket.OPEN) return;

      setStatus(isReconnect ? 'reconnecting' : 'connecting');

      const url = getWsUrl(`api/terminal/${projectId}`);
      const ws = url.includes('ngrok')
        ? new WebSocket(url, ['ngrok-skip-browser-warning'])
        : new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) {
          ws.close();
          return;
        }
        retryCountRef.current = 0;
        setStatus('connected');
      };

      ws.onmessage = (event: MessageEvent) => {
        if (!mountedRef.current) return;
        const raw = event.data;

        let text: string;
        if (raw instanceof ArrayBuffer) {
          text = new TextDecoder().decode(raw);
        } else {
          text = raw as string;
        }

        dataHandlerRef.current?.(text);
      };

      ws.onerror = () => {
        if (!mountedRef.current) return;
        setStatus((prev) => (prev === 'reconnecting' ? 'reconnecting' : 'error'));
      };

      ws.onclose = (event) => {
        if (!mountedRef.current) return;

        const environmentReconnecting =
          event.code === 4001 || event.reason === 'ENVIRONMENT_RECONNECTING';

        if (environmentReconnecting) {
          setStatus('reconnecting');
          if (retryCountRef.current < MAX_RECONNECTING_RETRIES) {
            retryCountRef.current++;
            retryTimerRef.current = setTimeout(() => {
              if (mountedRef.current) connect(true);
            }, 2500);
          }
          return;
        }

        setStatus('disconnected');

        // Auto-retry unless it was a clean intentional close (code 1000)
        if (event.code !== 1000 && retryCountRef.current < MAX_RETRIES) {
          retryCountRef.current++;
          const delay = RETRY_DELAY_MS * retryCountRef.current;
          console.log(
            `[Terminal] Reconnecting in ${delay}ms (attempt ${retryCountRef.current}/${MAX_RETRIES})`
          );
          retryTimerRef.current = setTimeout(() => {
            if (mountedRef.current) connect(false);
          }, delay);
        }
      };
    },
    [projectId]
  );

  // Initial connect + cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    connect(false);

    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close(1000, 'Component unmounted');
        wsRef.current = null;
      }
    };
  }, [connect]);

  const sendData = useCallback((data: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(data);
    }
  }, []);

  const sendResize = useCallback((cols: number, rows: number) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      const msg: ResizeMessage = { type: 'resize', cols, rows };
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const onData = useCallback((handler: (data: string) => void) => {
    dataHandlerRef.current = handler;
  }, []);

  const reconnect = useCallback(() => {
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    wsRef.current?.close();
    retryCountRef.current = 0;
    setTimeout(() => connect(false), 100);
  }, [connect]);

  return { wsRef, status, sendData, sendResize, onData, reconnect };
}
