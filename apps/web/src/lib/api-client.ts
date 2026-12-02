/**
 * Central utility to handle API and WebSocket URL building.
 * Ensures the app works cleanly in both local dev and Railway/Vercel production.
 */

const isProd = process.env.NODE_ENV === 'production';

function getConfiguredApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (!isProd) return 'http://localhost:4000';
  return '';
}

function getConfiguredWsBase(): string {
  const explicitWs = process.env.NEXT_PUBLIC_WS_URL?.trim().replace(/\/+$/, '');
  if (explicitWs) return explicitWs;

  const apiBase = getConfiguredApiBase();
  if (apiBase) {
    return apiBase.replace(/^http/, 'ws');
  }

  return '';
}

export const getApiUrl = (path: string = ''): string => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;

  if (typeof window !== 'undefined') {
    return `/proxy${cleanPath}`;
  }

  const base = getConfiguredApiBase();
  if (!base) {
    throw new Error('NEXT_PUBLIC_API_URL must be configured in production');
  }
  return `${base}${cleanPath}`;
};

export const getWsUrl = (path: string = ''): string => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const wsBase = getConfiguredWsBase();

  if (!wsBase) {
    throw new Error(
      'NEXT_PUBLIC_WS_URL or NEXT_PUBLIC_API_URL must be configured in production for WebSockets'
    );
  }

  return `${wsBase}${cleanPath}`;
};

/**
 * Returns common headers for API calls.
 */
export const getApiHeaders = (token?: string | null) => {
  const headers: Record<string, string> = {};

  if (
    typeof window !== 'undefined' &&
    (process.env.NEXT_PUBLIC_API_URL || '').includes('ngrok')
  ) {
    headers['ngrok-skip-browser-warning'] = 'true';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return headers;
};
