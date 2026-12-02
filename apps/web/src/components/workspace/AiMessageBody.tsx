"use client";

import React, { useState } from 'react';
import hljs from 'highlight.js';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  FileCode2,
} from 'lucide-react';

export interface AiToolAction {
  type: 'exec' | 'reload' | 'error';
  tool?: string;
  path: string;
  status: 'running' | 'done' | 'error';
  detail?: string;
}

interface AiMessageBodyProps {
  content: string;
  isError?: boolean | undefined;
  actions?: AiToolAction[] | undefined;
}

function CodeBlock({ code, language }: { code: string; language?: string | undefined }) {
  const [copied, setCopied] = useState(false);

  const highlighted = React.useMemo(() => {
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(code, { language }).value;
      }
      return hljs.highlightAuto(code).value;
    } catch {
      return null;
    }
  }, [code, language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-2 rounded border border-[var(--border)] bg-[var(--bg)] overflow-hidden">
      <div className="flex items-center justify-between px-2.5 py-1 border-b border-[var(--border)] bg-[var(--panel)] text-[12px] text-[var(--muted)] font-mono">
        <span>{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code"
          className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--raised)] text-[var(--muted)] hover:text-[var(--text)]"
        >
          {copied ? <Check size={12} className="text-[var(--accent)]" /> : <Copy size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-2.5 overflow-x-auto text-[12px] leading-relaxed font-mono">
        {highlighted ? (
          <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />
        ) : (
          <code>{code}</code>
        )}
      </pre>
    </div>
  );
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  // Split inline code (`...`) and bold (**...**)
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] font-mono text-[12px] text-[var(--text)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text)]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function ToolActionCard({ action }: { action: AiToolAction }) {
  const [expanded, setExpanded] = useState(action.status === 'error');

  return (
    <div className="rounded border border-[var(--border)] bg-[var(--bg)] text-[12px]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-[var(--raised)] transition-colors"
      >
        {action.status === 'running' ? (
          <Loader2 size={14} className="text-[var(--accent)] animate-spin shrink-0" />
        ) : action.status === 'error' ? (
          <AlertCircle size={14} className="text-[var(--danger)] shrink-0" />
        ) : (
          <CheckCircle2 size={14} className="text-[var(--accent)] shrink-0" />
        )}
        <FileCode2 size={13} className="text-[var(--muted)] shrink-0" />
        <span className="font-mono text-[var(--text)] truncate flex-1">
          {action.path}
        </span>
        <span className="text-[11px] text-[var(--muted)] shrink-0">
          {action.status === 'running' ? 'writing' : action.status === 'error' ? 'failed' : 'updated'}
        </span>
        {action.detail ? (
          expanded ? (
            <ChevronDown size={13} className="text-[var(--muted)] shrink-0" />
          ) : (
            <ChevronRight size={13} className="text-[var(--muted)] shrink-0" />
          )
        ) : null}
      </button>
      {expanded && action.detail && (
        <div className="px-2.5 py-2 border-t border-[var(--border)] font-mono text-[11px] text-[var(--muted)] whitespace-pre-wrap break-words">
          {action.detail}
        </div>
      )}
    </div>
  );
}

export const AiMessageBody: React.FC<AiMessageBodyProps> = ({ content, isError, actions }) => {
  // Split fenced code blocks ```lang ... ```
  const segments = React.useMemo(() => {
    const parts: Array<{ type: 'text' | 'code'; content: string; language?: string | undefined }> = [];
    const regex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: 'text', content: content.slice(lastIndex, match.index) });
      }
      parts.push({
        type: 'code',
        language: match[1] || undefined,
        content: match[2] ?? '',
      });
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < content.length) {
      parts.push({ type: 'text', content: content.slice(lastIndex) });
    }
    return parts;
  }, [content]);

  return (
    <div className={`ai-msg-body ${isError ? 'text-[var(--danger)]' : ''}`}>
      {segments.map((seg, idx) =>
        seg.type === 'code' ? (
          <CodeBlock key={idx} code={seg.content} language={seg.language} />
        ) : (
          <div key={idx} className="whitespace-pre-wrap break-words">
            {renderInlineMarkdown(seg.content)}
          </div>
        )
      )}

      {actions && actions.length > 0 && (
        <div className="mt-2 flex flex-col gap-1.5">
          {actions.map((act, idx) => (
            <ToolActionCard key={`${act.path}-${idx}`} action={act} />
          ))}
        </div>
      )}
    </div>
  );
};
