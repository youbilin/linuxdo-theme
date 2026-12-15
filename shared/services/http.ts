/* ==========================================================================
   Unified HTTP layer for every LINUX DO theme
   - One concurrency pool (default 4) shared by feed / topic / chat requests
   - Hard timeouts so a hung request can never starve the pool
   - CSRF token discovery + one transparent retry on stale tokens
   - Same-origin JSON helpers and a GM_xmlhttpRequest transport for
     credit.linux.do / connect.linux.do
   ========================================================================== */

import { abortError, isAbortError, withDedupe } from '../utils/async';
import type {} from '../types/gm';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export class HttpError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Kept as a distinct class so callers can branch on Discourse status codes. */
export class DiscourseApiError extends HttpError {
  constructor(message: string, status = 0) {
    super(message, status);
    this.name = 'DiscourseApiError';
  }
}

export interface HttpConfig {
  maxConcurrent?: number;
  timeoutMs?: number;
}

export interface HttpTransportRequest {
  url: string;
  method: HttpMethod;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
}

export interface HttpTransportResponse {
  status: number;
  text: string;
  headers: string;
  finalUrl?: string;
}

export type HttpTransport = (req: HttpTransportRequest) => Promise<HttpTransportResponse>;

const GLOBAL_TRANSPORT_KEY = '__LD_HTTP_TRANSPORT__';
const GLOBAL_ORIGIN_KEY = '__LD_API_ORIGIN__';

let customTransport: HttpTransport | null = null;
let customApiOrigin = '';

export function configureHttpTransport(
  transport: HttpTransport | null,
  apiOrigin?: string | null
): void {
  customTransport = transport;
  const g = globalThis as Record<string, unknown>;
  if (transport) g[GLOBAL_TRANSPORT_KEY] = transport;
  else delete g[GLOBAL_TRANSPORT_KEY];

  if (apiOrigin !== undefined) {
    customApiOrigin = (apiOrigin || '').replace(/\/+$/, '');
    if (customApiOrigin) g[GLOBAL_ORIGIN_KEY] = customApiOrigin;
    else delete g[GLOBAL_ORIGIN_KEY];
  }
  cachedCsrf = '';
}

function getActiveTransport(): HttpTransport | null {
  if (customTransport) return customTransport;
  const g = globalThis as Record<string, unknown>;
  const shared = g[GLOBAL_TRANSPORT_KEY];
  return typeof shared === 'function' ? (shared as HttpTransport) : null;
}

function resolveTransportUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const g = globalThis as Record<string, unknown>;
  const base =
    customApiOrigin ||
    (typeof g[GLOBAL_ORIGIN_KEY] === 'string' ? (g[GLOBAL_ORIGIN_KEY] as string) : '') ||
    'https://linux.do';
  return `${base.replace(/\/+$/, '')}${url.startsWith('/') ? url : `/${url}`}`;
}

let maxConcurrent = 4;
let defaultTimeoutMs = 15_000;

export function configureHttp(config: HttpConfig): void {
  if (typeof config.maxConcurrent === 'number') {
    maxConcurrent = Math.max(1, Math.min(8, Math.floor(config.maxConcurrent)));
  }
  if (typeof config.timeoutMs === 'number') {
    defaultTimeoutMs = Math.max(1_000, Math.floor(config.timeoutMs));
  }
}

// ── Concurrency pool ─────────────────────────────────────────────────────────
let activeRequests = 0;
interface Waiter {
  resolve: (release: () => void) => void;
  reject: (err: unknown) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
}
const waitQueue: Waiter[] = [];

function makeRelease(): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeRequests = Math.max(0, activeRequests - 1);
    drainQueue();
  };
}

function drainQueue(): void {
  while (activeRequests < maxConcurrent && waitQueue.length > 0) {
    const next = waitQueue.shift();
    if (!next) break;
    if (next.signal?.aborted) {
      next.reject(abortError());
      continue;
    }
    if (next.signal && next.onAbort) next.signal.removeEventListener('abort', next.onAbort);
    activeRequests++;
    next.resolve(makeRelease());
  }
}

function acquire(signal?: AbortSignal): Promise<() => void> {
  if (signal?.aborted) return Promise.reject(abortError());
  if (activeRequests < maxConcurrent) {
    activeRequests++;
    return Promise.resolve(makeRelease());
  }
  return new Promise<() => void>((resolve, reject) => {
    const waiter: Waiter = { resolve, reject, signal };
    if (signal) {
      waiter.onAbort = () => {
        const idx = waitQueue.indexOf(waiter);
        if (idx >= 0) waitQueue.splice(idx, 1);
        reject(abortError());
      };
      signal.addEventListener('abort', waiter.onAbort, { once: true });
    }
    waitQueue.push(waiter);
  });
}

interface LinkedSignal {
  signal: AbortSignal;
  timedOut: () => boolean;
  cleanup: () => void;
}

function linkTimeout(signal: AbortSignal | undefined, timeoutMs: number): LinkedSignal {
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(1, timeoutMs));
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup: () => {
      window.clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    },
  };
}

// ── CSRF ─────────────────────────────────────────────────────────────────────
let cachedCsrf = '';

export async function getCsrfToken(forceRefresh = false): Promise<string> {
  const transport = getActiveTransport();
  if (!forceRefresh) {
    if (cachedCsrf) return cachedCsrf;
    if (!transport && typeof document !== 'undefined') {
      const meta = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')?.trim();
      if (meta && meta !== 'undefined' && meta !== 'null') {
        cachedCsrf = meta;
        return meta;
      }
    }
  }
  const linked = linkTimeout(undefined, 5_000);
  try {
    const reqHeaders = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'Discourse-Present': 'true',
    };
    let ok = false;
    let data: { csrf?: string } = {};
    if (transport) {
      const res = await transport({
        url: resolveTransportUrl('/session/csrf.json'),
        method: 'GET',
        headers: reqHeaders,
        timeoutMs: 5_000,
      });
      ok = res.status >= 200 && res.status < 300;
      data = parseJsonText(res.text) as { csrf?: string };
    } else {
      const res = await fetch('/session/csrf.json', {
        credentials: 'same-origin',
        signal: linked.signal,
        headers: reqHeaders,
      });
      ok = res.ok;
      if (ok) data = (await res.json()) as { csrf?: string };
    }
    if (ok && data.csrf) {
      cachedCsrf = data.csrf;
      if (!transport && typeof document !== 'undefined') {
        const metaEl = document.querySelector('meta[name="csrf-token"]');
        if (metaEl) metaEl.setAttribute('content', data.csrf);
      }
      return data.csrf;
    }
  } catch {
    // network failure: callers surface the real request error
  } finally {
    linked.cleanup();
  }
  return cachedCsrf;
}

function baseHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'Discourse-Present': 'true',
  };
  if (typeof document !== 'undefined' && document.body?.classList.contains('logged-in')) {
    headers['Discourse-Logged-In'] = 'true';
  }
  return headers;
}

// ── JSON requests ────────────────────────────────────────────────────────────
export interface JsonRequestOptions {
  method?: HttpMethod;
  body?: Record<string, unknown> | FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Send `X-CSRF-Token` for non-GET requests. Default: true for mutations. */
  csrf?: boolean;
  /** Bypass both the in-memory token and the stale `<meta>` tag. */
  forceCsrf?: boolean;
  /** Retry once with a fresh token when Discourse rejects a stale one. */
  retryCsrf?: boolean;
  /** Coalesce identical in-flight requests. Default: GET without a signal. */
  dedupe?: boolean;
  /**
   * Show the Cloudflare verification dialog. Background polls and the composer
   * preview pass `false`: they still pause, but they must not cover the page.
   * Default: true.
   */
  surfaceChallenge?: boolean;
}

function parseJsonText(text: string): Record<string, unknown> {
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function looksLikeHtml(text: string): boolean {
  const head = text.trimStart().slice(0, 200).toLowerCase();
  return head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<');
}

// ── Cloudflare Challenge Coordination ───────────────────────────────────────
// When an in-app API request hits Cloudflare's Managed Challenge HTML page,
// pause background polling/prefetch and surface a native verification bridge
// so the user can pass Turnstile cleanly without disabling the theme.
let cfChallengeUntil = 0;
let cfModalVisible = false;
const cfListeners = new Set<(active: boolean, sourceUrl?: string) => void>();

export function isCfChallengeActive(): boolean {
  return cfChallengeUntil > Date.now();
}

export function notifyCfChallenge(sourceUrl?: string, surface = true): void {
  cfChallengeUntil = Date.now() + 90_000;
  if (!surface || cfModalVisible) return;
  cfModalVisible = true;
  for (const fn of cfListeners) {
    try {
      fn(true, sourceUrl);
    } catch {
      /* ignore subscriber error */
    }
  }
}

export function clearCfChallenge(): void {
  const wasVisible = cfModalVisible;
  cfChallengeUntil = 0;
  cfModalVisible = false;
  if (wasVisible) {
    for (const fn of cfListeners) {
      try {
        fn(false);
      } catch {
        /* ignore subscriber error */
      }
    }
  }
}

export function subscribeCfChallenge(
  listener: (active: boolean, sourceUrl?: string) => void
): () => void {
  cfListeners.add(listener);
  return () => {
    cfListeners.delete(listener);
  };
}

/**
 * Cloudflare's managed challenge answers API calls with an HTML page titled
 * `Just a moment...` using 403 / 429 / 503. Detecting it by title keeps the
 * error message honest without importing the challenge DOM ids the bootstrap
 * guard already owns.
 */
export function isChallengePage(text: string, headerBlob = ''): boolean {
  if (/cf-mitigated\s*[:=]\s*challenge/i.test(headerBlob)) return true;
  if (!looksLikeHtml(text)) return false;
  const head = text.slice(0, 8000);
  const lower = head.toLowerCase();
  // A normal page behind Cloudflare still embeds the passive JSD script, and
  // Chinese copy can contain “请稍候”. Neither of those is an interstitial.
  if (lower.includes('content="discourse') || lower.includes('id="data-preloaded"')) return false;
  const title = /<title[^>]*>([^<]{0,160})<\/title>/i.exec(head)?.[1] || '';
  if (/just a moment|attention required|checking your browser|verify you are human|请稍候|稍等片刻/i.test(title)) {
    return true;
  }
  return /id=["'](?:challenge-running|challenge-form|challenge-stage|cf-wrapper|turnstile-wrapper)["']/i.test(head);
}

/** Internal signal: the request must be replayed with a fresh CSRF token. */
class CsrfRetryError extends Error {
  constructor() {
    super('csrf-retry');
    this.name = 'CsrfRetryError';
  }
}

async function performJson<T>(url: string, opts: JsonRequestOptions): Promise<T> {
  const method = opts.method ?? 'GET';
  const timeoutMs = opts.timeoutMs ?? defaultTimeoutMs;
  const needsCsrf = opts.csrf ?? method !== 'GET';
  const csrf = needsCsrf ? await getCsrfToken(opts.forceCsrf ?? false) : '';

  const release = await acquire(opts.signal);
  const linked = linkTimeout(opts.signal, timeoutMs);
  try {
    const headers: Record<string, string> = { ...baseHeaders(), ...(opts.headers || {}) };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const isForm = opts.body instanceof FormData;
    if (!isForm && opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const transport = getActiveTransport();
    let status = 0;
    let ok = false;
    let text = '';
    let headerBlob = '';

    if (transport) {
      if (isForm) {
        throw new DiscourseApiError('跨站融合模式暂不支持文件上传，请在原站上传', 0);
      }
      const res = await transport({
        url: resolveTransportUrl(url),
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        timeoutMs,
      });
      status = res.status;
      ok = status >= 200 && status < 300;
      text = res.text || '';
      headerBlob = res.headers || '';
    } else {
      const res = await fetch(url, {
        method,
        credentials: 'same-origin',
        signal: linked.signal,
        headers,
        body: isForm ? (opts.body as FormData) : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
      status = res.status;
      ok = res.ok;
      if (status !== 204) {
        text = await res.text();
        headerBlob = Array.from(res.headers.entries())
          .map(([key, value]) => `${key}: ${value}`)
          .join('\n');
      }
    }

    if (status === 204) return {} as T;

    const parsed = parseJsonText(text);

    if (!ok) {
      const errors = Array.isArray(parsed.errors)
        ? parsed.errors.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).join('；')
        : Array.isArray(parsed)
          ? (parsed as unknown[]).filter((x): x is string => typeof x === 'string' && x.trim().length > 0).join('；')
          : '';
      const errText =
        errors ||
        (typeof parsed.error === 'string' ? parsed.error : '') ||
        (typeof parsed.message === 'string' ? parsed.message : '') ||
        text;

      // Cloudflare interposes an HTML challenge with a 403/429/503 status and a
      // `Just a moment...` title. Reporting that as "请求过于频繁" hides the real
      // cause and sends the user retrying instead of solving the challenge, so
      // this case gets its own message.
      if (isChallengePage(text, headerBlob)) {
        notifyCfChallenge(url, opts.surfaceChallenge !== false);
        throw new DiscourseApiError('被 Cloudflare 人机验证拦截，请在弹窗中完成验证后重试', 0);
      }

      if (
        needsCsrf &&
        (opts.retryCsrf ?? true) &&
        status === 403 &&
        (/csrf|authenticity/i.test(errText) || !errText.trim())
      ) {
        throw new CsrfRetryError();
      }
      if (status === 429) {
        throw new DiscourseApiError(errors || '请求过于频繁，请稍候片刻重试', 429);
      }
      if (status === 401) {
        throw new DiscourseApiError(errors || '登录状态已失效，请刷新页面重新登录', 401);
      }
      if (status === 403) {
        throw new DiscourseApiError(errors || '当前账号无权限访问该内容', 403);
      }
      if (status === 404) {
        throw new DiscourseApiError(errors || '内容不存在或已被删除', 404);
      }
      throw new DiscourseApiError(errors || `请求失败 (HTTP ${status})`, status);
    }

    // Discourse returns the HTML login page with 200 when the session expires.
    if (!text.trim()) return {} as T;
    if (looksLikeHtml(text) && Object.keys(parsed).length === 0) {
      // A challenge served with 200 is not an expired session; saying so sends
      // the user to /login for no reason.
      if (isChallengePage(text, headerBlob)) {
        notifyCfChallenge(url, opts.surfaceChallenge !== false);
        throw new DiscourseApiError('被 Cloudflare 人机验证拦截，请在弹窗中完成验证后重试', 0);
      }
      throw new DiscourseApiError('登录状态已失效，请刷新页面重新登录', 401);
    }
    if (isCfChallengeActive()) clearCfChallenge();
    return parsed as T;
  } catch (err) {
    if (err instanceof CsrfRetryError) throw err;
    if (linked.timedOut()) {
      throw new DiscourseApiError('请求超时，请检查网络后重试', 0);
    }
    if (isAbortError(err)) throw err;
    if (err instanceof HttpError) throw err;
    throw new DiscourseApiError(err instanceof Error ? err.message : '网络请求失败', 0);
  } finally {
    linked.cleanup();
    release();
  }
}

export async function requestJson<T>(url: string, opts: JsonRequestOptions = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const dedupe = opts.dedupe ?? (method === 'GET' && !opts.signal);
  const run = () => performJson<T>(url, opts);
  try {
    return dedupe ? await withDedupe(`${method}:${url}`, run) : await run();
  } catch (err) {
    if (err instanceof CsrfRetryError && (opts.retryCsrf ?? true)) {
      // The pool slot has already been released by performJson's finally.
      // Force a server round-trip: `<meta>` may still hold the rejected token.
      cachedCsrf = '';
      return requestJson<T>(url, { ...opts, retryCsrf: false, forceCsrf: true });
    }
    throw err;
  }
}

export async function requestMutation<T>(
  url: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: Record<string, unknown> | FormData,
  opts?: { timeoutMs?: number }
): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  return requestJson<T>(url, {
    method,
    body,
    csrf: true,
    retryCsrf: true,
    dedupe: false,
    timeoutMs: opts?.timeoutMs ?? (isForm ? 45_000 : undefined),
  });
}

// ── Text requests (HTML scraping / cross-domain via GM) ──────────────────────
export interface TextRequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** `gm` uses GM_xmlhttpRequest (cross-origin + cookies); `fetch` is same-origin. */
  transport?: 'fetch' | 'gm';
  /** Bypass browser/manager HTTP cache on `gm` requests. */
  nocache?: boolean;
  /** Omit default `X-Requested-With: XMLHttpRequest` header (avoids CORS/WAF friction on non-Discourse hosts). */
  omitXhrHeader?: boolean;
}

export interface TextResponse {
  status: number;
  text: string;
  finalUrl?: string;
  /** Raw response headers from `GM_xmlhttpRequest`, when the manager provides them. */
  headers?: string;
}

function gmRequest(url: string, opts: TextRequestOptions): Promise<TextResponse> {
  const timeoutMs = opts.timeoutMs ?? defaultTimeoutMs;
  if (opts.signal?.aborted) return Promise.reject(abortError());
  return new Promise<TextResponse>((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      reject(new HttpError('当前运行环境缺少 GM_xmlhttpRequest 跨域权限', 0));
      return;
    }
    let settled = false;
    let handle: { abort?: () => void } | undefined;
    const onAbort = () => {
      try {
        handle?.abort?.();
      } catch {
        /* ignore abort errors */
      }
      finish(() => reject(abortError()));
    };
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const timer = window.setTimeout(() => {
      try {
        handle?.abort?.();
      } catch {
        /* ignore */
      }
      finish(() => reject(new HttpError('请求超时，请稍后重试', 0)));
    }, timeoutMs);

    opts.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const headers: Record<string, string> = {
        ...(opts.omitXhrHeader ? {} : { 'X-Requested-With': 'XMLHttpRequest' }),
        ...(opts.headers || {}),
      };
      handle = GM_xmlhttpRequest({
        method: opts.method ?? 'GET',
        url,
        headers,
        data: opts.body,
        timeout: timeoutMs,
        withCredentials: true,
        anonymous: false,
        nocache: Boolean(opts.nocache),
        revalidate: Boolean(opts.nocache),
        onload: (res) => {
          finish(() =>
            resolve({
              status: res.status,
              text: res.responseText || '',
              finalUrl: res.finalUrl,
              headers: res.responseHeaders,
            })
          );
        },
        onerror: () => {
          finish(() => reject(new HttpError('跨站请求失败，请检查网络或油猴跨域权限', 0)));
        },
        ontimeout: () => {
          finish(() => reject(new HttpError('请求超时，请稍后重试', 0)));
        },
      }) as unknown as { abort?: () => void } | undefined;
    } catch {
      finish(() => reject(new HttpError('跨站请求初始化失败', 0)));
    }
  });
}

export async function requestText(url: string, opts: TextRequestOptions = {}): Promise<TextResponse> {
  if (opts.transport === 'gm') return gmRequest(url, opts);

  const timeoutMs = opts.timeoutMs ?? defaultTimeoutMs;
  const release = await acquire(opts.signal);
  const linked = linkTimeout(opts.signal, timeoutMs);
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      credentials: 'same-origin',
      signal: linked.signal,
      headers: { Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', ...(opts.headers || {}) },
      body: opts.body,
    });
    return { status: res.status, text: await res.text(), finalUrl: res.url };
  } catch (err) {
    if (linked.timedOut()) throw new HttpError('请求超时，请检查网络后重试', 0);
    if (isAbortError(err)) throw err;
    throw new HttpError(err instanceof Error ? err.message : '网络请求失败', 0);
  } finally {
    linked.cleanup();
    release();
  }
}

export function isRateLimitOrChallengeError(err: unknown): boolean {
  if (!(err instanceof HttpError)) return false;
  if (err.status === 429) return true;
  return /cloudflare|人机验证|过于频繁/i.test(err.message);
}

export { isAbortError };
