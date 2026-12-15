/* ==========================================================================
   MV3 Service Worker Cross-Site Discourse Proxy
   - Strict origin allowlist (linux.do / idcflare.com ONLY).
   - Uses browser's existing authenticated cookies (`credentials: 'include'`).
   - Honest pass-through of status codes & headers so the shared HTTP layer
     handles CSRF retry, 429 backoff, and Cloudflare verification prompts cleanly
     with ZERO bypass attempts.
   ========================================================================== */

import type { ProxyFetchRequest, ProxyFetchResponse } from '../types';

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
