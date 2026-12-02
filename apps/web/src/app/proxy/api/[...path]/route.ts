import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function getApiBase(): string {
  const configured = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (configured) return configured;
  if (process.env.NODE_ENV !== 'production') return 'http://localhost:4000';
  return '';
}

export async function GET(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleProxy(req, params);
}

export async function POST(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleProxy(req, params);
}

export async function PUT(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleProxy(req, params);
}

export async function PATCH(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleProxy(req, params);
}

export async function DELETE(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleProxy(req, params);
}

async function handleProxy(req: NextRequest, params: { path: string[] }) {
  const apiBase = getApiBase();
  if (!apiBase) {
    return NextResponse.json(
      { error: 'API_URL / NEXT_PUBLIC_API_URL is not configured on the frontend server.' },
      { status: 500 }
    );
  }

  try {
    const backendPath = params.path.join('/');
    const queryStr = req.nextUrl.searchParams.toString();
    const backendUrl = `${apiBase}/api/${backendPath}${queryStr ? '?' + queryStr : ''}`;

    const headers = new Headers(req.headers);
    if (apiBase.includes('ngrok')) {
      headers.set('ngrok-skip-browser-warning', 'true');
    }
    // Remove hop-by-hop / mismatched destination headers
    headers.delete('host');
    headers.delete('connection');
    headers.delete('content-length');
    headers.delete('transfer-encoding');

    const bodyBuffer =
      req.method !== 'GET' && req.method !== 'HEAD' ? await req.arrayBuffer() : null;

    const res = await fetch(backendUrl, {
      method: req.method,
      headers,
      cache: 'no-store',
      ...(bodyBuffer && bodyBuffer.byteLength > 0 ? { body: bodyBuffer } : {}),
    });

    const responseHeaders = new Headers(res.headers);
    // Avoid double-decompression when Node fetch auto-decompresses compressed upstream bodies
    responseHeaders.delete('content-encoding');
    responseHeaders.delete('content-length');
    responseHeaders.delete('transfer-encoding');

    return new NextResponse(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: responseHeaders,
    });
  } catch (error: any) {
    console.error('[API Proxy] Upstream request failed:', error?.message || error);
    return NextResponse.json(
      { error: error?.message || 'Upstream backend unreachable', proxyFailed: true },
      { status: 502 }
    );
  }
}
