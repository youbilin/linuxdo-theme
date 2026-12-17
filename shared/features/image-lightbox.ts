/* ==========================================================================
   Enhanced Image Preview Lightbox (from urzeye/linuxdo-moyu + czm15053/im)
   - Zoom (wheel + buttons, 0.25x–5x), drag pan, rotate 90°, multi-image
     gallery prev/next (`←`/`→`), `Esc` close, focus restoration.
   - Single reusable overlay cleanly torn down via Scope on dispose.
   ========================================================================== */

import type { FeatureModule } from './types';

const LIGHTBOX_STYLE = `
[data-ld-lightbox-layer] {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  background: rgba(10, 12, 16, 0.88);
  backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  user-select: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
}
[data-ld-lightbox-stage] {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: grab;
}
[data-ld-lightbox-stage]:active {
  cursor: grabbing;
}
[data-ld-lightbox-img] {
  max-width: 90vw;
  max-height: 82vh;
  object-fit: contain;
  border-radius: 6px;
  transition: transform 0.12s ease-out;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  pointer-events: none;
}
[data-ld-lightbox-bar] {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  margin-bottom: 18px;
  border-radius: 999px;
  background: rgba(28, 30, 36, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #f5f5f7;
  font-size: 13px;
}
[data-ld-lightbox-btn] {
  background: rgba(255, 255, 255, 0.1);
  color: #f5f5f7;
  border: 0;
  border-radius: 999px;
  padding: 5px 11px;
  font-size: 12px;
  cursor: pointer;
}
[data-ld-lightbox-btn]:hover {
  background: rgba(255, 255, 255, 0.22);
}
`;

export function resolveFullImageSrc(img: HTMLImageElement): string {
  // On workplace hosts where images are proxied via MV3 SW into local data URLs,
  // NEVER bypass the proxy with raw `a.lightbox[href="https://linux.do/..."]`,
  // which would fail host CSP img-src and leak the workplace Referer.
  if (img.hasAttribute('data-ld-proxy-src') || img.dataset.ldProxyLoaded === '1') {
    const src = img.currentSrc || img.src || '';
    if (src.startsWith('data:') || src.startsWith('blob:')) return src;
    return '';
  }
  const link = img.closest<HTMLAnchorElement>('a.lightbox, a[href]');
  if (link?.href && /\.(png|jpe?g|gif|webp|avif|svg)(?:\?|$)/i.test(link.href)) {
    return link.href;
  }
  return img.currentSrc || img.src || '';
}

export const imageLightboxFeature: FeatureModule = {
  id: 'image-lightbox',
  signature(settings) {
    return settings.enhancedImageViewer ? 'on' : null;
  },
  mount(ctx) {
    const { scope, adapter } = ctx;
    scope.style('feat-image-lightbox', LIGHTBOX_STYLE);

    let overlay: HTMLDivElement | null = null;
    let prevFocus: HTMLElement | null = null;

    const close = () => {
      if (overlay) {
        overlay.remove();
        overlay = null;
      }
      if (prevFocus && prevFocus.isConnected) {
        try {
          prevFocus.focus();
        } catch {
          /* ignore */
        }
      }
      prevFocus = null;
    };

    const open = (urls: string[], startIndex: number) => {
      close();
      if (!urls.length) return;
      prevFocus = document.activeElement as HTMLElement | null;

      let index = Math.max(0, Math.min(startIndex, urls.length - 1));
      let scale = 1;
      let rotate = 0;
      let tx = 0;
      let ty = 0;
      let dragging = false;
      let startX = 0;
      let startY = 0;

      const layer = document.createElement('div');
      layer.setAttribute('data-ld-lightbox-layer', '1');
      layer.setAttribute('data-ld-feat-own', '1');
      layer.setAttribute('role', 'dialog');
      layer.setAttribute('aria-modal', 'true');
      layer.setAttribute('aria-label', '图片增强预览');

      const stage = document.createElement('div');
      stage.setAttribute('data-ld-lightbox-stage', '1');

      const img = document.createElement('img');
      img.setAttribute('data-ld-lightbox-img', '1');
      img.alt = '预览图片';
      stage.appendChild(img);

      const bar = document.createElement('div');
      bar.setAttribute('data-ld-lightbox-bar', '1');

      const counter = document.createElement('span');
      const zoomLabel = document.createElement('span');

      const applyTransform = () => {
        img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale}) rotate(${rotate}deg)`;
        zoomLabel.textContent = `${Math.round(scale * 100)}%`;
        counter.textContent = `${index + 1} / ${urls.length}`;
      };

      const loadSlide = (nextIdx: number) => {
        index = ((nextIdx % urls.length) + urls.length) % urls.length;
        scale = 1;
        rotate = 0;
        tx = 0;
        ty = 0;
        img.src = urls[index];
        applyTransform();
      };

      const makeBtn = (label: string, title: string, onClick: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-ld-lightbox-btn', '1');
        b.textContent = label;
        b.title = title;
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onClick();
        });
        return b;
      };

      if (urls.length > 1) {
        bar.appendChild(makeBtn('←', '上一张', () => loadSlide(index - 1)));
        bar.appendChild(counter);
        bar.appendChild(makeBtn('→', '下一张', () => loadSlide(index + 1)));
      }
      bar.appendChild(makeBtn('−', '缩小', () => { scale = Math.max(0.25, scale - 0.25); applyTransform(); }));
      bar.appendChild(zoomLabel);
      bar.appendChild(makeBtn('+', '放大', () => { scale = Math.min(5, scale + 0.25); applyTransform(); }));
      bar.appendChild(makeBtn('↻', '旋转 90°', () => { rotate = (rotate + 90) % 360; applyTransform(); }));
      bar.appendChild(makeBtn('1:1', '重置', () => { scale = 1; rotate = 0; tx = 0; ty = 0; applyTransform(); }));
      bar.appendChild(makeBtn('原图', '新标签打开', () => window.open(urls[index], '_blank', 'noopener')));
      bar.appendChild(makeBtn('✕', '关闭 (Esc)', close));

      stage.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const delta = ev.deltaY < 0 ? 0.18 : -0.18;
        scale = Math.min(5, Math.max(0.25, Number((scale + delta).toFixed(2))));
        applyTransform();
      }, { passive: false });

      stage.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;
        dragging = true;
        startX = ev.clientX - tx;
        startY = ev.clientY - ty;
      });
      layer.addEventListener('mousemove', (ev) => {
        if (!dragging) return;
        tx = ev.clientX - startX;
        ty = ev.clientY - startY;
        img.style.transition = 'none';
        applyTransform();
      });
      layer.addEventListener('mouseup', () => {
        dragging = false;
        img.style.transition = '';
      });

      stage.addEventListener('click', (ev) => {
        if (ev.target === stage) close();
      });

      const onKey = (ev: KeyboardEvent) => {
        if (!overlay) return;
        if (ev.key === 'Escape') {
          ev.preventDefault();
          close();
        } else if (ev.key === 'ArrowLeft' && urls.length > 1) {
          ev.preventDefault();
          loadSlide(index - 1);
        } else if (ev.key === 'ArrowRight' && urls.length > 1) {
          ev.preventDefault();
          loadSlide(index + 1);
        } else if (ev.key === '+' || ev.key === '=') {
          scale = Math.min(5, scale + 0.25);
          applyTransform();
        } else if (ev.key === '-') {
          scale = Math.max(0.25, scale - 0.25);
          applyTransform();
        }
      };

      document.addEventListener('keydown', onKey);
      const origRemove = layer.remove.bind(layer);
      layer.remove = () => {
        document.removeEventListener('keydown', onKey);
        origRemove();
      };

      layer.append(stage, bar);
      document.body.appendChild(layer);
      overlay = layer;
      loadSlide(index);
    };

    scope.on(
      ctx.root as HTMLElement,
      'click',
      (e: MouseEvent) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
        const target = e.target as Element | null;
        const img = target?.closest?.<HTMLImageElement>(adapter.postImageSelector);
        if (!img) return;
        if (
          img.classList.contains('emoji') ||
          img.classList.contains('emoji-only') ||
          img.classList.contains('avatar') ||
          img.classList.contains('site-icon') ||
          img.classList.contains('onebox-avatar') ||
          img.hasAttribute('data-ld-avatar')
        ) {
          return;
        }
        const src = resolveFullImageSrc(img);
        if (!src) return;
        e.preventDefault();
        e.stopPropagation();

        const scopeEl = img.closest(adapter.postBodySelector) || ctx.root;
        const imgs = Array.from(scopeEl.querySelectorAll<HTMLImageElement>(adapter.postImageSelector));
        const urls = imgs.map(resolveFullImageSrc).filter(Boolean);
        const startIdx = Math.max(0, urls.indexOf(src));
        open(urls.length ? urls : [src], startIdx);
      },
      true
    );

    scope.add(close);
  },
};
