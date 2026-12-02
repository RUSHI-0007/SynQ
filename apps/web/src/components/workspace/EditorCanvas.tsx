"use client";

import React, { useRef, useCallback, useEffect, useState } from 'react';
import Editor, { OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { useAuth } from '@clerk/nextjs';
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
}

export const EditorCanvas: React.FC<EditorCanvasProps> = ({
  projectId,
  activeFile,
  initialContent,
  contentVersion = 0,
}) => {
  const { getToken } = useAuth();
  const [editorInstance, setEditorInstance] = useState<editor.IStandaloneCodeEditor | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef<string>('');

  const { onEditorMount, status, participants, reconnect, errorMessage } = useCollabEditor({
    projectId,
    activeFile,
    initialContent,
    externalContentVersion: contentVersion,
  });

  useEffect(() => {
    if (typeof initialContent === 'string') {
      lastSavedRef.current = initialContent;
    }
  }, [activeFile, initialContent]);

  const handleRunFile = () => {
    if (!activeFile) return;

    const command = getRunCommand(activeFile);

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
          console.log('[EditorCanvas] Auto-saved:', activeFile);
        } else {
          console.error(`[EditorCanvas] Failed to save ${activeFile}: ${res.statusText}`);
        }
      } catch (e) {
        console.error('[EditorCanvas] Auto-save failed:', e);
      }
    }, 1000);
  }, [activeFile, projectId, getToken]);

  useEffect(() => {
    if (!editorInstance || !activeFile) return;

    const disposable = editorInstance.onDidChangeModelContent(() => {
      const currentValue = editorInstance.getValue();
      scheduleSave(currentValue);
    });

    return () => {
      disposable.dispose();
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [editorInstance, activeFile, scheduleSave]);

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

  const statusMeta = getStatusPresentation(status);

  return (
    <div className="w-full h-full flex flex-col pt-[60px]" style={{ backgroundColor: '#050505' }}>
      {/* File Header, Presence Avatars, Connection Status & Smart Run Button */}
      {activeFile ? (
        <div className="flex items-center justify-between gap-3 px-6 py-2 bg-[#0a0a0c] border-b border-white/5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center justify-center w-6 h-6 rounded bg-white/5 border border-white/10 shrink-0">
              <span className="text-[10px] font-bold text-zinc-400 uppercase">{activeFile.split('.').pop()?.substring(0, 3)}</span>
            </div>
            <span className="text-sm font-mono text-zinc-300 truncate">{activeFile}</span>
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
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono transition-colors ${statusMeta.badgeClass} ${
                statusMeta.clickable ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
              <span>{statusMeta.label}</span>
            </button>

            <button
              onClick={handleRunFile}
              className="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 rounded-md hover:bg-emerald-400/20 transition-all shadow-[0_0_10px_rgba(52,211,153,0.1)] hover:shadow-[0_0_15px_rgba(52,211,153,0.3)] active:scale-95 outline-none focus:ring-2 focus:ring-emerald-400/30"
            >
              ▶ Run File
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex-1 min-h-0 relative">
        {!activeFile ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#050505] text-zinc-500 gap-4 select-none">
            <div className="w-20 h-20 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-2 shadow-2xl">
              <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-600">
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <line x1="10" y1="9" x2="8" y2="9"></line>
              </svg>
            </div>
            <p className="text-lg font-medium text-zinc-400">Select a file</p>
            <p className="text-sm text-zinc-600 max-w-[250px] text-center leading-relaxed">Choose a file from the sidebar to open the SynQ collaborative editor.</p>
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
              fontFamily: '"Fira Code", "JetBrains Mono", Menlo, Monaco, Consolas, "Courier New", monospace',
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
              wordWrap: 'on'
            }}
            beforeMount={handleEditorBeforeMount}
            onMount={handleEditorDidMount}
          />
        )}
      </div>
    </div>
  );
};
