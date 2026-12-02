export type CollabConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'synced'
  | 'reconnecting'
  | 'disconnected'
  | 'auth-error'
  | 'error';

export interface PresenceParticipant {
  clientId: number;
  id?: string | undefined;
  name: string;
  color: string;
  avatarUrl?: string | undefined;
  activeFile?: string | undefined;
  isLocal?: boolean | undefined;
  hasSelection?: boolean | undefined;
}

const CURSOR_PALETTE = [
  '#58a6ff',
  '#3fb950',
  '#f97316',
  '#ec4899',
  '#a855f7',
  '#14b8a6',
  '#eab308',
  '#fb7185',
];

export function normalizeCollabFilePath(filePath?: string | null): string {
  if (!filePath) return '';
  return filePath
    .trim()
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/');
}

/**
 * Canonical Yjs room key shared across frontend hooks, components, and the WS server.
 * Format: `${projectId}:${normalizedFilePath}` when a file is open, else `${projectId}`.
 */
export function getCollabRoomId(projectId: string, filePath?: string | null): string {
  const cleanProjectId = (projectId || '').trim();
  const normalizedFile = normalizeCollabFilePath(filePath);
  if (!normalizedFile) return cleanProjectId;
  return `${cleanProjectId}:${normalizedFile}`;
}

export function getUserCursorColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % CURSOR_PALETTE.length;
  return CURSOR_PALETTE[index] ?? '#58a6ff';
}

export function sanitizeHexColor(color?: string): string {
  if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim())) {
    return color.trim();
  }
  return '#58a6ff';
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = sanitizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getContrastTextColor(hex: string): '#050505' | '#ffffff' {
  const clean = sanitizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#050505' : '#ffffff';
}

export function escapeCssString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r|\n/g, ' ');
}
