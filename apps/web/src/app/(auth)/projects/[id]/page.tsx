"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useUser, useAuth } from "@clerk/nextjs";
import { useFileSystem } from "@/features/ide/useFileSystem";
import { useTeammates } from "@/features/ide/useTeammates";
import { useProjectRoom, type MergeSignal } from "@/features/ide/useProjectRoom";
import { useConsensus } from "@/features/merge/useConsensus";
import { VoiceRoom } from "@/features/voice/VoiceRoom";
import { InviteButton } from "@/features/projects/InviteButton";
import { PresenceAvatars } from "@/components/presence/PresenceAvatars";
import { AiMessageBody, type AiToolAction } from "@/components/workspace/AiMessageBody";
import type { MergeRequest } from "@/components/workspace/MergeModal";
import type { CollabConnectionStatus, PresenceParticipant } from "@/lib/collab";
import { supabase } from "@/lib/supabase";
import { FileNode } from "@hackathon/shared-types";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  FileCode2,
  FilePlus,
  Folder,
  FolderOpen,
  GitBranch,
  LayoutGrid,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from "lucide-react";
import "@/app/redesign/redesign.css";

// Dynamic imports for browser-only APIs
const EditorCanvas = dynamic(
  () => import("@/components/workspace/EditorCanvas").then(m => m.EditorCanvas),
  { ssr: false, loading: () => <div className="w-full h-full bg-[#050505] animate-pulse" /> }
);
const FloatingTerminal = dynamic(
  () => import("@/components/workspace/FloatingTerminal").then(m => m.FloatingTerminal),
  { ssr: false }
);
const MergeModal = dynamic(
  () => import("@/components/workspace/MergeModal").then(m => m.MergeModal),
  { ssr: false }
);

function getIconBg(filename: string) {
  if(filename.endsWith('.tsx')||filename.endsWith('.jsx')) return '#1a6fc4';
  if(filename.endsWith('.ts')) return '#2f74c0';
  if(filename.endsWith('.js')) return '#8a6000';
  if(filename.endsWith('.json')) return '#8b0000';
  if(filename.endsWith('.css')) return '#264de4';
  if(filename.endsWith('.md')) return '#555';
  if(filename.endsWith('.py')) return '#3776AB';
  return '#444';
}

function getIconChars(filename: string) {
  if(filename.endsWith('.tsx')||filename.endsWith('.jsx')) return '⚛';
  if(filename.endsWith('.ts')) return 'TS';
  if(filename.endsWith('.js')) return 'JS';
  if(filename.endsWith('.json')) return '{}';
  if(filename.endsWith('.css')) return 'CSS';
  if(filename.endsWith('.md')) return 'MD';
  if(filename.endsWith('.py')) return 'PY';
  return '◌';
}

export default function WorkspacePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { user } = useUser();
  const { getToken } = useAuth();
  const userName = user?.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : user?.username || 'Anonymous';
  const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || '';

  // Preview URL — E2B host URL for the active sandbox port
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewPort, setPreviewPort] = useState<string>('3000');
  const [previewKey, setPreviewKey] = useState<number>(0);

  const fetchPreviewUrl = React.useCallback(async (portOverride?: number) => {
    try {
      const token = await getToken();
      const { getApiUrl, getApiHeaders } = await import('@/lib/api-client');
      const query = portOverride ? `?port=${portOverride}` : '';
      const previewRes = await fetch(getApiUrl(`api/containers/${params.id}/preview${query}`), {
        headers: getApiHeaders(token),
      });
      if (previewRes.ok) {
        const previewData = await previewRes.json();
        if (previewData.previewUrl) {
          setPreviewUrl(previewData.previewUrl);
          if (previewData.port) setPreviewPort(String(previewData.port));
          return;
        }
      }

      const res = await fetch(getApiUrl(`api/projects/${params.id}`), { headers: getApiHeaders(token) });
      if (res.ok) {
        const data = await res.json();
        if (data.previewUrl || data.previewurl) setPreviewUrl(data.previewUrl || data.previewurl);
      }
    } catch { /* silent — preview just stays hidden until sandbox is ready */ }
  }, [params.id, getToken]);

  useEffect(() => {
    fetchPreviewUrl();
  }, [fetchPreviewUrl]);

  const { tree, activeFile, activeContent, contentVersion, openFile, loading, treeLoading, reconnecting, createFile, deleteFile, renameFile } = useFileSystem(params.id);

  // Refresh preview URL once environment finishes booting/reconnecting
  const wasReconnectingRef = React.useRef(false);
  useEffect(() => {
    if (reconnecting) {
      wasReconnectingRef.current = true;
      return;
    }
    if (wasReconnectingRef.current || !previewUrl) {
      wasReconnectingRef.current = false;
      fetchPreviewUrl();
    }
  }, [reconnecting, previewUrl, fetchPreviewUrl]);
  const { teammates, refreshTeammates } = useTeammates(params.id);
  const { proposeMerge, loading: isProposing } = useConsensus(params.id);
  const [projectOwnerId, setProjectOwnerId] = useState<string | null>(null);
  const [pendingMergeRequest, setPendingMergeRequest] = useState<MergeRequest | null>(null);
  const seenProposalIdsRef = React.useRef<Set<string>>(new Set());
  const trackedRequestIdRef = React.useRef<string | null>(null);

  // Redesign States
  const [currentMode, setCurrentMode] = useState<"code" | "design" | "preview">("code");
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activePanel, setActivePanel] = useState<'explorer' | 'layout' | 'git' | 'settings' | null>('explorer');

  const isSandboxOwner = React.useMemo(() => {
    if (!user?.id) return false;
    if (projectOwnerId) return projectOwnerId === user.id;
    return teammates.some((t) => t.id === user.id && t.role === 'owner');
  }, [user?.id, projectOwnerId, teammates]);

  useEffect(() => {
    let cancelled = false;
    async function loadProjectMeta() {
      try {
        const token = await getToken();
        const { getApiUrl, getApiHeaders } = await import('@/lib/api-client');
        const res = await fetch(getApiUrl(`api/projects/${params.id}`), {
          headers: getApiHeaders(token),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const owner = data.ownerId || data.ownerid || null;
        if (!cancelled && owner) setProjectOwnerId(owner);
      } catch {
        // Fallback to teammates owner check
      }
    }
    loadProjectMeta();
    return () => {
      cancelled = true;
    };
  }, [params.id, getToken]);

  // Derive sorted teammates bringing current user to the front
  const sortedTeammates = React.useMemo(() => {
    if (!user) return teammates;
    const isMe = (t: any) => t.id === user.id;
    return [...teammates].sort((a, b) => (isMe(a) ? -1 : isMe(b) ? 1 : 0));
  }, [teammates, user]);
  const [toastMsg, setToastMsg] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set(["src", "app"]));
  const [aiOpen, setAiOpen] = useState(false);
  const [activePresence, setActivePresence] = useState<any[]>([]);
  const [collabStatus, setCollabStatus] = useState<CollabConnectionStatus>('connecting');
  const [dirtyFiles, setDirtyFiles] = useState<Set<string>>(new Set());

  const handleDirtyChange = React.useCallback((filePath: string, isDirty: boolean) => {
    setDirtyFiles((prev) => {
      const has = prev.has(filePath);
      if (has === isDirty) return prev;
      const next = new Set(prev);
      if (isDirty) next.add(filePath);
      else next.delete(filePath);
      return next;
    });
  }, []);

  const hasRequirementsTxt = React.useMemo(() => {
    const walk = (nodes: FileNode[]): boolean =>
      nodes.some((n) =>
        n.type === 'file'
          ? n.name === 'requirements.txt' || n.path === 'requirements.txt'
          : Boolean(n.children && walk(n.children))
      );
    return walk(tree);
  }, [tree]);
  
  // File Operations State
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [creatingFileParent, setCreatingFileParent] = useState<string | null>(null);
  const [createValue, setCreateValue] = useState("");
  
  // Real App States
  const [mergeOpen, setMergeOpen] = useState(false);
  const [isTerminalVisible, setIsTerminalVisible] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileAiOpen, setMobileAiOpen] = useState(false);
  const [mobileMode, setMobileMode] = useState<'code' | 'preview'>('code');

  // GitHub Prompt Modal (replaces window.prompt — blocked on iOS)
  const [ghPrompt, setGhPrompt] = useState<{
    open: boolean;
    owner: string;
    repo: string;
    submitting: boolean;
  }>({ open: false, owner: 'rushi-codehub', repo: 'hackathon-demo-repo', submitting: false });
  
  // AI Chat State
  const [aiTyping, setAiTyping] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [aiError, setAiError] = useState<string | null>(null);
  const aiBodyRef = React.useRef<HTMLDivElement | null>(null);
  const isUserScrolledUpRef = React.useRef(false);
  const [aiMessages, setAiMessages] = useState<Array<{
    id: string;
    sender: string;
    senderInitials: string;
    time: string;
    content: string;
    reasoning: boolean;
    diff: boolean;
    isUser: boolean;
    role?: 'user' | 'ai';
    isError?: boolean;
    actions?: AiToolAction[];
  }>>([
    {
      id: "1",
      sender: "SYNQ AI",
      senderInitials: "S",
      time: "just now",
      content: "I'm connected to your live codebase. How can I help you build today?",
      reasoning: false,
      diff: false,
      isUser: false
    }
  ]);

  // Cmd/Ctrl+I shortcut to toggle AI Assistant
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setAiOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-scroll AI chat to newest message unless user scrolled up
  useEffect(() => {
    const el = aiBodyRef.current;
    if (!el || isUserScrolledUpRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [aiMessages, aiTyping]);

  const handleAiBodyScroll = () => {
    const el = aiBodyRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isUserScrolledUpRef.current = distanceFromBottom > 40;
  };

  const handleClearAiChat = () => {
    setAiError(null);
    isUserScrolledUpRef.current = false;
    setAiMessages([
      {
        id: Date.now().toString(),
        sender: "SYNQ AI",
        senderInitials: "S",
        time: "just now",
        content: "Chat cleared. How can I help you build?",
        reasoning: false,
        diff: false,
        isUser: false,
      },
    ]);
  };

  // Keep open tabs synced with activeFile selection from useFileSystem
  useEffect(() => {
    if (activeFile && !openTabs.includes(activeFile)) {
      setOpenTabs(prev => [...prev, activeFile]);
    }
  }, [activeFile, openTabs]);

  // Listen for Monaco Yjs Presence and connection status
  useEffect(() => {
    const handlePresence = (e: any) => {
      setActivePresence(e.detail || []);
    };
    const handleCollabStatus = (e: any) => {
      if (e.detail?.status) {
        setCollabStatus(e.detail.status);
      }
    };
    window.addEventListener('ide-presence', handlePresence);
    window.addEventListener('ide-collab-status', handleCollabStatus);
    return () => {
      window.removeEventListener('ide-presence', handlePresence);
      window.removeEventListener('ide-collab-status', handleCollabStatus);
    };
  }, []);

  const showToast = React.useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    setTimeout(() => setToastVisible(false), 3000);
  }, []);

  const refreshMergeRequests = React.useCallback(async (autoOpenIfNew = true) => {
    try {
      const token = await getToken();
      const { getApiUrl, getApiHeaders } = await import('@/lib/api-client');
      const res = await fetch(getApiUrl(`api/merge/requests/${params.id}`), {
        headers: getApiHeaders(token),
      });
      if (!res.ok) return;
      const list: MergeRequest[] = await res.json();
      const active = list.find((r) => r.status === 'pending' || r.status === 'accepted') || null;

      if (active) {
        trackedRequestIdRef.current = active.id;
        setPendingMergeRequest(active);
        if (autoOpenIfNew && !seenProposalIdsRef.current.has(active.id)) {
          seenProposalIdsRef.current.add(active.id);
          refreshTeammates();
          setMergeOpen(true);
          showToast('Merge proposed — team vote required');
        }
        return;
      }

      const prevTrackedId = trackedRequestIdRef.current;
      if (prevTrackedId) {
        const resolved = list.find((r) => r.id === prevTrackedId);
        trackedRequestIdRef.current = null;
        if (resolved && (resolved.status === 'merged' || resolved.status === 'rejected' || resolved.status === 'failed')) {
          setPendingMergeRequest(resolved);
          showToast(
            resolved.status === 'merged'
              ? 'Merge approved by all teammates and pushed to GitHub!'
              : resolved.status === 'rejected'
                ? 'Merge proposal was rejected.'
                : 'Merge push failed.'
          );
          setTimeout(() => {
            setPendingMergeRequest((cur) => (cur?.id === resolved.id ? null : cur));
            setMergeOpen(false);
          }, 2500);
          return;
        }
      }

      setPendingMergeRequest(null);
    } catch {
      // Silent retry on next cycle
    }
  }, [params.id, getToken, refreshTeammates, showToast]);

  const handleMergeSignal = React.useCallback((_signal: MergeSignal) => {
    refreshMergeRequests(true);
  }, [refreshMergeRequests]);

  const { roomParticipants, roomStatus, notifyMergeEvent } = useProjectRoom(
    params.id,
    activeFile,
    handleMergeSignal
  );

  // Keep teammates synced whenever project-room peer count changes
  const prevRoomCountRef = React.useRef(0);
  useEffect(() => {
    if (roomParticipants.length !== prevRoomCountRef.current) {
      prevRoomCountRef.current = roomParticipants.length;
      if (roomParticipants.length > 0) {
        refreshTeammates();
      }
    }
  }, [roomParticipants.length, refreshTeammates]);

  // Initial fetch + Supabase Realtime + resilient polling for sandbox-wide merge alerts
  useEffect(() => {
    refreshMergeRequests(true);

    const interval = setInterval(() => {
      refreshMergeRequests(true);
    }, 5000);

    const mergeChannel = supabase
      .channel(`workspace-merge-${params.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'merge_requests', filter: `project_id=eq.${params.id}` },
        () => refreshMergeRequests(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'merge_votes' },
        () => refreshMergeRequests(false)
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(mergeChannel);
    };
  }, [params.id, refreshMergeRequests]);

  // Combine project-wide room presence and file-level editor presence so top-right & sidebar
  // accurately count all active teammates in the sandbox regardless of open file.
  const combinedLivePresence = React.useMemo<PresenceParticipant[]>(() => {
    const byKey = new Map<string, PresenceParticipant>();

    const upsert = (candidate: PresenceParticipant) => {
      const key = candidate.id || candidate.name.toLowerCase();
      if (!key) return;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, candidate);
      } else {
        byKey.set(key, {
          ...existing,
          ...candidate,
          avatarUrl: candidate.avatarUrl || existing.avatarUrl,
          activeFile: candidate.activeFile || existing.activeFile,
          isLocal: Boolean(existing.isLocal || candidate.isLocal),
        });
      }
    };

    roomParticipants.forEach(upsert);

    activePresence.forEach((p, idx) => {
      if (!p?.user?.name) return;
      upsert({
        clientId: 1000 + idx,
        id: p.user?.id,
        name: String(p.user.name),
        color: p.user.color || '#58a6ff',
        avatarUrl: p.user.avatarUrl,
        activeFile: p.activeFile || undefined,
        isLocal: Boolean(user?.id && p.user?.id === user.id),
      });
    });

    return Array.from(byKey.values());
  }, [roomParticipants, activePresence, user?.id]);

  const handleProposeMerge = async () => {
    if (!user) return;
    if (pendingMergeRequest && (pendingMergeRequest.status === 'pending' || pendingMergeRequest.status === 'accepted')) {
      setMergeOpen(true);
      return;
    }
    if (!isSandboxOwner) {
      showToast('Only the sandbox owner can propose a merge.');
      return;
    }
    // Open native in-UI modal — window.prompt() is blocked on iOS Safari
    setGhPrompt(p => ({ ...p, open: true, submitting: false }));
  };

  const handleGhPromptSubmit = async () => {
    if (!user) return;
    const owner = ghPrompt.owner.trim();
    const repo = ghPrompt.repo.trim();
    if (!owner || !repo) return;
    setGhPrompt(p => ({ ...p, submitting: true }));
    try {
      const created = await proposeMerge(user.id, owner, repo) as unknown as MergeRequest;
      setGhPrompt(p => ({ ...p, open: false, submitting: false }));
      if (created?.id) {
        seenProposalIdsRef.current.add(created.id);
        trackedRequestIdRef.current = created.id;
        setPendingMergeRequest(created);
        notifyMergeEvent({
          requestId: created.id,
          status: created.status || 'pending',
          authorId: user.id,
          authorName: userName,
        });
      }
      setMergeOpen(true);
      refreshMergeRequests(false);
    } catch (err: any) {
      console.error('Failed to propose merge:', err);
      setGhPrompt(p => ({ ...p, submitting: false }));
      showToast(err?.message || 'Failed to propose merge');
    }
  };

  const handleCreateSubmit = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault(); // Prevent onBlur from firing after Enter
      const val = (e.target as HTMLInputElement).value.trim();
      const fullPath = creatingFileParent ? `${creatingFileParent}/${val}` : val;
      setCreatingFileParent(null); // Close input immediately
      setCreateValue("");
      if (fullPath) {
        try {
          await createFile(fullPath);
          await openFile(fullPath);
          showToast(`✓ Created: ${fullPath}`);
        } catch(err: any) {
          showToast(err.message || 'Creation failed');
        }
      }
    } else if (e.key === "Escape") {
      setCreatingFileParent(null);
      setCreateValue("");
    }
  };

  const handleRenameSubmit = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && renamingPath) {
      if (renameValue) {
        const parentDir = renamingPath.substring(0, renamingPath.lastIndexOf('/'));
        const newFullPath = parentDir ? `${parentDir}/${renameValue}` : renameValue;
        try {
          await renameFile(renamingPath, newFullPath);
          showToast("Renamed successfully");
        } catch(err: any) {
          showToast(err.message || 'Rename failed');
        }
      }
      setRenamingPath(null);
    } else if (e.key === "Escape") {
      setRenamingPath(null);
    }
  };

  const handleDelete = async (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    if(confirm(`Are you sure you want to delete ${path}?`)) {
      try {
        await deleteFile(path);
        showToast("Deleted successfully");
        if (activeFile === path) openFile(''); // empty
      } catch(err: any) {
        showToast(err.message || 'Delete failed');
      }
    }
  };

  const toggleDir = (path: string) => {
    const next = new Set(expandedDirs);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setExpandedDirs(next);
  };

  const handleTabClose = (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    const nextTabs = openTabs.filter(t => t !== path);
    setOpenTabs(nextTabs);
    if (nextTabs.length === 0) {
      openFile('');
    } else if (activeFile === path) {
      openFile(nextTabs[nextTabs.length - 1]!);
    }
  };

  const handleAISend = async () => {
    if (!aiInput.trim() || aiTyping) return;

    const userMessageContent = aiInput.trim();
    setAiInput("");
    setAiError(null);

    const newUserMessage = {
      id: Date.now().toString(),
      sender: "You",
      senderInitials: userName.substring(0, 1).toUpperCase(),
      time: "just now",
      content: userMessageContent,
      reasoning: false,
      diff: false,
      isUser: true,
      role: 'user' as const
    };

    const historyForRequest = [
      ...aiMessages.filter(m => !m.isError),
      newUserMessage,
    ];

    setAiMessages(prev => [...prev, newUserMessage]);
    setAiTyping(true);

    const aiMessageId = (Date.now() + 1).toString();
    let createdAiMessage = false;

    try {
      const token = await getToken();
      const { getApiUrl, getApiHeaders } = await import('@/lib/api-client');

      const res = await fetch(getApiUrl(`api/ai/chat`), {
        method: 'POST',
        headers: {
          ...getApiHeaders(token),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messages: historyForRequest,
          context: {
            projectId: params.id,
            activeFile,
            fileContent: activeContent,
            tree
          }
        })
      });

      if (!res.ok) {
        const contentType = res.headers.get('content-type') || '';
        let errorMsg = `SYNQ AI request failed (${res.status})`;
        if (contentType.includes('application/json')) {
          const errBody = await res.json().catch(() => null);
          errorMsg = errBody?.error?.message || errBody?.error || errorMsg;
        } else {
          const errText = await res.text().catch(() => '');
          if (errText.trim()) {
            errorMsg = errText.trim().slice(0, 240);
          }
        }
        throw new Error(errorMsg);
      }

      if (!res.body) throw new Error("No ReadableStream available");

      setAiTyping(false);

      setAiMessages(prev => [
        ...prev,
        {
          id: aiMessageId,
          sender: "SYNQ AI",
          senderInitials: "S",
          time: "just now",
          content: "",
          reasoning: false,
          diff: false,
          isUser: false,
          role: 'ai',
          actions: []
        }
      ]);
      createdAiMessage = true;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let done = false;
      let sseBuffer = "";
      let streamedResponse = "";
      let streamError: string | null = null;
      const toolActions: AiToolAction[] = [];
      const MAX_TOOL_STEPS = 5;

      const handleEventBlock = (block: string) => {
        const dataLines = block
          .split(/\r?\n/)
          .filter(l => l.startsWith('data: '))
          .map(l => l.slice(6));

        if (dataLines.length === 0) return;
        const dataStr = dataLines.join('\n').trim();
        if (!dataStr) return;
        if (dataStr === '[DONE]') {
          done = true;
          return;
        }

        try {
          const parsed = JSON.parse(dataStr);
          if (parsed.text) {
            streamedResponse += parsed.text;
            setAiMessages(prev =>
              prev.map(m => m.id === aiMessageId ? { ...m, content: streamedResponse } : m)
            );
          } else if (parsed.action === 'EXEC_START') {
            if (toolActions.length >= MAX_TOOL_STEPS) {
              streamError = `Stopped after ${MAX_TOOL_STEPS} tool steps to prevent a loop.`;
              setAiError(streamError);
              done = true;
              return;
            }
            toolActions.push({ type: 'exec', tool: parsed.tool, path: parsed.path, status: 'running' });
            setAiMessages(prev =>
              prev.map(m => m.id === aiMessageId ? { ...m, actions: [...toolActions] } : m)
            );
          } else if (parsed.action === 'RELOAD_FILE') {
            const idx = toolActions.findIndex(a => a.path === parsed.path && a.status === 'running');
            if (idx !== -1) {
              toolActions[idx] = { ...toolActions[idx]!, type: 'reload', status: 'done' };
            } else {
              toolActions.push({ type: 'reload', path: parsed.path, status: 'done' });
            }
            setAiMessages(prev =>
              prev.map(m => m.id === aiMessageId ? { ...m, actions: [...toolActions] } : m)
            );
            if (parsed.path && activeFile === parsed.path) {
              setTimeout(() => { void openFile(parsed.path, true); }, 350);
            }
          } else if (parsed.error) {
            streamError = String(parsed.error);
            setAiError(streamError);
            const runningIdx = toolActions.findIndex(a => a.status === 'running');
            if (runningIdx !== -1) {
              toolActions[runningIdx] = {
                ...toolActions[runningIdx]!,
                status: 'error',
                detail: streamError,
              };
            }
            setAiMessages(prev =>
              prev.map(m =>
                m.id === aiMessageId
                  ? {
                      ...m,
                      isError: runningIdx === -1,
                      actions: [...toolActions],
                      content: runningIdx === -1
                        ? (streamedResponse ? `${streamedResponse}\n\nError: ${streamError}` : streamError!)
                        : streamedResponse,
                    }
                  : m
              )
            );
          }
        } catch {
          // Malformed JSON frame ignored
        }
      };

      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;
        if (value) {
          sseBuffer += decoder.decode(value, { stream: true });
          const frames = sseBuffer.split(/\r?\n\r?\n/);
          sseBuffer = frames.pop() ?? '';
          for (const frame of frames) {
            handleEventBlock(frame);
            if (done) break;
          }
        }
      }

      if (sseBuffer.trim() && !done) {
        handleEventBlock(sseBuffer);
      }

      if (!streamedResponse && toolActions.length === 0 && !streamError) {
        const fallbackErr = 'No response returned by SYNQ AI. Check backend logs and GEMINI_API_KEY.';
        setAiError(fallbackErr);
        setAiMessages(prev =>
          prev.map(m => m.id === aiMessageId ? { ...m, isError: true, content: fallbackErr } : m)
        );
      }
    } catch (err) {
      const errMessage = err instanceof Error ? err.message : 'AI request failed';
      console.error('AI Request Failed:', err);
      setAiTyping(false);
      setAiError(errMessage);
      setAiMessages(prev => {
        if (createdAiMessage) {
          return prev.map(m =>
            m.id === aiMessageId ? { ...m, isError: true, content: errMessage } : m
          );
        }
        return [
          ...prev,
          {
            id: aiMessageId,
            sender: "SYNQ AI",
            senderInitials: "S",
            time: "just now",
            content: errMessage,
            reasoning: false,
            diff: false,
            isUser: false,
            role: 'ai',
            isError: true,
          }
        ];
      });
    }
  };

  const renderNodes = (nodes: FileNode[], depth: number) => {
    if (!nodes) return null;
    return nodes.map((n) => {
      const nodePath = n.path;
      if (!nodePath) return null;
      const pad = depth * 12 + 8;
      const key = Math.random().toString();
      
      const isRenaming = renamingPath === nodePath;

      if (n.type === "directory") {
        const isOpen = expandedDirs.has(nodePath);
        return (
          <React.Fragment key={nodePath}>
            <div className={`ti group ${isOpen ? 'exp' : ''}`} style={{ paddingLeft: pad }} onClick={() => toggleDir(nodePath)}>
              <ChevronRight size={12} className="ch shrink-0" />
              {isOpen ? (
                <FolderOpen size={14} className="text-[var(--muted)] shrink-0" />
              ) : (
                <Folder size={14} className="text-[var(--muted)] shrink-0" />
              )}

              {isRenaming ? (
                <input 
                  type="text" autoFocus
                  className="bg-[var(--bg)] border border-[var(--accent)] text-[13px] px-1.5 py-0.5 rounded text-[var(--text)] outline-none w-full ml-1" 
                  value={renameValue} onChange={e => setRenameValue(e.target.value)} 
                  onKeyDown={handleRenameSubmit} onClick={e => e.stopPropagation()} onBlur={() => setRenamingPath(null)}
                />
              ) : (
                <span className="fn truncate flex-1">{n.name}</span>
              )}

              {!isRenaming && (
                <div className="flex sm:hidden sm:group-hover:flex ml-auto items-center gap-1 pr-1 shrink-0" onClick={e => e.stopPropagation()}>
                  <button
                    type="button"
                    title="New File"
                    aria-label={`New file in ${n.name}`}
                    onClick={(e) => { e.stopPropagation(); setExpandedDirs(new Set(expandedDirs).add(nodePath)); setCreatingFileParent(nodePath); setCreateValue(""); }}
                    className="w-7 h-7 flex items-center justify-center rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]"
                  >
                    <FilePlus size={16} />
                  </button>
                  <button
                    type="button"
                    title="Rename"
                    aria-label={`Rename ${n.name}`}
                    onClick={(e) => { e.stopPropagation(); setRenamingPath(nodePath); setRenameValue(n.name); }}
                    className="w-7 h-7 flex items-center justify-center rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${n.name}`}
                    onClick={(e) => handleDelete(e, nodePath)}
                    className="w-7 h-7 flex items-center justify-center rounded text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--bg)]"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>
            <div className={`tc ${isOpen ? 'open' : ''}`}>
              {isOpen && creatingFileParent === nodePath && (
                <div className="ti" style={{ paddingLeft: pad + 16 }}>
                  <FileCode2 size={14} className="text-[var(--muted)] shrink-0" />
                  <input 
                    type="text" autoFocus
                    className="bg-[var(--bg)] border border-[var(--accent)] text-[13px] px-1.5 py-0.5 rounded text-[var(--text)] outline-none w-full ml-1" 
                    value={createValue} onChange={e => setCreateValue(e.target.value)} 
                    onKeyDown={handleCreateSubmit} onBlur={() => setTimeout(() => setCreatingFileParent(null), 150)}
                  />
                </div>
              )}
              {isOpen && n.children && renderNodes(n.children, depth + 1)}
            </div>
          </React.Fragment>
        );
      } else {
        const isActive = nodePath === activeFile;
        return (
          <div key={nodePath} className={`ti group ${isActive ? 'active' : ''}`} style={{ paddingLeft: pad + 14 }} onClick={() => openFile(nodePath)}>
            <FileCode2 size={14} className={isActive ? 'text-[var(--accent)] shrink-0' : 'text-[var(--muted)] shrink-0 opacity-75'} />

            {isRenaming ? (
              <input 
                type="text" autoFocus
                className="bg-[var(--bg)] border border-[var(--accent)] text-[13px] px-1.5 py-0.5 rounded text-[var(--text)] outline-none w-full ml-1 flex-1" 
                value={renameValue} onChange={e => setRenameValue(e.target.value)} 
                onKeyDown={handleRenameSubmit} onClick={e => e.stopPropagation()} onBlur={() => setRenamingPath(null)}
              />
            ) : (
              <span className="fn truncate flex-1">{n.name}</span>
            )}

            {!isRenaming && (
              <div className="flex sm:hidden sm:group-hover:flex ml-auto items-center gap-1 pr-1 shrink-0" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  title="Rename"
                  aria-label={`Rename ${n.name}`}
                  onClick={(e) => { e.stopPropagation(); setRenamingPath(nodePath); setRenameValue(n.name); }}
                  className="w-7 h-7 flex items-center justify-center rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]"
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  title="Delete"
                  aria-label={`Delete ${n.name}`}
                  onClick={(e) => handleDelete(e, nodePath)}
                  className="w-7 h-7 flex items-center justify-center rounded text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--bg)]"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </div>
        );
      }
    });
  };

  useEffect(() => {
    const handleReopen = () => setIsTerminalVisible(true);
    window.addEventListener('inject-terminal-command', handleReopen);
    return () => window.removeEventListener('inject-terminal-command', handleReopen);
  }, []);

  return (
    <div className="ide-body fixed inset-0 w-screen h-screen z-0 overflow-hidden bg-[#0d1117]">

      {/* GitHub Propose Merge Prompt Modal */}
      {ghPrompt.open && (
        <div className="gh-prompt-overlay" onClick={() => setGhPrompt(p => ({...p, open: false}))}>
          <div className="gh-prompt-card" onClick={e => e.stopPropagation()}>
            <div className="gh-prompt-title">Push to GitHub</div>
            <div className="gh-prompt-sub">Enter the target repository. It must exist on GitHub with a README (initialized main branch).</div>
            <div className="gh-prompt-field">
              <label className="gh-prompt-label">GitHub Owner / Org</label>
              <input
                className="gh-prompt-input"
                placeholder="e.g. rushi-codehub"
                value={ghPrompt.owner}
                onChange={e => setGhPrompt(p => ({...p, owner: e.target.value}))}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
              />
            </div>
            <div className="gh-prompt-field">
              <label className="gh-prompt-label">Repository Name</label>
              <input
                className="gh-prompt-input"
                placeholder="e.g. my-hackathon-repo"
                value={ghPrompt.repo}
                onChange={e => setGhPrompt(p => ({...p, repo: e.target.value}))}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                onKeyDown={e => { if(e.key === 'Enter') handleGhPromptSubmit(); }}
              />
            </div>
            <div className="gh-prompt-actions">
              <button className="gh-prompt-cancel" onClick={() => setGhPrompt(p => ({...p, open: false}))}>Cancel</button>
              <button
                className="gh-prompt-submit"
                disabled={!ghPrompt.owner.trim() || !ghPrompt.repo.trim() || ghPrompt.submitting}
                onClick={handleGhPromptSubmit}
              >
                {ghPrompt.submitting ? 'Proposing...' : 'Propose Merge ⚡'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TITLEBAR */}
      <header className="titlebar shrink-0">
        <div className="tl-left pl-3">
          <div className="text-base font-bold tracking-[0.2em] font-sans text-white cursor-pointer select-none hover:opacity-80 transition-opacity mr-4" onClick={() => window.location.href='/dashboard'}>
            SYN<span className="text-indigo-500">Q</span>
          </div>
        <div className="project-pill" onClick={() => showToast('View project settings')}>
            <span style={{ color: "var(--text-2)", fontSize: 11 }}>⎇</span>
            <span className="truncate max-w-[150px]">{params.id}</span>
            <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 4l4 4 4-4" /></svg>
          </div>
          <div className="branch-chip hidden sm:flex">
            <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor"><path d="M5 3.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm0 2.122a2.25 2.25 0 10-1.5 0v.878A2.25 2.25 0 005.75 8.5h1.5v2.128a2.251 2.251 0 101.5 0V8.5h1.5a2.25 2.25 0 002.25-2.25v-.878a2.25 2.25 0 10-1.5 0v.878a.75.75 0 01-.75.75h-4.5A.75.75 0 015 6.25v-.878z" /></svg>
            main
          </div>
        </div>
        <div className="tl-center hidden md:flex">
          <button className={`mode-btn ${currentMode === 'preview' ? 'active' : ''}`} onClick={() => setCurrentMode('preview')}>Preview</button>
          <button className={`mode-btn ${currentMode === 'design' ? 'active' : ''}`} onClick={() => setCurrentMode('design')}>Browser</button>
          <button className={`mode-btn ${currentMode === 'code' ? 'active' : ''}`} onClick={() => setCurrentMode('code')}>Code</button>
        </div>
        <div className="tl-right">
          {reconnecting && (
            <div className="mr-2 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-mono flex items-center gap-1.5 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              Environment reconnecting...
            </div>
          )}
          <div className="team-stack mr-2 hidden lg:flex items-center gap-2">
            {(() => {
              const liveParticipants: PresenceParticipant[] = [];
              const seenKeys = new Set<string>();

              sortedTeammates.forEach((t, idx) => {
                const isMe = user?.id === t.id;
                const liveMatch = combinedLivePresence.find(
                  (p) => (p.id && p.id === t.id) || p.name.toLowerCase() === t.name.toLowerCase()
                );
                if (isMe || liveMatch) {
                  seenKeys.add(t.id);
                  seenKeys.add(t.name.toLowerCase());
                  liveParticipants.push({
                    clientId: idx + 1,
                    id: t.id,
                    name: t.name,
                    color: liveMatch?.color || '#3fb950',
                    avatarUrl: t.avatarUrl,
                    activeFile: liveMatch?.activeFile,
                    isLocal: isMe,
                  });
                }
              });

              combinedLivePresence.forEach((p, idx) => {
                const idKey = p.id || '';
                const nameKey = p.name.toLowerCase();
                if (!seenKeys.has(idKey) && !seenKeys.has(nameKey)) {
                  if (idKey) seenKeys.add(idKey);
                  seenKeys.add(nameKey);
                  liveParticipants.push({
                    ...p,
                    clientId: p.clientId || 1000 + idx,
                  });
                }
              });

              if (liveParticipants.length > 0) {
                return <PresenceAvatars participants={liveParticipants} maxVisible={4} />;
              }

              return (
                <>
                  {sortedTeammates.slice(0, 3).map(t => {
                    const isMe = user?.id === t.id;
                    return (
                      <div key={t.id} className="t-av online border border-white/10" style={{ backgroundImage: `url(${t.avatarUrl})`, backgroundSize: 'cover' }} title={t.name + (isMe ? ' (You)' : '')} />
                    );
                  })}
                  {sortedTeammates.length > 3 && (
                    <div className="t-av" style={{ background: "var(--bg-elevated)", color: "var(--text-2)", fontSize: 9, fontWeight: 600, border: "1px solid var(--border)" }} title={`${sortedTeammates.length - 3} more`}>+{sortedTeammates.length - 3}</div>
                  )}
                </>
              );
            })()}
          </div>
          <button
            type="button"
            onClick={() => setAiOpen((v) => !v)}
            title="Toggle AI Assistant (Cmd/Ctrl+I)"
            aria-label="Toggle AI Assistant"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-medium border transition-colors ${
              aiOpen
                ? 'bg-[var(--raised)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--raised)] border-[var(--border)] text-[var(--text)] hover:border-[var(--muted)]'
            }`}
          >
            <MessageSquare size={13} />
            <span>Chat</span>
          </button>
          {pendingMergeRequest && (pendingMergeRequest.status === 'pending' || pendingMergeRequest.status === 'accepted') ? (
            <button
              type="button"
              className="px-3 py-1 rounded text-[12px] font-semibold bg-amber-400 text-[#111113] hover:opacity-90 shrink-0 flex items-center gap-1.5"
              onClick={() => setMergeOpen(true)}
            >
              <span className="w-2 h-2 rounded-full bg-[#111113] animate-pulse" />
              <span>
                Review Merge ({(pendingMergeRequest.merge_votes || []).filter(v => v.decision === 'approve').length}/{Math.max(teammates.length, 1)})
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="px-3 py-1 rounded text-[12px] font-semibold bg-[var(--accent)] text-[var(--bg)] hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
              onClick={handleProposeMerge}
              disabled={isProposing || !isSandboxOwner}
              title={isSandboxOwner ? 'Propose a consensus merge to GitHub' : 'Only the sandbox owner can propose a merge'}
            >
              {isProposing ? 'Proposing...' : 'Propose Merge'}
            </button>
          )}
          <div className="hidden lg:block shrink-0"><InviteButton projectId={params.id} /></div>
        </div>
      </header>

      {pendingMergeRequest && (pendingMergeRequest.status === 'pending' || pendingMergeRequest.status === 'accepted') && !mergeOpen && (
        <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 flex items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 text-amber-200 min-w-0">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="font-medium truncate">
              Merge proposal active ({(pendingMergeRequest.merge_votes || []).filter(v => v.decision === 'approve').length}/{Math.max(teammates.length, 1)} approved) — all teammates must vote to push to GitHub.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMergeOpen(true)}
            className="px-2.5 py-1 rounded bg-amber-400 text-[#111113] font-semibold hover:opacity-90 shrink-0"
          >
            Open & Vote
          </button>
        </div>
      )}

      {/* WORKSPACE */}
      <div className="workspace min-h-0 flex-1">
        {/* ICON RAIL */}
        <div className="rail hidden sm:flex shrink-0">
          <button className={`rail-btn ${activePanel === 'explorer' ? 'active' : ''}`} title="Explorer" onClick={() => setActivePanel(activePanel === 'explorer' ? null : 'explorer')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" /></svg>
          </button>
          <button className={`rail-btn ${activePanel === 'layout' ? 'active' : ''}`} title="Layout" onClick={() => setActivePanel(activePanel === 'layout' ? null : 'layout')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18" /></svg>
          </button>
          <button className={`rail-btn ${activePanel === 'git' ? 'active' : ''}`} title="Source Control" onClick={() => setActivePanel(activePanel === 'git' ? null : 'git')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="9" r="2" /><path d="M6 8v8M6 8c3 0 5-1 6-3m6 4c-3 0-5-1-6-3" /></svg>
           </button>
          <button className={`rail-btn ${isTerminalVisible ? 'active text-white' : ''}`} title="Terminal" onClick={() => setIsTerminalVisible(!isTerminalVisible)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></svg>
          </button>
          <div className="rail-spacer"></div>
          <button className={`rail-btn ${aiOpen ? 'active text-white' : ''}`} title="SYNQ AI" onClick={() => setAiOpen(!aiOpen)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></svg>
          </button>
          <button className={`rail-btn ${activePanel === 'settings' ? 'active' : ''}`} title="Settings" onClick={() => setActivePanel(activePanel === 'settings' ? null : 'settings')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>
          </button>
        </div>

        {/* SIDEBAR */}
        <aside className={`sidebar shrink-0 flex flex-col min-h-0 ${mobileSidebarOpen ? 'mobile-open' : ''}`} style={{ display: activePanel ? "flex" : "none" }}>
          {activePanel === 'explorer' && (
            <>
              <div className="sb-head shrink-0 flex items-center justify-between">
                <span>Explorer</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="w-7 h-7 flex items-center justify-center rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)]"
                    title="New File"
                    aria-label="New File"
                    onClick={() => { setCreatingFileParent(""); setCreateValue(""); }}
                  >
                    <FilePlus size={16} />
                  </button>
                </div>
              </div>
              <div className="file-tree flex-1 overflow-y-auto mb-2 relative">
                {creatingFileParent === "" && (
                  <div className="ti" style={{ paddingLeft: 8 }}>
                    <svg className="fi shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                    <input 
                      type="text" autoFocus
                      className="bg-[#0a0a0c] border border-blue-500/50 text-xs px-1 text-white outline-none w-full ml-1" 
                      value={createValue} onChange={e => setCreateValue(e.target.value)} 
                      onKeyDown={handleCreateSubmit}
                      onBlur={() => setTimeout(() => setCreatingFileParent(null), 150)}
                    />
                  </div>
                )}
                {reconnecting ? (
                  <div className="p-4 text-xs text-amber-400/90 font-mono animate-pulse">
                    Environment reconnecting...
                  </div>
                ) : treeLoading ? (
                  <div className="p-4 text-xs text-zinc-500 animate-pulse">Loading container...</div>
                ) : (
                  renderNodes(tree, 0)
                )}
              </div>
              
              {/* TEAMMATES SECTION */}
              <div className="shrink-0 flex flex-col min-h-0 border-t border-white/5 pb-2">
                <div className="sb-head text-[10px] text-zinc-500 font-semibold tracking-wider uppercase pt-4 pb-2 px-3">
                  Teammates & Guests
                </div>
                <div className="px-2 space-y-0.5 max-h-[120px] overflow-y-auto">
                  {/* Dedup by Clerk user ID (from presence p.user.id), fall back to name */}
                  {(() => {
                    const uniqueIds = new Set<string>();
                    const uniqueNames = new Set<string>();
                    const members: React.ReactNode[] = [];
                    
                    // Render DB Teammates first
                    sortedTeammates.forEach(t => {
                      const isMe = user?.id === t.id;
                      const isOnline = isMe || combinedLivePresence.some(
                        p => (p.id && p.id === t.id) || p.name.toLowerCase() === t.name.toLowerCase()
                      );
                      uniqueIds.add(t.id);
                      uniqueNames.add(t.name.toLowerCase());
                      const tm = t as any;
                      members.push(
                        <div key={t.id} className="flex items-center gap-2 group hover:bg-white/5 px-2 py-1.5 rounded-lg cursor-pointer">
                          <div className="relative shrink-0">
                            <div className="w-5 h-5 rounded-full bg-zinc-800" style={{ backgroundImage: `url(${t.avatarUrl})`, backgroundSize: 'cover' }}></div>
                            <div className={`absolute -bottom-0.5 right-0 w-2 h-2 rounded-full border border-[#010409] ${isOnline ? 'bg-emerald-500' : 'bg-zinc-600'}`}></div>
                          </div>
                          <span className="text-xs text-zinc-400 group-hover:text-zinc-200 truncate flex-1 font-medium">{t.name}{isMe ? ' (You)' : ''}</span>
                          {t.role === 'owner'
                            ? <span className="text-[9px] text-rose-400/80 uppercase tracking-widest">Owner</span>
                            : tm.customRole
                              ? <span className="text-[9px] text-indigo-400/80 truncate max-w-[60px]" title={tm.customRole}>{tm.customRole}</span>
                              : null
                          }
                        </div>
                      );
                    });

                    // Render Live Presence that aren't already in the DB list
                    combinedLivePresence.forEach((p, idx) => {
                      const presenceId = p.id;
                      const presenceName = p.name.toLowerCase();
                      const alreadyShown = 
                        (presenceId && uniqueIds.has(presenceId)) ||
                        uniqueNames.has(presenceName);
                      if (p.name && !alreadyShown) {
                        uniqueIds.add(presenceId || `guest-${idx}`);
                        uniqueNames.add(presenceName);
                        members.push(
                           <div key={`guest-${idx}`} className="flex items-center gap-2 group hover:bg-white/5 px-2 py-1.5 rounded-lg cursor-pointer relative overflow-hidden">
                             <div className="relative shrink-0 z-10">
                               <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] text-white/90 shadow-sm" style={{ backgroundColor: p.color || '#6366f1' }}>
                                 {p.name.charAt(0).toUpperCase()}
                               </div>
                               <div className="absolute -bottom-0.5 right-0 w-2 h-2 rounded-full border border-[#010409] bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"></div>
                             </div>
                             <span className="text-xs text-white/90 font-medium truncate flex-1 z-10 drop-shadow-sm">{p.name}</span>
                             <span className="text-[9px] text-emerald-400/90 font-bold uppercase tracking-widest z-10">Live</span>
                             <div className="absolute inset-0 opacity-10 blur-xl" style={{ backgroundColor: p.color || '#6366f1' }}></div>
                           </div>
                        );
                      }
                    });

                    return members.length > 0 ? members : (
                      <div className="px-2 py-2 text-[11px] text-zinc-600 italic">No teammates yet</div>
                    );
                  })()}
                </div>
              </div>

              {/* Integrated Voice Room at bottom of sidebar matching UnifiedSidebar */}
              <div className="shrink-0 border-t border-white/5 bg-[#010409]">
                 <VoiceRoom 
                   projectId={params.id} 
                   userName={userName} 
                   livekitUrl={livekitUrl} 
                 />
              </div>
            </>
          )}

          {activePanel === 'layout' && (
            <div className="flex-1 p-4 text-xs text-zinc-400 flex flex-col gap-4">
              <div className="sb-head mb-2 text-[10px] text-zinc-500 font-semibold tracking-wider uppercase">View Layout</div>
              
              <div className="flex justify-between items-center group">
                <span>Terminal Panel</span>
                <button onClick={() => setIsTerminalVisible(!isTerminalVisible)} className={`px-2 py-1 rounded ${isTerminalVisible ? 'bg-indigo-500/20 text-indigo-400' : 'bg-white/5 text-zinc-500'} hover:bg-white/10 transition-colors`}>
                  {isTerminalVisible ? 'Visible' : 'Hidden'}
                </button>
              </div>
              <div className="flex justify-between items-center group">
                <span>AI Assistant</span>
                <button onClick={() => setAiOpen(!aiOpen)} className={`px-2 py-1 rounded ${aiOpen ? 'bg-indigo-500/20 text-indigo-400' : 'bg-white/5 text-zinc-500'} hover:bg-white/10 transition-colors`}>
                  {aiOpen ? 'Visible' : 'Hidden'}
                </button>
              </div>
              <div className="flex justify-between items-center group">
                <span>Multi-Cursor Mode</span>
                <button className="px-2 py-1 rounded bg-indigo-500/20 text-indigo-400">Enabled</button>
              </div>
            </div>
          )}
          
          {activePanel === 'git' && (
            <div className="flex-1 flex flex-col items-center justify-center p-4 text-center">
              <svg className="w-8 h-8 text-zinc-600 mb-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="9" r="2" /><path d="M6 8v8M6 8c3 0 5-1 6-3m6 4c-3 0-5-1-6-3" /></svg>
              <span className="text-xs text-zinc-400 mb-4">
                {pendingMergeRequest ? 'Consensus merge vote in progress' : 'Ready to sync workspace to GitHub'}
              </span>
              <button
                type="button"
                disabled={!pendingMergeRequest && !isSandboxOwner}
                className="bg-white/10 hover:bg-white/20 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs px-3 py-1.5 rounded-md transition-colors"
                onClick={handleProposeMerge}
              >
                {pendingMergeRequest ? 'Review & Vote on Merge' : 'Propose Merge'}
              </button>
            </div>
          )}

          {activePanel === 'settings' && (
            <div className="flex-1 p-4 text-xs text-zinc-400 flex flex-col gap-5 overflow-y-auto">
              <div>
                <div className="sb-head mb-3 text-[10px] text-zinc-500 font-semibold tracking-wider uppercase">Editor Settings</div>
                
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-zinc-500 text-[11px]">Theme</label>
                    <select className="bg-[#0a0a0c] border border-white/10 rounded px-2 py-1.5 text-white outline-none focus:border-indigo-500/50">
                      <option>SYNQ Dark (Default)</option>
                      <option>GitHub Dark</option>
                      <option>High Contrast</option>
                    </select>
                  </div>
                  
                  <div className="flex flex-col gap-1.5">
                    <label className="text-zinc-500 text-[11px]">Font Size</label>
                    <div className="flex items-center gap-2">
                       <input type="number" defaultValue={13} className="bg-[#0a0a0c] border border-white/10 rounded px-2 py-1 w-16 text-white outline-none focus:border-indigo-500/50" />
                       <span className="text-zinc-600">px</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-white/5 pt-4">
                <div className="sb-head mb-3 text-[10px] text-zinc-500 font-semibold tracking-wider uppercase">Danger Zone</div>
                <div className="p-3 border border-rose-500/20 rounded-md bg-rose-500/5">
                  <p className="text-zinc-400 mb-3 leading-relaxed">Permanently delete this sandbox and all its contents. This cannot be undone.</p>
                  <button 
                    className="w-full py-1.5 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 border border-rose-500/20 rounded transition-colors" 
                    onClick={async () => {
                      const isOwner = teammates.some(t => t.id === user?.id && t.role === 'owner');
                      if (!isOwner) {
                        showToast('Only owners can delete sandboxes.');
                        return;
                      }
                      if (!confirm('Are you absolutely sure you want to delete this sandbox?')) return;
                      showToast('Deleting sandbox...');
                      try {
                        const token = await getToken();
                        await fetch(`/proxy/api/projects/${params.id}`, {
                          method: 'DELETE',
                          headers: { 'Authorization': `Bearer ${token}` }
                        });
                        router.push('/dashboard');
                      } catch (e) {
                         showToast('Failed to delete sandbox.');
                      }
                    }}
                  >
                    Delete Sandbox
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* EDITOR AREA */}
        <main className="editor-area min-w-0 flex-1 relative bg-[#050505]">
          {/* TAB BAR */}
          <div className="tab-bar shrink-0">
            {openTabs.map(f => {
              const name = f.split('/').pop() || f;
              const isActive = f === activeFile;
              const isDirty = dirtyFiles.has(f);
              return (
                <div key={f} className={`tab ${isActive ? 'active' : ''}`} onClick={() => openFile(f)}>
                  <FileCode2 size={13} className={isActive ? 'text-[var(--accent)] shrink-0' : 'text-[var(--muted)] shrink-0'} />
                  <span className="truncate max-w-[140px]">{name}</span>
                  {isDirty && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" title="Unsaved changes" />
                  )}
                  <button
                    type="button"
                    aria-label={`Close ${name}`}
                    className="tab-close"
                    onClick={(e) => handleTabClose(e, f)}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              aria-label="New file"
              title="New file"
              className="w-8 h-9 flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
              onClick={() => { setActivePanel('explorer'); setCreatingFileParent(''); setCreateValue(''); }}
            >
              <Plus size={14} />
            </button>
          </div>

          {/* CODE VIEW */}
          <div className="editor-content flex-1 min-h-0 relative z-0" style={{ display: currentMode === 'code' ? 'flex' : 'none' }}>
            <EditorCanvas 
              activeFile={activeFile || ''} 
              projectId={params.id}
              currentUser={user}
              initialContent={activeContent}
              contentVersion={contentVersion}
              hasRequirementsTxt={hasRequirementsTxt}
              onDirtyChange={handleDirtyChange}
            />
            {loading && (
               <div className="absolute inset-0 bg-[#050505]/50 backdrop-blur-sm z-10 flex items-center justify-center">
                 <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div>
               </div>
            )}
          </div>

          {/* APP BROWSER PREVIEW (Fallback for design/preview modes) */}
          <div className={`preview-view flex flex-col flex-1 h-full min-h-0 ${currentMode === 'preview' || currentMode === 'design' ? 'active' : ''}`}>
            {currentMode !== 'code' && (
              <>
                <div className="preview-bar shrink-0">
                  <div className="pv-dots hidden sm:flex">
                    <div className="pv-dot" style={{ background: "#f85149" }}></div>
                    <div className="pv-dot" style={{ background: "#d29922" }}></div>
                    <div className="pv-dot" style={{ background: "#3fb950" }}></div>
                  </div>
                  <div className="pv-url truncate text-xs mx-auto max-w-[200px] sm:max-w-md font-mono text-zinc-400">
                    {reconnecting
                      ? 'environment reconnecting...'
                      : previewUrl || 'waiting for preview server...'}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="hidden sm:flex items-center gap-1 text-[10px] font-mono text-zinc-500">
                      Port
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={previewPort}
                        onChange={(e) => setPreviewPort(e.target.value)}
                        onBlur={() => {
                          const p = Number(previewPort);
                          if (Number.isInteger(p) && p >= 1 && p <= 65535) fetchPreviewUrl(p);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const p = Number(previewPort);
                            if (Number.isInteger(p) && p >= 1 && p <= 65535) {
                              fetchPreviewUrl(p);
                              setPreviewKey((k) => k + 1);
                            }
                          }
                        }}
                        className="w-14 bg-black/40 border border-white/10 rounded px-1.5 py-0.5 text-xs text-zinc-300 outline-none focus:border-indigo-500/50"
                      />
                    </label>
                    <button
                      className="text-zinc-400 hover:text-white"
                      onClick={() => {
                        const p = Number(previewPort);
                        fetchPreviewUrl(Number.isInteger(p) && p >= 1 && p <= 65535 ? p : undefined);
                        setPreviewKey((k) => k + 1);
                        showToast('Refreshed preview');
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" /></svg>
                    </button>
                  </div>
                </div>
                <div className="pv-frame flex-1 bg-[var(--bg)] border border-t-0 border-[var(--border)] overflow-hidden relative">
                   {previewUrl ? (
                     <iframe
                       key={`${previewUrl}-${previewKey}`}
                       className="preview-iframe w-full h-full border-0"
                       src={previewUrl}
                       title="Sandbox Preview"
                       sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                     />
                   ) : (
                     <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[var(--muted)] text-[13px] px-6 text-center">
                       <LayoutGrid size={28} className="text-[var(--muted)] opacity-60" />
                       <p className="text-[var(--text)] font-medium">
                         No app running on port {previewPort || '8000'}.
                       </p>
                       <p className="text-[12px] text-[var(--muted)]">
                         Run a dev server in the terminal to see it here.
                       </p>
                       <button
                         type="button"
                         onClick={() => {
                           const p = Number(previewPort);
                           fetchPreviewUrl(Number.isInteger(p) && p >= 1 && p <= 65535 ? p : undefined);
                           setPreviewKey((k) => k + 1);
                         }}
                         className="mt-1 flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--border)] bg-[var(--panel)] text-[12px] text-[var(--text)] hover:border-[var(--accent)]"
                       >
                         <RefreshCw size={13} />
                         Refresh
                       </button>
                     </div>
                   )}
                </div>
              </>
            )}
          </div>

          {/* STATUS BAR */}
          <div className="status-bar shrink-0">
            <div className="st-item st-branch">
              <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M5 3.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm0 2.122a2.25 2.25 0 10-1.5 0v.878A2.25 2.25 0 005.75 8.5h1.5v2.128a2.251 2.251 0 101.5 0V8.5h1.5a2.25 2.25 0 002.25-2.25v-.878a2.25 2.25 0 10-1.5 0v.878a.75.75 0 01-.75.75h-4.5A.75.75 0 015 6.25v-.878z" /></svg>
              main
            </div>
            <div className="st-item hidden sm:flex">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
              0
            </div>
            <div className="st-item st-collab hidden md:flex">
               <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="7" r="4" /><path d="M3 21v-2a4 4 0 014-4h4a4 4 0 014 4v2M16 11l2 2 4-4" /></svg>
               {teammates.length}
            </div>
            <div className="st-right hidden sm:flex">
              <div className="st-item st-lang">{activeFile?.split('.').pop()?.toUpperCase() || 'TXT'}</div>
              <div className="st-item">UTF-8</div>
              <div className="st-item">
                {(() => {
                  const displayStatus = activeFile ? collabStatus : roomStatus;
                  return (
                    <>
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          displayStatus === 'synced' || displayStatus === 'connected'
                            ? 'bg-emerald-400'
                            : displayStatus === 'connecting' || displayStatus === 'reconnecting'
                              ? 'bg-amber-400 animate-pulse'
                              : 'bg-red-400'
                        }`}
                      />
                      <span>
                        {displayStatus === 'synced'
                          ? 'Yjs Synced'
                          : displayStatus === 'connected'
                            ? 'Yjs Connected'
                            : displayStatus === 'connecting'
                              ? 'Yjs Connecting...'
                              : displayStatus === 'reconnecting'
                                ? 'Yjs Reconnecting...'
                                : displayStatus === 'auth-error'
                                  ? 'Yjs Auth Expired'
                                  : 'Yjs Disconnected'}
                      </span>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
          
          {/* Real Floating Terminal integrated here */}
          <FloatingTerminal 
            projectId={params.id} 
            isVisible={isTerminalVisible}
            onClose={() => setIsTerminalVisible(false)}
          />
        </main>

        {/* AI PANEL */}
        <aside className={`ai-panel shrink-0 ${aiOpen ? 'flex' : 'ai-closed'} ${mobileAiOpen ? 'mobile-open' : ''} flex-col min-h-0`}>
          <div className="ai-ph flex items-center justify-between">
            <div className="ai-title flex items-center">
              <MessageSquare size={14} className="text-[var(--accent)]" />
              <span>AI Assistance</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleClearAiChat}
                className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--raised)] text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
                title="Clear chat"
              >
                Clear
              </button>
              <button
                type="button"
                className="w-7 h-7 flex items-center justify-center rounded hover:bg-[var(--raised)] text-[var(--muted)] hover:text-[var(--text)]"
                title="Close AI Panel (Cmd/Ctrl+I)"
                aria-label="Close AI Panel"
                onClick={(e) => {
                  e.stopPropagation();
                  setAiOpen(false);
                  setMobileAiOpen(false);
                }}
              >
                <X size={15} />
              </button>
            </div>
          </div>
          <div ref={aiBodyRef} onScroll={handleAiBodyScroll} className="ai-body">
            {activeFile && (
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--bg)] text-[12px] text-[var(--muted)] shrink-0">
                <FileCode2 size={13} className="text-[var(--accent)] shrink-0" />
                <span className="font-mono text-[var(--text)] truncate">{activeFile}</span>
              </div>
            )}

            {aiError && (
              <div className="flex items-start justify-between gap-2 px-3 py-2 rounded border border-[var(--danger)] bg-[rgba(248,81,73,0.08)] text-[var(--danger)] text-[12px] shrink-0">
                <span className="break-words">{aiError}</span>
                <button
                  type="button"
                  onClick={() => setAiError(null)}
                  className="text-[var(--danger)] hover:opacity-80 shrink-0"
                  aria-label="Dismiss error"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {aiMessages.map(msg => (
              <div
                key={msg.id}
                className={`ai-msg ${msg.isError ? 'ai-msg-error' : msg.isUser ? 'ai-msg-user' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5 text-[12px]">
                  <span className="font-medium text-[var(--text)]">
                    {msg.isUser ? 'You' : 'SYNQ AI'}
                  </span>
                  <span className="text-[var(--muted)]">{msg.time}</span>
                </div>
                <AiMessageBody
                  content={msg.content}
                  isError={msg.isError}
                  actions={msg.actions}
                />
              </div>
            ))}

            {aiTyping && (
              <div className="ai-msg flex items-center gap-2 text-[12px] text-[var(--muted)]">
                <Loader2 size={14} className="animate-spin text-[var(--accent)]" />
                <span>SYNQ AI is thinking...</span>
              </div>
            )}
          </div>

          <div className="ai-input-area">
            <div className="ai-iw">
              <textarea 
                className="ai-inp" 
                rows={1} 
                placeholder="Ask about this project..."
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                onKeyDown={(e) => { 
                  if(e.key === 'Enter' && !e.shiftKey) { 
                    e.preventDefault(); 
                    handleAISend(); 
                  } 
                }}
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleAISend}
                  disabled={aiTyping || !aiInput.trim()}
                  aria-label="Send message"
                  className="w-7 h-7 flex items-center justify-center rounded bg-[var(--accent)] text-[var(--bg)] hover:opacity-90 disabled:opacity-40"
                >
                  <Send size={13} />
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <MergeModal 
        isOpen={mergeOpen} 
        onClose={() => setMergeOpen(false)} 
        teammates={teammates} 
        projectId={params.id}
        externalRequest={pendingMergeRequest}
        onVoteComplete={(result) => {
          notifyMergeEvent({
            requestId: result.requestId,
            status: (result.status as MergeSignal['status']) || 'pending',
            authorId: user?.id,
            authorName: userName,
          });
          refreshMergeRequests(false);
        }}
      />

      {/* Mobile overlay backdrop */}
      <div
        className={`m-drawer-overlay ${mobileSidebarOpen || mobileAiOpen ? 'open' : ''}`}
        onClick={() => { setMobileSidebarOpen(false); setMobileAiOpen(false); }}
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav className="mobile-nav">
        <button
          className={`mab ${mobileSidebarOpen ? 'active' : ''}`}
          onClick={() => { setMobileSidebarOpen(v => !v); setMobileAiOpen(false); if(!activePanel) setActivePanel('explorer'); }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" /></svg>
          Files
        </button>
        <button
          className={`mab ${mobileMode === 'code' ? 'active' : ''}`}
          onClick={() => { setCurrentMode('code'); setMobileMode('code'); setMobileSidebarOpen(false); setMobileAiOpen(false); }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
          Code
        </button>
        <button
          className={`mab ${mobileMode === 'preview' ? 'active' : ''}`}
          onClick={() => { setCurrentMode('preview'); setMobileMode('preview'); setMobileSidebarOpen(false); setMobileAiOpen(false); }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></svg>
          Preview
        </button>
        <button
          className={`mab ${mobileAiOpen ? 'active' : ''}`}
          onClick={() => { setMobileAiOpen(v => !v); setAiOpen(true); setMobileSidebarOpen(false); }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></svg>
          AI
        </button>
        <button
          className="mab"
          onClick={handleProposeMerge}
          disabled={isProposing}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="9" r="2" /><path d="M6 8v8M6 8c3 0 5-1 6-3m6 4c-3 0-5-1-6-3" /></svg>
          Merge
        </button>
      </nav>

      <div className={`toast ${toastVisible ? 'show' : ''}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
        <span>{toastMsg}</span>
      </div>
    </div>
  );
}
