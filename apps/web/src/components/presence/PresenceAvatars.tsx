'use client';

import React from 'react';
import type { PresenceParticipant } from '@/lib/collab';

interface PresenceAvatarsProps {
  /** Legacy array of user display IDs/names OR structured participants with colors & avatars */
  users?: string[] | undefined;
  participants?: PresenceParticipant[] | undefined;
  maxVisible?: number | undefined;
}

export function PresenceAvatars({
  users,
  participants,
  maxVisible = 4,
}: PresenceAvatarsProps) {
  const normalized: PresenceParticipant[] = React.useMemo(() => {
    if (participants && participants.length > 0) {
      return participants;
    }
    if (users && users.length > 0) {
      return users.map((u, idx) => ({
        clientId: idx + 1,
        name: u,
        color: '#3b82f6',
      }));
    }
    return [];
  }, [participants, users]);

  if (normalized.length === 0) {
    return (
      <span className="text-[11px] font-mono text-zinc-500">Only you</span>
    );
  }

  const visible = normalized.slice(0, maxVisible);
  const overflowCount = normalized.length - visible.length;

  return (
    <div className="flex items-center gap-2">
      <div className="flex -space-x-2 items-center">
        {visible.map((participant) => {
          const initial = participant.name.trim().charAt(0).toUpperCase() || '?';
          const title = `${participant.name}${participant.isLocal ? ' (You)' : ''}${
            participant.activeFile ? ` — ${participant.activeFile}` : ''
          }`;

          return (
            <div
              key={`${participant.id || participant.clientId}`}
              title={title}
              className="relative h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shadow-md transition-transform hover:scale-110 hover:z-10 select-none overflow-hidden bg-zinc-900"
              style={{
                border: `2px solid ${participant.color}`,
                boxShadow: `0 0 0 1px #0a0a0c`,
              }}
            >
              {participant.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={participant.avatarUrl}
                  alt={participant.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span
                  className="h-full w-full flex items-center justify-center"
                  style={{ backgroundColor: participant.color, color: '#050505' }}
                >
                  {initial}
                </span>
              )}
            </div>
          );
        })}

        {overflowCount > 0 && (
          <div
            title={`${overflowCount} more collaborator${overflowCount > 1 ? 's' : ''}`}
            className="h-7 w-7 rounded-full bg-zinc-800 border-2 border-[#0a0a0c] flex items-center justify-center text-[10px] font-bold text-zinc-300"
          >
            +{overflowCount}
          </div>
        )}
      </div>

      <span className="hidden xl:inline text-[11px] font-mono text-zinc-400">
        {normalized.length === 1 ? '1 active' : `${normalized.length} active`}
      </span>
    </div>
  );
}
