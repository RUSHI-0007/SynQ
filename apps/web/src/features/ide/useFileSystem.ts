import { useState, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@clerk/nextjs';
import { FileNode } from '@hackathon/shared-types';
import type * as monaco from 'monaco-editor';
import { getApiUrl, getApiHeaders } from '@/lib/api-client';
import { getCollabRoomId } from '@/lib/collab';

export interface UseFileSystemReturn {
  tree: FileNode[];
  activeFile: string | null;
  activeContent: string;
  contentVersion: number;
  roomId: string;
  openFile: (path: string, force?: boolean) => Promise<void>;
  loading: boolean;
  treeLoading: boolean;
  reconnecting: boolean;
  error: string | null;
  setEditorRef: (editor: monaco.editor.IStandaloneCodeEditor | null) => void;
  createFile: (path: string) => Promise<void>;
  deleteFile: (path: string) => Promise<void>;
  renameFile: (oldPath: string, newPath: string) => Promise<void>;
}

function isReconnectingResponse(status: number, body: any): boolean {
  return (
    status === 503 ||
    body?.status === 'reconnecting' ||
    body?.code === 'ENVIRONMENT_RECONNECTING'
  );
}

export function useFileSystem(projectId: string): UseFileSystemReturn {
  const { getToken } = useAuth();

  const [tree, setTree] = useState<FileNode[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [activeContent, setActiveContent] = useState<string>(
    '// Select a file from the sidebar to start editing.'
  );
  const [contentVersion, setContentVersion] = useState(0);
  const [roomId, setRoomId] = useState<string>(() => getCollabRoomId(projectId));
  const [treeLoading, setTreeLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  const setEditorRef = useCallback((editor: monaco.editor.IStandaloneCodeEditor | null) => {
    editorRef.current = editor;
  }, []);

  const fetchTree = useCallback(
    async (silent = false) => {
      if (!projectId) return;
      if (!silent) setTreeLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const res = await fetch(getApiUrl(`api/fs/${projectId}/tree`), {
          headers: getApiHeaders(token),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: res.statusText }));
          if (isReconnectingResponse(res.status, body)) {
            setReconnecting(true);
            return;
          }
          throw new Error(body.error || `Failed to fetch file tree (${res.status})`);
        }
        const data = await res.json();
        setReconnecting(false);
        setTree(data as FileNode[]);
      } catch (err: any) {
        setError(err.message);
      } finally {
        if (!silent) setTreeLoading(false);
      }
    },
    [projectId, getToken]
  );

  // Fetch file tree on mount and poll periodically (faster while reconnecting)
  useEffect(() => {
    fetchTree(false);

    const pollMs = reconnecting ? 2000 : 5000;
    const interval = setInterval(() => fetchTree(true), pollMs);
    return () => clearInterval(interval);
  }, [fetchTree, reconnecting]);

  const openFile = useCallback(
    async (path: string, force = false) => {
      if (!path) {
        setActiveFile(null);
        setActiveContent('// Select a file from the sidebar to start editing.');
        setRoomId(getCollabRoomId(projectId));
        return;
      }
      if (path === activeFile && !force) return;
      setLoading(true);
      setError(null);

      try {
        const token = await getToken();
        const res = await fetch(
          getApiUrl(`api/workspace/${projectId}/file?filePath=${encodeURIComponent(path)}`),
          { headers: getApiHeaders(token) }
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: res.statusText }));
          if (isReconnectingResponse(res.status, body)) {
            setReconnecting(true);
            return;
          }
          throw new Error(body.error || `Failed to read file (${res.status})`);
        }

        const json = await res.json();
        setReconnecting(false);
        const content: string = typeof json === 'string' ? json : json.content ?? '';

        if (editorRef.current) {
          const model = editorRef.current.getModel();
          if (model) {
            model.setValue(content);
          }
        }

        setActiveContent(content);
        if (force) {
          setContentVersion((v) => v + 1);
        }
        setActiveFile(path);
        setRoomId(getCollabRoomId(projectId, path));
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [projectId, activeFile, getToken]
  );

  const createFile = useCallback(
    async (path: string) => {
      const token = await getToken();
      const res = await fetch(getApiUrl(`api/workspace/${projectId}/files`), {
        method: 'POST',
        headers: { ...getApiHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (isReconnectingResponse(res.status, body)) {
          setReconnecting(true);
          throw new Error('Environment reconnecting... Please retry in a moment.');
        }
        throw new Error(body.error || 'Failed to create file');
      }
      await fetchTree(true);
    },
    [projectId, getToken, fetchTree]
  );

  const deleteFile = useCallback(
    async (path: string) => {
      const token = await getToken();
      const res = await fetch(
        getApiUrl(`api/workspace/${projectId}/files?filePath=${encodeURIComponent(path)}`),
        {
          method: 'DELETE',
          headers: getApiHeaders(token),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (isReconnectingResponse(res.status, body)) {
          setReconnecting(true);
          throw new Error('Environment reconnecting... Please retry in a moment.');
        }
        throw new Error(body.error || 'Failed to delete file');
      }
      await fetchTree(true);
    },
    [projectId, getToken, fetchTree]
  );

  const renameFile = useCallback(
    async (oldPath: string, newPath: string) => {
      const token = await getToken();
      const res = await fetch(getApiUrl(`api/workspace/${projectId}/files`), {
        method: 'PATCH',
        headers: { ...getApiHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPath, newPath }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (isReconnectingResponse(res.status, body)) {
          setReconnecting(true);
          throw new Error('Environment reconnecting... Please retry in a moment.');
        }
        throw new Error(body.error || 'Failed to rename file');
      }
      await fetchTree(true);
    },
    [projectId, getToken, fetchTree]
  );

  return {
    tree,
    activeFile,
    activeContent,
    contentVersion,
    roomId,
    openFile,
    loading,
    treeLoading,
    reconnecting,
    error,
    setEditorRef,
    createFile,
    deleteFile,
    renameFile,
  };
}
