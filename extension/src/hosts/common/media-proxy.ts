/* ==========================================================================
   CSP-Safe Cross-Origin Image Proxy Client for Real-Site Embedded Hosts
   - Rewrites linux.do / idcflare.com <img> sources into `data-ld-proxy-src`
     with a transparent 1x1 SVG placeholder so the host workplace tab NEVER
     issues direct cross-origin requests or triggers strict img-src CSP errors.
   - Respects `settings.hidePostImages`: when hidden, zero media proxy traffic
     is sent until the user clicks a placeholder to reveal that specific image.
   - Byte-budgeted LRU cache (max 48 images / 8 MB) keeps RAM strictly bounded.
   ========================================================================== */

import type { ExtensionMessage, ProxyMediaResponse } from '../../types';
import { isCfChallengeActive } from '../../../../shared/services/http';

export const TRANSPARENT_IMG_URI =
  'data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%221%22 height=%221%22/%3E';

const ALLOWED_IMG_HOST_RE = /^https:\/\/(?:[a-z0-9-]+\.)*(?:linux\.do|ldstatic\.com|idcflare\.com|discourse-cdn\.com)\//i;
const MAX_ENTRIES = 48;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const MAX_MEDIA_CONCURRENT = 2;
const MEDIA_PACING_MS = 100;

let activeMediaJobs = 0;
const mediaJobQueue: Array<() => void> = [];

function scheduleMediaJob(fn: () => Promise<void>): void {
  const run = () => {
    activeMediaJobs++;
    void fn().finally(() => {
      window.setTimeout(() => {
        activeMediaJobs = Math.max(0, activeMediaJobs - 1);
        mediaJobQueue.shift()?.();
      }, MEDIA_PACING_MS);
    });
  };
  if (activeMediaJobs < MAX_MEDIA_CONCURRENT) run();
  else mediaJobQueue.push(run);
}

interface CacheEntry {
  dataUrl: string;
  bytes: number;
}

const mediaCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<string | null>>();
let totalCachedBytes = 0;

function putCache(url: string, dataUrl: string, bytes: number): void {
  if (mediaCache.has(url)) {
    const prev = mediaCache.get(url)!;
    totalCachedBytes -= prev.bytes;
    mediaCache.delete(url);
  }
  mediaCache.set(url, { dataUrl, bytes });
  totalCachedBytes += bytes;

  while (mediaCache.size > MAX_ENTRIES || totalCachedBytes > MAX_TOTAL_BYTES) {
    const oldestKey = mediaCache.keys().next().value;
    if (!oldestKey) break;
    const old = mediaCache.get(oldestKey);
    if (old) totalCachedBytes -= old.bytes;
    mediaCache.delete(oldestKey);
  }
}

export function clearMediaProxyCache(): void {
  mediaCache.clear();
  inflight.clear();
  totalCachedBytes = 0;
}

export function resolveProxyableUrl(rawSrc: string, apiOrigin: string): string | null {
  const trimmed = (rawSrc || '').trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return null;
  const base = (apiOrigin || 'https://linux.do').replace(/\/+$/, '');
  let abs = trimmed;
  if (trimmed.startsWith('//')) {
    abs = `https:${trimmed}`;
  } else if (trimmed.startsWith('/')) {
    abs = `${base}${trimmed}`;
  }
  return ALLOWED_IMG_HOST_RE.test(abs) ? abs : null;
}

export async function fetchProxiedDataUrl(absUrl: string): Promise<string | null> {
  const hit = mediaCache.get(absUrl);
  if (hit) {
    // Refresh LRU order
    mediaCache.delete(absUrl);
    mediaCache.set(absUrl, hit);
    return hit.dataUrl;
  }

  const pending = inflight.get(absUrl);
  if (pending) return pending;

  const promise = (async () => {
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'LD_PROXY_MEDIA',
        url: absUrl,
      } satisfies ExtensionMessage)) as ProxyMediaResponse | undefined;
      if (res && res.ok && res.dataUrl) {
        putCache(absUrl, res.dataUrl, res.bytes || res.dataUrl.length);
        return res.dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflight.delete(absUrl);
    }
  })();

  inflight.set(absUrl, promise);
  return promise;
}

/**
 * Rewrites Discourse cooked HTML so relative & linux.do/idcflare.com <img> tags
 * never leak direct requests from the workplace tab; links still resolve to `origin`.
 */
export function rewriteCookedForHost(html: string, origin: string): string {
  const base = (origin || 'https://linux.do').replace(/\/+$/, '');

  // Rewrite <img ... src="..."> into data-ld-proxy-src="..." + transparent placeholder
  const imgRewritten = html.replace(/<img\b([^>]*?)>/gi, (fullTag, attrs: string) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!srcMatch) return fullTag;
    const rawSrc = srcMatch[1] ?? srcMatch[2] ?? '';
    const abs = resolveProxyableUrl(rawSrc, base);
    if (!abs) return fullTag;

    // Strip srcset so browser does not bypass proxy via responsive candidate URLs
    const cleaned = attrs
      .replace(/\bsrcset\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*')/i, `src="${TRANSPARENT_IMG_URI}" data-ld-proxy-src="${abs}"`);
    return `<img${cleaned}>`;
  });

  // Resolve relative hrefs (and any non-img src) to the Discourse origin
  return imgRewritten
    .replace(/\bhref="\/(?!\/)/gi, `href="${base}/`)
    .replace(/\bhref='\/(?!\/)/gi, `href='${base}/`);
}

/**
 * Hydrates visible proxyable images inside `root`.
 * Skips prose images while `hidePostImages` is active (unless the user explicitly
 * clicked that image's placeholder and marked `data-ld-img-revealed="1"`).
 */
export function hydrateProxiedImages(
  root: HTMLElement,
  opts: { apiOrigin: string; hidePostImages: boolean; hideAvatars: boolean }
): void {
  const imgs = root.querySelectorAll<HTMLImageElement>('img[data-ld-proxy-src], img[src]');
  imgs.forEach((img) => {
    if (img.dataset.ldProxyLoaded === '1' || img.dataset.ldProxyPending === '1') return;

    const existingProxySrc = img.getAttribute('data-ld-proxy-src');
    const candidate = existingProxySrc || resolveProxyableUrl(img.getAttribute('src') || '', opts.apiOrigin);
    if (!candidate) return;

    if (!existingProxySrc) {
      img.setAttribute('data-ld-proxy-src', candidate);
      img.setAttribute('src', TRANSPARENT_IMG_URI);
      img.removeAttribute('srcset');
    }

    const isAvatar =
      img.classList.contains('avatar') ||
      Boolean(img.closest('[data-ld-avatar="1"]')) ||
      /\/user_avatar\//i.test(candidate);

    if (isAvatar && opts.hideAvatars) return;

    const isEmoji =
      img.classList.contains('emoji') || /\/images\/emoji\//i.test(candidate);

    const isProseImage = !isAvatar && !isEmoji;
    if (isProseImage && opts.hidePostImages && img.getAttribute('data-ld-img-revealed') !== '1') {
      return;
    }

    if (isCfChallengeActive()) return;

    img.dataset.ldProxyPending = '1';
    scheduleMediaJob(async () => {
      if (!img.isConnected || isCfChallengeActive()) {
        delete img.dataset.ldProxyPending;
        return;
      }
      const dataUrl = await fetchProxiedDataUrl(candidate);
      delete img.dataset.ldProxyPending;
      if (!img.isConnected) return;
      if (dataUrl) {
        img.src = dataUrl;
        img.dataset.ldProxyLoaded = '1';
      }
    });
  });
}
