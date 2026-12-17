/* ==========================================================================
   MV3 Service Worker Cross-Site Discourse Proxy
   - Strict origin allowlist (linux.do / idcflare.com ONLY).
   - Uses browser's existing authenticated cookies (`credentials: 'include'`).
   - Honest pass-through of status codes & headers so the shared HTTP layer
     handles CSRF retry, 429 backoff, and Cloudflare verification prompts cleanly
     with ZERO bypass attempts.
   ========================================================================== */

import { isChallengePage } from '../../../shared/services/http';
import type {
  ProxyFetchRequest,
  ProxyFetchResponse,
  ProxyMediaRequest,
  ProxyMediaResponse,
} from '../types';

const MAX_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MB safety cap
const MAX_CONCURRENT_API = 2;
const MAX_CONCURRENT_MEDIA = 2;
const MIN_REQUEST_GAP_MS = 90;
const CF_COOLDOWN_MS = 20_000;

interface OriginGuard {
  cfPausedUntil: number;
  rateLimitedUntil: number;
  lastRequestAt: number;
}

const originGuards = new Map<string, OriginGuard>();
let activeApiCount = 0;
let activeMediaCount = 0;
const apiWaiters: Array<() => void> = [];
const mediaWaiters: Array<() => void> = [];

function getGuard(origin: string): OriginGuard {
  let g = originGuards.get(origin);
  if (!g) {
    g = { cfPausedUntil: 0, rateLimitedUntil: 0, lastRequestAt: 0 };
    originGuards.set(origin, g);
  }
  return g;
}

export function clearOriginCooldown(origin?: string): void {
  if (!origin) {
    originGuards.clear();
    return;
  }
  const g = originGuards.get(origin);
  if (g) {
    g.cfPausedUntil = 0;
    g.rateLimitedUntil = 0;
  }
}

async function acquireSlot(kind: 'api' | 'media', origin: string): Promise<() => void> {
  const waitWithCap = (queue: Array<() => void>) =>
    new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(guardTimer);
        resolve();
      };
      const guardTimer = setTimeout(() => {
        const idx = queue.indexOf(finish);
        if (idx >= 0) queue.splice(idx, 1);
        finish();
      }, 15_000);
      queue.push(finish);
    });

  if (kind === 'api') {
    if (activeApiCount >= MAX_CONCURRENT_API) {
      await waitWithCap(apiWaiters);
    }
    activeApiCount++;
  } else {
    if (activeMediaCount >= MAX_CONCURRENT_MEDIA) {
      await waitWithCap(mediaWaiters);
    }
    activeMediaCount++;
  }

  // Gentle per-origin pacing to avoid tripping Cloudflare WAF burst limits
  const g = getGuard(origin);
  const gap = MIN_REQUEST_GAP_MS - (Date.now() - g.lastRequestAt);
  if (gap > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, gap));
  }
  g.lastRequestAt = Date.now();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (kind === 'api') {
      activeApiCount = Math.max(0, activeApiCount - 1);
      apiWaiters.shift()?.();
    } else {
      activeMediaCount = Math.max(0, activeMediaCount - 1);
      mediaWaiters.shift()?.();
    }
  };
}

function isCfChallengeResponse(status: number, headers: Headers, bodyText: string): boolean {
  const headerLines: string[] = [];
  headers.forEach((value, key) => {
    headerLines.push(`${key}: ${value}`);
  });
  const headerBlob = headerLines.join('\n');
  if (/cf-mitigated\s*[:=]\s*challenge/i.test(headerBlob)) return true;
  if (status === 403 || status === 503 || status === 429) {
    return isChallengePage(bodyText, headerBlob);
  }
  return false;
}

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
  'x-silence-logger',
  'discourse-present',
  'discourse-logged-in',
  'discourse-background',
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

  const guard = getGuard(parsed.origin);
  const now = Date.now();
  if (guard.cfPausedUntil > now) {
    return {
      ok: false,
      status: 403,
      cfPaused: true,
      error: '等待 Cloudflare 人机验证完成（已自动暂停请求避免误触发风控）',
    };
  }
  if (guard.rateLimitedUntil > now) {
    const secs = Math.ceil((guard.rateLimitedUntil - now) / 1000);
    return {
      ok: false,
      status: 429,
      error: `触发频控冷却中，请在 ${secs} 秒后重试`,
    };
  }

  const release = await acquireSlot('api', parsed.origin);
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
    if (isCfChallengeResponse(res.status, res.headers, text)) {
      guard.cfPausedUntil = Date.now() + CF_COOLDOWN_MS;
    } else if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after') || 6);
      guard.rateLimitedUntil = Date.now() + Math.max(3, Math.min(20, retryAfter)) * 1000;
    } else if (res.ok) {
      guard.cfPausedUntil = 0;
      guard.rateLimitedUntil = 0;
    }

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
    release();
  }
}

export function isAllowedMediaUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (/(^|\.)(linux\.do|ldstatic\.com|idcflare\.com|discourse-cdn\.com)$/i.test(parsed.hostname)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function executeProxyMedia(req: ProxyMediaRequest): Promise<ProxyMediaResponse> {
  const parsed = isAllowedMediaUrl(req.url);
  if (!parsed) {
    return { ok: false, status: 403, error: `禁止代理非白名单图片地址: ${req.url}` };
  }

  const guard = getGuard(parsed.origin);
  if (guard.cfPausedUntil > Date.now() || guard.rateLimitedUntil > Date.now()) {
    return { ok: false, status: 429, error: '源站冷却中，暂缓图片代理' };
  }

  const release = await acquireSlot('media', parsed.origin);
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

    if (res.status === 403 || res.status === 503) {
      if (res.headers.get('cf-mitigated')?.toLowerCase().includes('challenge')) {
        guard.cfPausedUntil = Date.now() + CF_COOLDOWN_MS;
      }
      return { ok: false, status: res.status, error: `图片加载受限 (HTTP ${res.status})` };
    }
    if (res.status === 429) {
      guard.rateLimitedUntil = Date.now() + 12_000;
      return { ok: false, status: 429, error: '图片加载触发频控 (429)' };
    }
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
    release();
  }
}
