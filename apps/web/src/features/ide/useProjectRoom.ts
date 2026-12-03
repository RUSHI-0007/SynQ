'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { useAuth, useUser } from '@clerk/nextjs';
import { getWsUrl } from '@/lib/api-client';
import {
  CollabConnectionStatus,
  PresenceParticipant,
  getCollabRoomId,
  getUserCursorColor,
  sanitizeHexColor,
} from '@/lib/collab';

export interface MergeSignal {
  requestId: string;
  status: 'pending' | 'accepted' | 'merged' | 'rejected' | 'failed';
  authorId?: string | undefined;
  authorName?: string | undefined;
  ts: number;
  nonce: string;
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

function collectRoomParticipants(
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
      activeFile: typeof state.activeFile === 'string' && state.activeFile ? state.activeFile : undefined,
      isLocal,
    };

    const existing = byIdentity.get(identityKey);
    if (!existing || isLocal || (candidate.activeFile && !existing.activeFile)) {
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
 * Maintains a persistent project-wide Yjs presence + lightweight broadcast channel
 * so active collaborators in the same sandbox appear immediately regardless of
 * which file (or no file) each user currently has open, and so merge proposals/votes
 * notify all connected sandbox peers in real time.
 */
export function useProjectRoom(
  projectId: string,
  activeFile: string | null,
  onMergeSignal?: (signal: MergeSignal) => void
) {
  const { user, isLoaded: userLoaded } = useUser();
  const { isLoaded: authLoaded, isSignedIn, getToken } = useAuth();

  const [participants, setParticipants] = useState<PresenceParticipant[]>([]);
  const [status, setStatus] = useState<CollabConnectionStatus>('connecting');

  const docRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const onMergeSignalRef = useRef(onMergeSignal);
  onMergeSignalRef.current = onMergeSignal;
  const activeFileRef = useRef<string | null>(activeFile);
  activeFileRef.current = activeFile;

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

  useEffect(() => {
    if (!projectId || !authLoaded) return;

    let disposed = false;
    let authRetryCount = 0;
    let lastTokenFetchedAt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let tokenRefreshInterval: ReturnType<typeof setInterval> | null = null;

    const roomId = getCollabRoomId(projectId);
    const doc = new Y.Doc();
    docRef.current = doc;

    let provider: WebsocketProvider;
    try {
      const wsBaseUrl = getWsUrl('api/ws');
      provider = new WebsocketProvider(wsBaseUrl, encodeURIComponent(roomId), doc, {
        connect: false,
        maxBackoffTime: 5000,
      });
    } catch {
      setStatus('error');
      doc.destroy();
      docRef.current = null;
      return;
    }

    providerRef.current = provider;
    const mergeEventsMap = doc.getMap<MergeSignal>('merge-events');

    const applyLocalAwareness = () => {
      if (disposed) return;
      provider.awareness.setLocalStateField('user', localUserRef.current);
      provider.awareness.setLocalStateField('activeFile', activeFileRef.current || '');
    };

    const syncAwareness = () => {
      if (disposed) return;
      const states = provider.awareness.getStates() as Map<number, Record<string, any>>;
      setParticipants(collectRoomParticipants(states, doc.clientID));
    };

    const handleMergeEventChange = (
      _event: Y.YMapEvent<MergeSignal>,
      transaction: Y.Transaction
    ) => {
      if (disposed || transaction.local) return;
      const signal = mergeEventsMap.get('latest');
      if (signal && onMergeSignalRef.current) {
        onMergeSignalRef.current(signal);
      }
    };

    mergeEventsMap.observe(handleMergeEventChange);

    const connectWithFreshToken = async (skipCache = false) => {
      if (disposed) return;
      try {
        const token = isSignedIn
          ? await getToken(skipCache ? { skipCache: true } : undefined)
          : null;
        if (disposed) return;

        if (isSignedIn && !token) {
          setStatus('auth-error');
          return;
        }

        lastTokenFetchedAt = Date.now();
        provider.url = buildWsRoomUrl(roomId, token);
        provider.connect();
      } catch {
        if (!disposed) setStatus('disconnected');
      }
    };

    provider.on('status', (evt: { status: 'connected' | 'disconnected' | 'connecting' }) => {
      if (disposed) return;
      if (evt.status === 'connected') {
        authRetryCount = 0;
        setStatus((prev) => (prev === 'synced' ? 'synced' : 'connected'));
        applyLocalAwareness();
        syncAwareness();
      } else if (evt.status === 'connecting') {
        setStatus('connecting');
      } else {
        setStatus('disconnected');
      }
    });

    provider.on('sync', (isSynced: boolean) => {
      if (disposed) return;
      if (isSynced) {
        setStatus('synced');
        applyLocalAwareness();
        syncAwareness();
      }
    });

    provider.on('connection-close', (event: CloseEvent | null) => {
      if (disposed) return;
      if (event?.code === WS_CODE_TOKEN_AUTH) {
        provider.disconnect();
        if (authRetryCount >= MAX_AUTH_RETRIES) {
          setStatus('auth-error');
          return;
        }
        authRetryCount += 1;
        setStatus('reconnecting');
        const delayMs = Math.min(4000, 600 * authRetryCount);
        reconnectTimer = setTimeout(() => connectWithFreshToken(true), delayMs);
        return;
      }

      setStatus('reconnecting');
      if (Date.now() - lastTokenFetchedAt > TOKEN_REFRESH_INTERVAL_MS) {
        provider.disconnect();
        reconnectTimer = setTimeout(() => connectWithFreshToken(false), 400);
      }
    });

    provider.awareness.on('change', syncAwareness);
    applyLocalAwareness();
    syncAwareness();
    connectWithFreshToken(false);

    if (isSignedIn) {
      tokenRefreshInterval = setInterval(async () => {
        if (disposed || !providerRef.current) return;
        try {
          const fresh = await getToken();
          if (!disposed && fresh && providerRef.current) {
            lastTokenFetchedAt = Date.now();
            providerRef.current.url = buildWsRoomUrl(roomId, fresh);
          }
        } catch {
          // Non-fatal
        }
      }, TOKEN_REFRESH_INTERVAL_MS);
    }

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (tokenRefreshInterval) clearInterval(tokenRefreshInterval);
      mergeEventsMap.unobserve(handleMergeEventChange);
      provider.awareness.off('change', syncAwareness);
      try {
        provider.awareness.setLocalState(null);
      } catch {
        // Ignore awareness cleanup errors
      }
      provider.destroy();
      doc.destroy();
      providerRef.current = null;
      docRef.current = null;
    };
  }, [projectId, authLoaded, isSignedIn, getToken]);

  useEffect(() => {
    if (!userLoaded || !providerRef.current) return;
    providerRef.current.awareness.setLocalStateField('user', localUserInfo);
    providerRef.current.awareness.setLocalStateField('activeFile', activeFile || '');
  }, [userLoaded, localUserInfo, activeFile]);

  const notifyMergeEvent = useCallback(
    (payload: Omit<MergeSignal, 'ts' | 'nonce'>) => {
      const doc = docRef.current;
      if (!doc) return;
      const mergeEventsMap = doc.getMap<MergeSignal>('merge-events');
      mergeEventsMap.set('latest', {
        ...payload,
        ts: Date.now(),
        nonce: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
    },
    []
  );

  return {
    roomParticipants: participants,
    roomStatus: status,
    notifyMergeEvent,
  };
}
