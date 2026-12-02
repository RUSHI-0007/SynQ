import { useRef, useEffect, useCallback, useState, useMemo } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';
import { useAuth, useUser } from '@clerk/nextjs';
import type * as monaco from 'monaco-editor';
import { getWsUrl } from '@/lib/api-client';
import {
  CollabConnectionStatus,
  PresenceParticipant,
  escapeCssString,
  getCollabRoomId,
  getContrastTextColor,
  getUserCursorColor,
  hexToRgba,
  sanitizeHexColor,
} from '@/lib/collab';

export interface UseCollabEditorOptions {
  projectId: string;
  activeFile: string;
  initialContent?: string | undefined;
  /** Increment to push an external reload (e.g., AI write_file) into the shared Y.Text */
  externalContentVersion?: number | undefined;
}

export interface UseCollabEditorReturn {
  onEditorMount: (editor: monaco.editor.IStandaloneCodeEditor) => void;
  status: CollabConnectionStatus;
  participants: PresenceParticipant[];
  reconnect: () => void;
  errorMessage: string | null;
}

const WS_CODE_TOKEN_AUTH = 4401;
const TOKEN_REFRESH_INTERVAL_MS = 45_000;
const MAX_AUTH_RETRIES = 5;

function buildWsRoomUrl(roomId: string, token?: string | null): string {
  const base = getWsUrl('api/ws').replace(/\/+$/, '');
  const encodedRoom = encodeURIComponent(roomId);
  if (token) {
    return `${base}/${encodedRoom}?token=${encodeURIComponent(token)}`;
  }
  return `${base}/${encodedRoom}`;
}

function buildRemoteCursorCss(
  states: Map<number, Record<string, any>>,
  localClientId: number
): string {
  const rules: string[] = [
    `.monaco-editor .yRemoteSelection { border-radius: 2px; }`,
    `.monaco-editor .yRemoteSelectionHead { position: relative; box-sizing: border-box; pointer-events: none; z-index: 25; }`,
  ];

  states.forEach((state, clientId) => {
    if (clientId === localClientId) return;
    if (!state?.user) return;

    const color = sanitizeHexColor(state.user.color);
    const fill = hexToRgba(color, 0.22);
    const labelTextColor = getContrastTextColor(color);
    const rawName = String(state.user.name || 'Teammate').slice(0, 28);
    const escapedName = escapeCssString(rawName);

    rules.push(`
.monaco-editor .yRemoteSelection-${clientId} {
  background-color: ${fill};
}
.monaco-editor .yRemoteSelectionHead-${clientId} {
  border-left: 2px solid ${color};
  height: 100%;
  margin-left: -1px;
}
.monaco-editor .yRemoteSelectionHead-${clientId}::before {
  content: "";
  position: absolute;
  top: -4px;
  left: -5px;
  width: 0;
  height: 0;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid ${color};
  pointer-events: none;
}
.monaco-editor .yRemoteSelectionHead-${clientId}::after {
  content: "${escapedName}";
  position: absolute;
  top: -19px;
  left: -2px;
  background-color: ${color};
  color: ${labelTextColor};
  font-family: "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  padding: 2px 6px;
  border-radius: 4px 4px 4px 0;
  white-space: nowrap;
  z-index: 35;
  pointer-events: none;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
}
`);
  });

  return rules.join('\n');
}

function collectParticipants(
  states: Map<number, Record<string, any>>,
  localClientId: number
): PresenceParticipant[] {
  const byIdentity = new Map<string, PresenceParticipant>();

  states.forEach((state, clientId) => {
    const userState = state?.user;
    if (!userState?.name) return;

    const isLocal = clientId === localClientId;
    const identityKey = userState.id ? `user:${userState.id}` : `client:${clientId}`;
    const candidate: PresenceParticipant = {
      clientId,
      id: userState.id,
      name: String(userState.name),
      color: sanitizeHexColor(userState.color),
      avatarUrl: typeof userState.avatarUrl === 'string' ? userState.avatarUrl : undefined,
      activeFile: typeof state.activeFile === 'string' ? state.activeFile : undefined,
      isLocal,
      hasSelection: Boolean(state?.selection),
    };

    const existing = byIdentity.get(identityKey);
    // Prefer keeping local entry flag or entry with an active selection
    if (!existing || isLocal || (candidate.hasSelection && !existing.hasSelection)) {
      byIdentity.set(identityKey, {
        ...candidate,
        isLocal: Boolean(existing?.isLocal || isLocal),
      });
    }
  });

  return Array.from(byIdentity.values()).sort((a, b) =>
    a.isLocal === b.isLocal ? a.name.localeCompare(b.name) : a.isLocal ? -1 : 1
  );
}

/**
 * Manages Yjs CRDT synchronization, MonacoBinding, awareness user identity from Clerk,
 * per-clientID remote cursor CSS injection, token refresh, and reconnect lifecycle.
 */
export function useCollabEditor({
  projectId,
  activeFile,
  initialContent,
  externalContentVersion = 0,
}: UseCollabEditorOptions): UseCollabEditorReturn {
  const { user, isLoaded: userLoaded } = useUser();
  const { isLoaded: authLoaded, isSignedIn, getToken } = useAuth();

  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [status, setStatus] = useState<CollabConnectionStatus>('connecting');
  const [participants, setParticipants] = useState<PresenceParticipant[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const docRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const bindingRef = useRef<MonacoBinding | null>(null);
  const styleElRef = useRef<HTMLStyleElement | null>(null);
  const initialContentRef = useRef<string | undefined>(initialContent);
  const lastExternalVersionRef = useRef<number>(externalContentVersion);
  const manualReconnectRef = useRef<(() => void) | null>(null);

  initialContentRef.current = initialContent;

  const roomId = useMemo(
    () => getCollabRoomId(projectId, activeFile),
    [projectId, activeFile]
  );

  const localUserInfo = useMemo(() => {
    const id = user?.id || undefined;
    const name =
      user?.fullName?.trim() ||
      [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
      user?.username ||
      user?.primaryEmailAddress?.emailAddress ||
      'Anonymous';
    const seed = id || name;
    return {
      id,
      name,
      color: getUserCursorColor(seed),
      avatarUrl: user?.imageUrl || undefined,
    };
  }, [user]);

  const localUserRef = useRef(localUserInfo);
  localUserRef.current = localUserInfo;

  const updateStatus = useCallback((nextStatus: CollabConnectionStatus, message: string | null = null) => {
    setStatus(nextStatus);
    setErrorMessage(message);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('ide-collab-status', { detail: { status: nextStatus, message } })
      );
    }
  }, []);

  // Single lifecycle effect: prevents duplicate Y.Doc / provider creation under React StrictMode
  useEffect(() => {
    if (!editor || !projectId || !activeFile) {
      return;
    }

    if (!authLoaded) {
      updateStatus('connecting');
      return;
    }

    const model = editor.getModel();
    if (!model) {
      return;
    }

    let disposed = false;
    let authRetryCount = 0;
    let lastTokenFetchedAt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let tokenRefreshInterval: ReturnType<typeof setInterval> | null = null;

    const doc = new Y.Doc();
    docRef.current = doc;

    let provider: WebsocketProvider;
    try {
      const wsBaseUrl = getWsUrl('api/ws');
      provider = new WebsocketProvider(wsBaseUrl, encodeURIComponent(roomId), doc, {
        connect: false,
        maxBackoffTime: 5000,
      });
    } catch (err: any) {
      updateStatus('error', err?.message || 'WebSocket URL is not configured');
      doc.destroy();
      docRef.current = null;
      return;
    }

    providerRef.current = provider;

    // Dedicated per-session <style> node for dynamic per-clientID cursor/selection rules
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-yjs-cursors', roomId);
    document.head.appendChild(styleEl);
    styleElRef.current = styleEl;

    const yText = doc.getText('monaco');
    const yMeta = doc.getMap<boolean>('meta');

    const binding = new MonacoBinding(yText, model, new Set([editor]), provider.awareness);
    bindingRef.current = binding;

    const applyLocalAwareness = () => {
      if (disposed) return;
      provider.awareness.setLocalStateField('user', localUserRef.current);
      provider.awareness.setLocalStateField('activeFile', activeFile);
    };

    const syncAwarenessState = () => {
      if (disposed) return;
      const states = provider.awareness.getStates() as Map<number, Record<string, any>>;
      if (styleElRef.current) {
        styleElRef.current.textContent = buildRemoteCursorCss(states, doc.clientID);
      }

      const deduped = collectParticipants(states, doc.clientID);
      setParticipants(deduped);

      if (typeof window !== 'undefined') {
        const rawStates = Array.from(states.values());
        window.dispatchEvent(new CustomEvent('ide-presence', { detail: rawStates }));
      }
    };

    const seedInitialContentIfEmpty = () => {
      if (disposed) return;
      const seed = initialContentRef.current;
      if (yText.length === 0 && !yMeta.get('seeded') && typeof seed === 'string') {
        doc.transact(() => {
          if (yText.length === 0 && !yMeta.get('seeded')) {
            yMeta.set('seeded', true);
            if (seed.length > 0) {
              yText.insert(0, seed);
            }
          }
        }, 'initial-seed');
      }
    };

    const connectWithFreshToken = async (skipCache = false) => {
      if (disposed) return;
      try {
        const token = isSignedIn
          ? await getToken(skipCache ? { skipCache: true } : undefined)
          : null;
        if (disposed) return;

        if (isSignedIn && !token) {
          updateStatus('auth-error', 'Clerk session token unavailable. Sign in again to collaborate.');
          return;
        }

        lastTokenFetchedAt = Date.now();
        provider.url = buildWsRoomUrl(roomId, token);
        provider.connect();
      } catch (err: any) {
        if (disposed) return;
        console.error('[Yjs] Failed to acquire Clerk token for WS:', err);
        updateStatus('auth-error', 'Could not refresh collaboration session token.');
      }
    };

    manualReconnectRef.current = () => {
      if (disposed) return;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      authRetryCount = 0;
      updateStatus('reconnecting');
      provider.disconnect();
      void connectWithFreshToken(true);
    };

    const handleStatus = ({ status: wsStatus }: { status: 'connecting' | 'connected' | 'disconnected' }) => {
      if (disposed) return;
      if (wsStatus === 'connected') {
        authRetryCount = 0;
        applyLocalAwareness();
        updateStatus(provider.synced ? 'synced' : 'connected');
      } else if (wsStatus === 'connecting') {
        updateStatus('connecting');
      } else {
        updateStatus((typeof navigator !== 'undefined' && !navigator.onLine) ? 'disconnected' : 'reconnecting');
      }
    };

    const handleSync = (isSynced: boolean) => {
      if (disposed) return;
      if (isSynced) {
        seedInitialContentIfEmpty();
        applyLocalAwareness();
        syncAwarenessState();
        updateStatus('synced');
      }
    };

    const handleConnectionClose = (event: CloseEvent | null) => {
      if (disposed) return;
      const code = event?.code;
      const reason = event?.reason || '';

      if (code === WS_CODE_TOKEN_AUTH || reason.includes('TOKEN_')) {
        // Halt y-websocket's internal immediate retry so we don't loop with an expired JWT
        provider.disconnect();
        authRetryCount += 1;

        if (authRetryCount > MAX_AUTH_RETRIES) {
          updateStatus('auth-error', 'Collaboration session expired. Click Reconnect or refresh.');
          return;
        }

        updateStatus('reconnecting', 'Refreshing session token...');
        const backoffMs = Math.min(400 * 2 ** (authRetryCount - 1), 4000);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          void connectWithFreshToken(true);
        }, backoffMs);
        return;
      }

      if (code !== 1000) {
        updateStatus('reconnecting');
        // Refresh stored URL token proactively if it is near expiry (> 40s old)
        if (Date.now() - lastTokenFetchedAt > 40_000 && isSignedIn) {
          void getToken({ skipCache: true })
            .then((fresh) => {
              if (!disposed && fresh) {
                lastTokenFetchedAt = Date.now();
                provider.url = buildWsRoomUrl(roomId, fresh);
              }
            })
            .catch(() => {});
        }
      }
    };

    const handleConnectionError = () => {
      if (disposed) return;
      updateStatus('reconnecting');
    };

    const handleOnline = () => {
      if (!disposed && !provider.wsconnected) {
        manualReconnectRef.current?.();
      }
    };

    const handleOffline = () => {
      if (!disposed) {
        updateStatus('disconnected', 'You are offline');
      }
    };

    const handleVisibilityChange = () => {
      if (
        !disposed &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        !provider.wsconnected
      ) {
        manualReconnectRef.current?.();
      }
    };

    provider.awareness.on('change', syncAwarenessState);
    provider.on('status', handleStatus);
    provider.on('sync', handleSync);
    provider.on('connection-close', handleConnectionClose);
    provider.on('connection-error', handleConnectionError);

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    // Keep provider.url stocked with a valid non-expired Clerk JWT while tab stays open
    tokenRefreshInterval = setInterval(() => {
      if (disposed || !isSignedIn) return;
      void getToken({ skipCache: true })
        .then((fresh) => {
          if (!disposed && fresh) {
            lastTokenFetchedAt = Date.now();
            provider.url = buildWsRoomUrl(roomId, fresh);
          }
        })
        .catch(() => {});
    }, TOKEN_REFRESH_INTERVAL_MS);

    applyLocalAwareness();
    syncAwarenessState();
    updateStatus('connecting');
    void connectWithFreshToken(false);

    return () => {
      disposed = true;
      manualReconnectRef.current = null;

      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (tokenRefreshInterval) clearInterval(tokenRefreshInterval);

      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }

      provider.awareness.off('change', syncAwarenessState);
      provider.off('status', handleStatus);
      provider.off('sync', handleSync);
      provider.off('connection-close', handleConnectionClose);
      provider.off('connection-error', handleConnectionError);

      try {
        provider.awareness.setLocalState(null);
      } catch {
        // Ignore cleanup errors if awareness was already torn down
      }

      binding.destroy();
      provider.destroy();
      doc.destroy();

      if (bindingRef.current === binding) bindingRef.current = null;
      if (providerRef.current === provider) providerRef.current = null;
      if (docRef.current === doc) docRef.current = null;

      if (styleElRef.current) {
        styleElRef.current.remove();
        styleElRef.current = null;
      }

      setParticipants([]);
    };
  }, [editor, projectId, activeFile, roomId, authLoaded, isSignedIn, getToken, updateStatus]);

  // Update Clerk identity reactively if Clerk finishes resolving after Yjs connects
  useEffect(() => {
    if (!userLoaded || !providerRef.current || !activeFile) return;
    providerRef.current.awareness.setLocalStateField('user', localUserInfo);
    providerRef.current.awareness.setLocalStateField('activeFile', activeFile);
  }, [userLoaded, localUserInfo, activeFile]);

  // Apply external file reloads (e.g. AI write_file tool RELOAD_FILE) to shared Y.Text
  useEffect(() => {
    if (externalContentVersion === lastExternalVersionRef.current) return;
    lastExternalVersionRef.current = externalContentVersion;

    const doc = docRef.current;
    if (!doc || typeof initialContent !== 'string') return;
    const yText = doc.getText('monaco');
    if (yText.toString() === initialContent) return;

    doc.transact(() => {
      yText.delete(0, yText.length);
      if (initialContent.length > 0) {
        yText.insert(0, initialContent);
      }
      doc.getMap<boolean>('meta').set('seeded', true);
    }, 'external-reload');
  }, [externalContentVersion, initialContent]);

  const onEditorMount = useCallback((mountedEditor: monaco.editor.IStandaloneCodeEditor) => {
    setEditor(mountedEditor);
    const disposable = mountedEditor.onDidDispose(() => {
      disposable.dispose();
      setEditor((prev) => (prev === mountedEditor ? null : prev));
    });
  }, []);

  const reconnect = useCallback(() => {
    manualReconnectRef.current?.();
  }, []);

  return {
    onEditorMount,
    status,
    participants,
    reconnect,
    errorMessage,
  };
}
