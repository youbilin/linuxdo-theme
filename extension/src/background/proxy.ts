/* ==========================================================================
   MV3 Service Worker Cross-Site Discourse Proxy
   - Strict origin allowlist (linux.do / idcflare.com ONLY).
   - Uses browser's existing authenticated cookies (`credentials: 'include'`).
   - Honest pass-through of status codes & headers so the shared HTTP layer
     handles CSRF retry, 429 backoff, and Cloudflare verification prompts cleanly
     with ZERO bypass attempts.
   ========================================================================== */

import type {
  ProxyFetchRequest,
  ProxyFetchResponse,
  ProxyMediaRequest,
  ProxyMediaResponse,
} from '../types';

const MAX_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MB safety cap

function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

const ALLOWED_ORIGINS = new Set([
  'https://linux.do',
  'https://www.linux.do',
  'https://idcflare.com',
]);

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE']);

const ALLOWED_HEADER_KEYS = new Set([
  'accept',
  'content-type',
  'x-csrf-token',
  'x-requested-with',
  'discourse-present',
  'discourse-logged-in',
]);

export function isAllowedProxyUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (!ALLOWED_ORIGINS.has(parsed.origin)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function executeProxyFetch(req: ProxyFetchRequest): Promise<ProxyFetchResponse> {
  const parsed = isAllowedProxyUrl(req.url);
  if (!parsed) {
    return { ok: false, status: 403, error: `禁止代理非白名单地址: ${req.url}` };
  }

  const method = (req.method || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    return { ok: false, status: 405, error: `不支持的 HTTP 方法: ${method}` };
  }

  const safeHeaders: Record<string, string> = {};
  if (req.headers && typeof req.headers === 'object') {
    for (const [k, v] of Object.entries(req.headers)) {
      if (ALLOWED_HEADER_KEYS.has(k.toLowerCase()) && typeof v === 'string') {
        safeHeaders[k] = v;
      }
    }
  }
  if (!safeHeaders.Accept && !safeHeaders.accept) {
    safeHeaders.Accept = 'application/json';
  }

  const timeoutMs = Math.max(2_000, Math.min(30_000, Number(req.timeoutMs) || 15_000));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await fetch(parsed.toString(), {
      method,
      credentials: 'include',
      headers: safeHeaders,
      body: method === 'GET' ? undefined : req.body,
      signal: ctrl.signal,
    });

    const text = res.status === 204 ? '' : await res.text();
    const headerLines: string[] = [];
    res.headers.forEach((value, key) => {
      headerLines.push(`${key}: ${value}`);
    });

    return {
      ok: true,
      status: res.status,
      text,
      headers: headerLines.join('\n'),
      finalUrl: res.url || parsed.toString(),
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      error: isAbort ? '跨站代理请求超时' : err instanceof Error ? err.message : '跨站代理请求失败',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function executeProxyMedia(req: ProxyMediaRequest): Promise<ProxyMediaResponse> {
  const parsed = isAllowedProxyUrl(req.url);
  if (!parsed) {
    return { ok: false, status: 403, error: `禁止代理非白名单图片地址: ${req.url}` };
  }

  const timeoutMs = Math.max(2_000, Math.min(20_000, Number(req.timeoutMs) || 12_000));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await fetch(parsed.toString(), {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' },
      signal: ctrl.signal,
    });

    if (!res.ok) {
      return { ok: false, status: res.status, error: `图片加载失败 (HTTP ${res.status})` };
    }

    const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!rawMime.startsWith('image/')) {
      return { ok: false, status: 415, error: `非图片响应 (${rawMime || 'unknown'})` };
    }

    const declaredLen = Number(res.headers.get('content-length') || 0);
    if (declaredLen > MAX_MEDIA_BYTES) {
      return { ok: false, status: 413, error: '图片体积超过 5MB 上限' };
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_MEDIA_BYTES) {
      return { ok: false, status: 413, error: '图片体积超过 5MB 上限' };
    }

    const bytes = new Uint8Array(buf);
    const dataUrl = `data:${rawMime};base64,${bytesToBase64(bytes)}`;
    return { ok: true, dataUrl, mime: rawMime, bytes: buf.byteLength };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      error: isAbort ? '图片代理超时' : err instanceof Error ? err.message : '图片代理失败',
    };
  } finally {
    clearTimeout(timer);
  }
}
