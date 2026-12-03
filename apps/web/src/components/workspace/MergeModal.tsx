"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, CheckCircle2, XCircle, GitMerge, FileCode2, Info, X } from "lucide-react";
import { useAuth, useUser } from "@clerk/nextjs";
import { getApiHeaders, getApiUrl } from "@/lib/api-client";

export interface MergeVote {
  request_id: string;
  user_id: string;
  decision: "approve" | "reject";
}

export interface MergeRequest {
  id: string;
  project_id: string;
  author_id: string;
  commit_message: string;
  status: "pending" | "accepted" | "merged" | "rejected" | "failed";
  diff_payload: string;
  files_changed: string[];
  github_owner?: string | null;
  github_repo?: string | null;
  merged_sha?: string | null;
  merge_votes?: MergeVote[];
}

interface MergeModalProps {
  projectId: string;
  teammates: { id: string; name: string; avatarUrl: string; role?: "owner" | "member" }[];
  isOpen?: boolean;
  onClose?: () => void;
  externalRequest?: MergeRequest | null;
  onVoteComplete?: (result: {
    requestId: string;
    status: string;
    decision: "approve" | "reject";
  }) => void;
}

export const MergeModal: React.FC<MergeModalProps> = ({
  projectId,
  teammates,
  isOpen,
  onClose,
  externalRequest,
  onVoteComplete,
}) => {
  const { user } = useUser();
  const { getToken } = useAuth();
  const [fetchedRequest, setFetchedRequest] = useState<MergeRequest | null>(null);
  const [votes, setVotes] = useState<MergeVote[]>([]);
  const [votingDecision, setVotingDecision] = useState<"approve" | "reject" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeRequest = externalRequest ?? fetchedRequest;

  const fetchLatestRequest = useCallback(async () => {
    if (!projectId) return;
    try {
      const token = await getToken();
      const res = await fetch(getApiUrl(`api/merge/requests/${projectId}`), {
        headers: getApiHeaders(token),
      });
      if (!res.ok) return;
      const list: MergeRequest[] = await res.json();
      const target =
        list.find((r) => r.status === "pending" || r.status === "accepted") ||
        (activeRequest ? list.find((r) => r.id === activeRequest.id) : undefined) ||
        null;

      if (target) {
        setFetchedRequest(target);
        if (Array.isArray(target.merge_votes)) {
          setVotes(target.merge_votes);
        }
      }
    } catch {
      // Non-fatal background sync
    }
  }, [projectId, getToken, activeRequest]);

  useEffect(() => {
    if (externalRequest) {
      setFetchedRequest(externalRequest);
      if (Array.isArray(externalRequest.merge_votes)) {
        setVotes(externalRequest.merge_votes);
      }
    }
  }, [externalRequest]);

  useEffect(() => {
    if (!isOpen || !projectId) return;
    fetchLatestRequest();
  }, [isOpen, projectId, fetchLatestRequest]);

  const myVote = useMemo(() => {
    if (!user || !activeRequest) return undefined;
    return votes.find(
      (v) => v.user_id === user.id && v.request_id === activeRequest.id
    );
  }, [votes, user, activeRequest]);

  const hasApproved = myVote?.decision === "approve";
  const isResolved =
    activeRequest?.status === "merged" ||
    activeRequest?.status === "rejected" ||
    activeRequest?.status === "failed";

  const proposerName = useMemo(() => {
    if (!activeRequest) return "Sandbox Owner";
    const match = teammates.find((t) => t.id === activeRequest.author_id);
    return match ? match.name : "Sandbox Owner";
  }, [activeRequest, teammates]);

  const approvalCount = useMemo(
    () => votes.filter((v) => v.decision === "approve").length,
    [votes]
  );

  const handleVote = async (decision: "approve" | "reject") => {
    if (!activeRequest || !user) return;
    setVotingDecision(decision);
    setErrorMessage(null);
    try {
      const token = await getToken();
      const res = await fetch(getApiUrl("api/merge/vote"), {
        method: "POST",
        headers: {
          ...getApiHeaders(token),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requestId: activeRequest.id,
          userId: user.id,
          decision,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || "Failed to vote");
      }

      const data = await res.json();
      setVotes((prev) => [
        ...prev.filter((v) => v.user_id !== user.id),
        { request_id: activeRequest.id, user_id: user.id, decision },
      ]);

      onVoteComplete?.({
        requestId: activeRequest.id,
        status: data.status || activeRequest.status,
        decision,
      });

      await fetchLatestRequest();
    } catch (error: any) {
      console.error("Failed to cast vote:", error);
      setErrorMessage(error.message || "Failed to cast vote");
    } finally {
      setVotingDecision(null);
    }
  };

  if (!isOpen || !activeRequest) return null;

  const statusBadge =
    activeRequest.status === "merged"
      ? {
          text: "MERGED",
          cls: "bg-emerald-500/15 border-emerald-500/30 text-emerald-400",
          dot: "bg-emerald-400",
        }
      : activeRequest.status === "rejected" || activeRequest.status === "failed"
        ? {
            text: activeRequest.status.toUpperCase(),
            cls: "bg-rose-500/15 border-rose-500/30 text-rose-400",
            dot: "bg-rose-400",
          }
        : {
            text: "PENDING VOTE",
            cls: "bg-amber-500/10 border-amber-500/30 text-amber-400",
            dot: "bg-amber-400",
          };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        onClick={() => onClose?.()}
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ scale: 0.96, y: 16 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.96, y: 16 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          className="w-full max-w-2xl bg-[#111113] border border-[#2A2A2F] rounded-xl shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[#2A2A2F] flex items-center justify-between bg-[#17171A]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-lg bg-[#3DDC97]/10 border border-[#3DDC97]/30 flex items-center justify-center text-[#3DDC97] shrink-0">
                <GitMerge size={18} />
              </div>
              <div className="min-w-0">
                <h2 className="text-[#E6E6E8] font-semibold text-base tracking-tight truncate">
                  Consensus Merge Proposed
                </h2>
                <p className="text-[#8B8B93] text-xs truncate">
                  Proposed by {proposerName}
                  {activeRequest.github_owner && activeRequest.github_repo
                    ? ` → ${activeRequest.github_owner}/${activeRequest.github_repo}`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                className={`px-2.5 py-1 rounded-full border text-[11px] font-mono font-medium flex items-center gap-1.5 ${statusBadge.cls}`}
              >
                <span className={`inline-flex rounded-full h-1.5 w-1.5 ${statusBadge.dot}`} />
                {statusBadge.text}
              </div>
              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label="Minimize merge dialog"
                title="Minimize"
                className="w-7 h-7 flex items-center justify-center rounded text-[#8B8B93] hover:text-[#E6E6E8] hover:bg-[#1D1D21]"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="p-6 flex flex-col gap-5 max-h-[70vh] overflow-y-auto">
            {/* Commit Message & Info */}
            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#17171A] border border-[#2A2A2F]">
              <Info className="text-[#8B8B93] mt-0.5 shrink-0" size={16} />
              <div className="min-w-0">
                <h3 className="text-[#E6E6E8] text-xs font-medium mb-1">
                  Commit Message
                </h3>
                <p className="text-[#8B8B93] text-xs font-mono break-words">
                  {activeRequest.commit_message}
                </p>
              </div>
            </div>

            {/* Files Proposed Block */}
            <div>
              <div className="flex items-center gap-2 mb-2 px-0.5">
                <FileCode2 size={15} className="text-[#8B8B93]" />
                <span className="text-xs text-[#8B8B93] font-medium">
                  Files to sync to GitHub ({activeRequest.files_changed?.length || 0})
                </span>
              </div>
              <div className="rounded-lg overflow-hidden border border-[#2A2A2F] bg-[#0B0B0D] font-mono text-[12px] leading-relaxed max-h-[190px] overflow-y-auto">
                {(activeRequest.files_changed || []).slice(0, 15).map((file, i) => (
                  <div key={i} className="flex items-center px-3.5 py-1.5 border-b border-[#2A2A2F]/60">
                    <span className="text-[#3DDC97] mr-3 shrink-0">M</span>
                    <span className="text-[#E6E6E8] truncate">{file}</span>
                  </div>
                ))}
                {(activeRequest.files_changed || []).length > 15 && (
                  <div className="flex items-center px-3.5 py-1.5 text-[#8B8B93] text-xs">
                    + {(activeRequest.files_changed || []).length - 15} more files
                  </div>
                )}
                {!(activeRequest.files_changed?.length) && (
                  <div className="flex items-center px-3.5 py-3 text-[#8B8B93] text-xs">
                    No files found in workspace.
                  </div>
                )}
              </div>
            </div>

            {/* Teammate Avatars & Status */}
            <div>
              <h3 className="text-xs text-[#8B8B93] mb-3 px-0.5 font-medium">
                Team Votes ({approvalCount}/{Math.max(teammates.length, 1)} approved)
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                {teammates.map((mate) => {
                  const mateVote = votes.find((v) => v.user_id === mate.id);
                  const isApproved = mateVote?.decision === "approve";
                  const isRejected = mateVote?.decision === "reject";

                  return (
                    <div
                      key={mate.id}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#17171A] border border-[#2A2A2F]"
                    >
                      <div className="relative shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={mate.avatarUrl}
                          alt={mate.name}
                          className={`w-7 h-7 rounded-full border ${
                            isApproved
                              ? "border-emerald-500"
                              : isRejected
                                ? "border-rose-500"
                                : "border-[#2A2A2F]"
                          }`}
                        />
                        <div className="absolute -bottom-1 -right-1 bg-[#111113] rounded-full p-0.5">
                          {isApproved ? (
                            <CheckCircle2 size={12} className="text-emerald-400" />
                          ) : isRejected ? (
                            <XCircle size={12} className="text-rose-400" />
                          ) : (
                            <Loader2 size={12} className="text-[#8B8B93] animate-spin" />
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs text-[#E6E6E8] font-medium leading-tight">
                          {mate.name}
                          {mate.id === user?.id ? " (You)" : ""}
                        </span>
                        <span className="text-[10px] text-[#8B8B93] leading-tight">
                          {isApproved ? "Approved" : isRejected ? "Rejected" : "Pending vote"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer CTAs */}
          <div className="p-5 pt-3 border-t border-[#2A2A2F] bg-[#17171A] space-y-3">
            {errorMessage && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs p-2.5 rounded-lg flex items-start gap-2">
                <Info size={14} className="mt-0.5 shrink-0" />
                <p>{errorMessage}</p>
              </div>
            )}

            {activeRequest.status === "merged" ? (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm font-medium flex items-center justify-center gap-2">
                <CheckCircle2 size={16} />
                Unanimous consensus reached — pushed to GitHub
                {activeRequest.merged_sha ? ` (${activeRequest.merged_sha.slice(0, 7)})` : ""}!
              </div>
            ) : activeRequest.status === "rejected" ? (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm font-medium flex items-center justify-center gap-2">
                <XCircle size={16} />
                Merge proposal was rejected by a teammate.
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleVote("reject")}
                  disabled={votingDecision !== null || isResolved}
                  className="px-4 py-2.5 rounded-lg font-medium text-sm border border-[#2A2A2F] bg-[#1D1D21] text-[#E6E6E8] hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  {votingDecision === "reject" ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <XCircle size={15} />
                  )}
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => handleVote("approve")}
                  disabled={hasApproved || votingDecision !== null || isResolved}
                  className={`flex-1 py-2.5 px-4 rounded-lg font-semibold text-sm transition-all flex items-center justify-center gap-2 ${
                    hasApproved
                      ? "bg-[#1D1D21] text-[#8B8B93] cursor-not-allowed border border-[#2A2A2F]"
                      : "bg-[#3DDC97] hover:opacity-90 text-[#111113]"
                  }`}
                >
                  {hasApproved ? (
                    <>
                      <CheckCircle2 size={16} className="text-[#3DDC97]" />
                      Approved — Waiting for teammates ({approvalCount}/{Math.max(teammates.length, 1)})
                    </>
                  ) : votingDecision === "approve" ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      Approve Merge
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
