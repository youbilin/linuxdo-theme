/* ==========================================================================
   Privacy Diagonal Watermark Overlay (from czm15053/im)
   - Renders a single fixed `pointer-events: none` layer backed by a lightweight
     SVG data-URL tile — zero DOM grid overhead, zero layout cost.
   ========================================================================== */

import type { FeatureModule } from './types';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildWatermarkDataUrl(text: string, gap: number, opacity: number): string {
  const size = Math.max(120, Math.min(480, Math.round(gap || 220)));
  const alpha = Math.max(0.02, Math.min(0.35, Number(opacity) || 0.08));
  const safeText = escapeXml((text || 'linux.do').trim().slice(0, 80));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
    `<text x="50%" y="50%" fill="rgba(128,128,128,${alpha})" font-size="14" ` +
    `font-family="-apple-system,BlinkMacSystemFont,Segoe UI,PingFang SC,sans-serif" ` +
    `text-anchor="middle" dominant-baseline="middle" transform="rotate(-28 ${size / 2} ${size / 2})">` +
    `${safeText}</text></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export const watermarkFeature: FeatureModule = {
  id: 'watermark',
  signature(settings) {
    if (!settings.watermarkEnabled || !settings.watermarkText?.trim()) return null;
    return JSON.stringify([settings.watermarkText, settings.watermarkGap, settings.watermarkOpacity]);
  },
  mount(ctx) {
    const { scope, settings } = ctx;
    if (typeof document === 'undefined' || !document.body) return;
    const layer = document.createElement('div');
    layer.setAttribute('data-ld-watermark', '1');
    layer.setAttribute('data-ld-feat-own', '1');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147482000',
      'pointer-events:none',
      'background-repeat:repeat',
      `background-image:${buildWatermarkDataUrl(settings.watermarkText, settings.watermarkGap, settings.watermarkOpacity)}`,
    ].join(';');
    scope.mountNode(document.body, layer);
  },
};
