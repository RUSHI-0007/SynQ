"use client";

import React, { useRef, useCallback, useEffect, useState } from 'react';
import Editor, { OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { useAuth } from '@clerk/nextjs';
import { Play, FileCode2 } from 'lucide-react';
import { getApiUrl, getApiHeaders } from '@/lib/api-client';
import { useCollabEditor } from '@/features/ide/useCollabEditor';
import { PresenceAvatars } from '@/components/presence/PresenceAvatars';
import type { CollabConnectionStatus } from '@/lib/collab';

const getLanguage = (filePath: string): string => {
  const ext = filePath.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript',
    js: 'javascript', jsx: 'javascript',
    py: 'python', json: 'json',
    md: 'markdown', css: 'css',
    html: 'html', sh: 'shell',
    yaml: 'yaml', yml: 'yaml', toml: 'ini',
    lock: 'plaintext', config: 'plaintext',
  };
  return map[ext ?? ''] ?? 'plaintext';
};

const getRunCommand = (filePath: string) => {
  const ext = filePath.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'js': return `node ${filePath}`;
    case 'ts': return `npx ts-node ${filePath}`;
    case 'py': return `python3 ${filePath}`;
    case 'cpp': return `g++ ${filePath} -o output && ./output`;
    case 'sh': return `bash ${filePath}`;
    default: return `echo "Cannot auto-run .${ext} files. Please run manually in terminal."`;
  }
};

function getStatusPresentation(status: CollabConnectionStatus): {
  label: string;
  dotClass: string;
  badgeClass: string;
  clickable: boolean;
} {
  switch (status) {
    case 'synced':
      return {
        label: 'Synced',
        dotClass: 'bg-emerald-400',
        badgeClass: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
        clickable: false,
      };
    case 'connected':
      return {
        label: 'Connected',
        dotClass: 'bg-emerald-400 animate-pulse',
        badgeClass: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
        clickable: false,
      };
    case 'connecting':
      return {
        label: 'Connecting...',
        dotClass: 'bg-amber-400 animate-pulse',
        badgeClass: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
        clickable: false,
      };
    case 'reconnecting':
      return {
        label: 'Reconnecting...',
        dotClass: 'bg-amber-400 animate-pulse',
        badgeClass: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
        clickable: true,
      };
    case 'auth-error':
      return {
        label: 'Session expired',
        dotClass: 'bg-rose-400',
        badgeClass: 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25',
        clickable: true,
      };
    case 'error':
    case 'disconnected':
    default:
      return {
        label: 'Disconnected',
        dotClass: 'bg-red-400',
        badgeClass: 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/20',
        clickable: true,
      };
  }
}

interface EditorCanvasProps {
  projectId: string;
  currentUser?: any;
  activeFile: string;
  initialContent?: string;
  contentVersion?: number;
  hasRequirementsTxt?: boolean;
  onDirtyChange?: (filePath: string, isDirty: boolean) => void;
}

export const EditorCanvas: React.FC<EditorCanvasProps> = ({
  projectId,
  activeFile,
  initialContent,
  contentVersion = 0,
  hasRequirementsTxt = false,
  onDirtyChange,
}) => {
  const { getToken } = useAuth();
  const [editorInstance, setEditorInstance] = useState<editor.IStandaloneCodeEditor | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef<string>('');
  const pipInstalledRef = useRef<Set<string>>(new Set());
  const editorContainerRef = useRef<HTMLDivElement | null>(null);

  const { onEditorMount, status, participants, reconnect, errorMessage } = useCollabEditor({
    projectId,
    activeFile,
    initialContent,
    externalContentVersion: contentVersion,
  });

  useEffect(() => {
    if (typeof initialContent === 'string') {
      lastSavedRef.current = initialContent;
      if (activeFile) onDirtyChange?.(activeFile, false);
    }
  }, [activeFile, initialContent, onDirtyChange]);

  const handleRunFile = () => {
    if (!activeFile) return;

    const ext = activeFile.split('.').pop()?.toLowerCase();
    let command = getRunCommand(activeFile);

    if (ext === 'py' && hasRequirementsTxt && !pipInstalledRef.current.has(projectId)) {
      pipInstalledRef.current.add(projectId);
      command = `echo "[SYNQ] Installing Python dependencies from requirements.txt..." && pip install -r requirements.txt && ${command}`;
    }

    window.dispatchEvent(new CustomEvent('inject-terminal-command', {
      detail: `${command}\r\n`
    }));
  };

  const scheduleSave = useCallback((content: string) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    saveTimerRef.current = setTimeout(async () => {
      if (content === lastSavedRef.current) return;
      if (!activeFile) return;

      try {
        const token = await getToken();
        const res = await fetch(
          getApiUrl(`api/workspace/${projectId}/file?filePath=${encodeURIComponent(activeFile)}`),
          {
            method: 'PUT',
            headers: {
              ...getApiHeaders(token),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ content }),
          }
        );
        if (res.ok) {
          lastSavedRef.current = content;
          onDirtyChange?.(activeFile, false);
          console.log('[EditorCanvas] Auto-saved:', activeFile);
        } else {
          console.error(`[EditorCanvas] Failed to save ${activeFile}: ${res.statusText}`);
        }
      } catch (e) {
        console.error('[EditorCanvas] Auto-save failed:', e);
      }
    }, 1000);
  }, [activeFile, projectId, getToken, onDirtyChange]);

  useEffect(() => {
    if (!editorInstance || !activeFile) return;

    const disposable = editorInstance.onDidChangeModelContent(() => {
      const currentValue = editorInstance.getValue();
      onDirtyChange?.(activeFile, currentValue !== lastSavedRef.current);
      scheduleSave(currentValue);
    });

    return () => {
      disposable.dispose();
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [editorInstance, activeFile, scheduleSave, onDirtyChange]);

  const handleEditorBeforeMount = (monaco: any) => {
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
      jsx: monaco.languages.typescript.JsxEmit.React,
      allowNonTsExtensions: true,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      module: monaco.languages.typescript.ModuleKind.CommonJS,
      noEmit: true,
      esModuleInterop: true,
      reactNamespace: "React",
      target: monaco.languages.typescript.ScriptTarget.Latest,
      allowJs: true,
    });

    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });
  };

  const handleEditorDidMount: OnMount = (mounted) => {
    setEditorInstance(mounted);
    onEditorMount(mounted);

    const disposeSub = mounted.onDidDispose(() => {
      disposeSub.dispose();
      setEditorInstance((prev) => (prev === mounted ? null : prev));
    });
  };

  useEffect(() => {
    const el = editorContainerRef.current;
    if (!el || !editorInstance || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      editorInstance.layout();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [editorInstance]);

  const statusMeta = getStatusPresentation(status);

  return (
    <div className="w-full h-full flex flex-col bg-[var(--bg)]">
      {/* File Header, Presence Avatars, Connection Status & Run Button */}
      {activeFile ? (
        <div className="flex items-center justify-between gap-3 px-4 py-1.5 bg-[var(--panel)] border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 size={14} className="text-[var(--muted)] shrink-0" />
            <span className="text-[13px] font-mono text-[var(--text)] truncate">{activeFile}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PresenceAvatars participants={participants} />

            <button
              type="button"
              onClick={statusMeta.clickable ? reconnect : undefined}
              title={
                errorMessage
                  ? `${errorMessage} (Click to reconnect)`
                  : statusMeta.clickable
                    ? 'Click to reconnect Yjs collaboration'
                    : `Collaboration status: ${statusMeta.label}`
              }
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded border text-[12px] font-mono ${statusMeta.badgeClass} ${
                statusMeta.clickable ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
              <span>{statusMeta.label}</span>
            </button>

            <button
              type="button"
              onClick={handleRunFile}
              className="flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium text-[var(--bg)] bg-[var(--accent)] rounded hover:opacity-90 transition-opacity"
            >
              <Play size={12} className="fill-current" />
              Run File
            </button>
          </div>
        </div>
      ) : null}

      <div ref={editorContainerRef} className="flex-1 min-h-0 min-w-0 relative">
        {!activeFile ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--bg)] text-[var(--muted)] gap-3 select-none">
            <FileCode2 size={28} className="text-[var(--muted)] opacity-60" />
            <p className="text-[14px] font-medium text-[var(--text)]">Select a file</p>
            <p className="text-[12px] text-[var(--muted)] max-w-[260px] text-center">
              Choose a file from the explorer to start editing.
            </p>
          </div>
        ) : (
          <Editor
            key={activeFile}
            height="100%"
            language={getLanguage(activeFile)}
            path={activeFile}
            theme="vs-dark"
            options={{
              fontSize: 14,
              fontFamily: 'var(--font-jetbrains-mono), monospace',
              fontLigatures: true,
              lineHeight: 1.6,
              minimap: { enabled: false },
              roundedSelection: true,
              scrollBeyondLastLine: false,
              padding: { top: 24, bottom: 24 },
              lineNumbersMinChars: 3,
              cursorBlinking: 'smooth',
              cursorSmoothCaretAnimation: 'on',
              smoothScrolling: true,
              renderLineHighlight: 'all',
              wordWrap: 'on',
              automaticLayout: true,
            }}
            beforeMount={handleEditorBeforeMount}
            onMount={handleEditorDidMount}
          />
        )}
      </div>
    </div>
  );
};
