import { getThemeRuntime } from '../theme/runtime';

export interface EnhanceProseOptions {
  autoFoldLongCode: boolean;
  /** Origin for resolving relative video/upload URLs (defaults to runtime.siteOrigin). */
  origin?: string;
  /** When true (workplace host), never auto-load cross-origin video streams. */
  isWorkplaceHost?: boolean;
  /** When true, hides raw Discourse `.poll` markup because `<PollCard>` renders it interactively. */
  hideRawPolls?: boolean;
  onToast?: (msg: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

const LANG_CLASS_RE = /\blang(?:uage)?-([a-z0-9_+#.-]+)\b/i;
const IGNORED_LANGS = new Set(['auto', 'nohighlight', 'plaintext', 'text', 'none']);

function extractCodeLanguage(pre: HTMLPreElement): string {
  const code = pre.querySelector('code');
  const cls = `${code?.className || ''} ${pre.className || ''}`;
  const m = LANG_CLASS_RE.exec(cls);
  if (!m) return '';
  const lang = m[1].toLowerCase();
  return IGNORED_LANGS.has(lang) ? '' : lang;
}

function resolveMediaUrl(raw: string, origin: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${origin.replace(/\/+$/, '')}${trimmed}`;
  return trimmed;
}

function formatDiscourseLocalDate(el: HTMLElement): string | null {
  const dateAttr = el.getAttribute('data-date');
  if (!dateAttr) return null;
  const timeAttr = el.getAttribute('data-time');
  const tzAttr = el.getAttribute('data-timezone');
  const rawIso = timeAttr ? `${dateAttr}T${timeAttr}` : `${dateAttr}T00:00:00`;
  const textContent = (el.textContent || '').trim();
  const parsed = new Date(
    /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(textContent)
      ? textContent
      : tzAttr === 'UTC' || tzAttr === 'Etc/UTC'
        ? `${rawIso}Z`
        : rawIso
  );
  if (Number.isNaN(parsed.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = parsed.getFullYear();
  const mo = pad(parsed.getMonth() + 1);
  const d = pad(parsed.getDate());
  if (!timeAttr) return `${y}-${mo}-${d}`;
  return `${y}-${mo}-${d} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

/**
 * Polishes Discourse `cooked` HTML inside any theme's reading canvas:
 * - Adds Copy, Language Badge & Fold buttons to code blocks (and strips dead native buttons)
 * - Normalizes lazy images & marks lightbox-clickable images (skipping emojis/avatars/onebox icons)
 * - Enables click-to-reveal & keyboard support on Discourse `.spoiled` / `.spoiler` / `.spoiler-blurred`
 * - Converts dead `.video-placeholder-container` & `.lazyYT` embeds into playable/clickable media
 * - Formats `.discourse-local-date` timestamps cleanly in local time
 * - Strips Discourse lightbox meta overlays & hides duplicated raw `.poll` markup when PollCard is active
 *
 * All generated classes use the active theme's `classPrefix`, so multiple themes
 * stay isolated and CSS rules match `.${prefix}-prose` / `.${prefix}-code-toolbar`.
 */
export function enhanceDiscourseProse(root: HTMLElement, opts: EnhanceProseOptions): void {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const siteOrigin = (opts.origin || runtime.siteOrigin || 'https://linux.do').replace(/\/+$/, '');
  const proseSelector = `.${prefix}-prose, [data-ld-part="prose"]`;

  // Incremental fast-path: when called on an article container after `loadMore`,
  // process only newly added prose blocks instead of re-querying all prior floors.
  const isProseSelf = root.matches(proseSelector);
  const targets: HTMLElement[] = isProseSelf
    ? [root]
    : Array.from(root.querySelectorAll<HTMLElement>(proseSelector));
  const foldTag = `${opts.autoFoldLongCode ? '1' : '0'}:${opts.hideRawPolls ? '1' : '0'}`;

  for (const container of targets) {
    if (container.dataset.ldProseDone === foldTag) continue;
    container.dataset.ldProseDone = foldTag;

    // 0. Hide duplicated raw Discourse `.poll` HTML when interactive `<PollCard>` is mounted
    const shouldHidePolls =
      Boolean(opts.hideRawPolls) || container.getAttribute('data-ld-has-polls') === '1';
    container.querySelectorAll<HTMLElement>('div.poll').forEach((pollEl) => {
      if (shouldHidePolls) pollEl.setAttribute('data-ld-raw-poll-hidden', '1');
      else pollEl.removeAttribute('data-ld-raw-poll-hidden');
    });

    // 1. Code blocks: strip dead native copy wrapper, add language pill + copy + fold
    container.querySelectorAll<HTMLElement>('.codeblock-button-wrapper').forEach((el) => el.remove());

    container.querySelectorAll<HTMLPreElement>('pre').forEach((pre) => {
      if (pre.dataset.ldEnhanced === '1') {
        // Live-update folding state when user toggles `autoFoldLongCode` while reading.
        const lines = Number(pre.dataset.ldLines || 0);
        const foldBtn = pre.nextElementSibling?.querySelector<HTMLButtonElement>('[data-ld-fold-btn]');
        if (lines >= 18) {
          pre.classList.toggle('is-folded', opts.autoFoldLongCode);
          if (foldBtn) {
            foldBtn.textContent = opts.autoFoldLongCode ? `展开 (${lines} 行)` : '收起代码';
          }
        }
        return;
      }
      pre.dataset.ldEnhanced = '1';

      const rawText = pre.querySelector('code')?.textContent || pre.textContent || '';
      const lineCount = rawText.split('\n').length;
      pre.dataset.ldLines = String(lineCount);

      const toolbar = document.createElement('div');
      toolbar.className = `${prefix}-code-toolbar`;
      toolbar.setAttribute('data-ld-code-toolbar', '1');

      const lang = extractCodeLanguage(pre);
      if (lang) {
        const badge = document.createElement('span');
        badge.setAttribute('data-ld-code-lang', '1');
        badge.textContent = lang;
        toolbar.appendChild(badge);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = `${prefix}-code-btn`;
      copyBtn.setAttribute('data-ld-code-btn', '1');
      copyBtn.textContent = '复制代码';
      // Read DOM text lazily on click so we never retain duplicate copies of every
      // code snippet in closure memory across long threads.
      copyBtn.onclick = async (ev) => {
        ev.stopPropagation();
        const codeText = pre.querySelector('code')?.textContent || pre.textContent || '';
        try {
          await navigator.clipboard.writeText(codeText);
          copyBtn.textContent = '已复制';
          opts.onToast?.('代码已复制到剪贴板', 'success');
          window.setTimeout(() => {
            copyBtn.textContent = '复制代码';
          }, 1600);
        } catch {
          opts.onToast?.('复制失败', 'error');
        }
      };
      toolbar.appendChild(copyBtn);

      if (lineCount >= 18) {
        if (opts.autoFoldLongCode) pre.classList.add('is-folded');
        const foldBtn = document.createElement('button');
        foldBtn.type = 'button';
        foldBtn.className = `${prefix}-code-btn`;
        foldBtn.setAttribute('data-ld-code-btn', '1');
        foldBtn.setAttribute('data-ld-fold-btn', '');
        foldBtn.textContent = opts.autoFoldLongCode ? `展开 (${lineCount} 行)` : '收起代码';
        foldBtn.onclick = (ev) => {
          ev.stopPropagation();
          const folded = pre.classList.toggle('is-folded');
          foldBtn.textContent = folded ? `展开 (${lineCount} 行)` : '收起代码';
        };
        toolbar.appendChild(foldBtn);
      }

      pre.insertAdjacentElement('afterend', toolbar);
    });

    // 2. Spoilers (universal blur + click/keyboard reveal across all themes & workplace hosts)
    container
      .querySelectorAll<HTMLElement>(
        '.spoiler, .spoiled, .spoiler-blurred, [data-spoiler-state="blurred"]'
      )
      .forEach((sp) => {
        if (sp.dataset.ldSpoiler === '1') return;
        sp.dataset.ldSpoiler = '1';
        sp.classList.add(`${prefix}-spoiler-blur`);
        sp.setAttribute('data-ld-spoiler-blur', '1');
        sp.setAttribute('role', 'button');
        sp.setAttribute('tabindex', '0');
        sp.title = '点击显示隐藏内容';
        const toggle = (ev?: Event) => {
          if (ev && (ev.target as Element | null)?.closest?.('a[href]') && sp.classList.contains('is-revealed')) {
            return;
          }
          sp.classList.toggle('is-revealed');
        };
        sp.onclick = (ev) => toggle(ev);
        sp.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            toggle(ev);
          }
        };
      });

    // 3. Discourse video placeholders -> playable <video> (or CSP-safe link card on workplace hosts)
    container
      .querySelectorAll<HTMLElement>('.video-placeholder-container[data-video-src]')
      .forEach((holder) => {
        if (holder.dataset.ldVideoDone === '1') return;
        holder.dataset.ldVideoDone = '1';
        const videoSrc = resolveMediaUrl(holder.getAttribute('data-video-src') || '', siteOrigin);
        if (!videoSrc) return;
        const thumbSrc = resolveMediaUrl(holder.getAttribute('data-thumbnail-src') || '', siteOrigin);

        holder.innerHTML = '';
        if (opts.isWorkplaceHost) {
          const link = document.createElement('a');
          link.href = videoSrc;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.setAttribute('data-ld-video-card', '1');
          link.textContent = '▶ 视频附件 · 点击在新标签页播放';
          holder.appendChild(link);
        } else {
          const video = document.createElement('video');
          video.controls = true;
          video.preload = 'metadata';
          video.playsInline = true;
          video.src = videoSrc;
          if (thumbSrc) video.poster = thumbSrc;
          video.setAttribute('data-ld-video-player', '1');
          holder.appendChild(video);
        }
      });

    // 4. Discourse lazy YouTube placeholders -> clean clickable media card
    container.querySelectorAll<HTMLElement>('.lazyYT[data-youtube-id]').forEach((yt) => {
      if (yt.dataset.ldYtDone === '1') return;
      yt.dataset.ldYtDone = '1';
      const ytId = (yt.getAttribute('data-youtube-id') || '').trim();
      if (!/^[a-zA-Z0-9_-]{6,20}$/.test(ytId)) return;
      const ytTitle = (yt.getAttribute('data-youtube-title') || `YouTube (${ytId})`).trim();
      const link = document.createElement('a');
      link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('data-ld-yt-card', '1');
      link.textContent = `▶ YouTube · ${ytTitle}`;
      yt.innerHTML = '';
      yt.appendChild(link);
    });

    // 5. Discourse local dates -> viewer's local formatted time pill
    container.querySelectorAll<HTMLElement>('.discourse-local-date').forEach((dateEl) => {
      if (dateEl.dataset.ldDateDone === '1') return;
      dateEl.dataset.ldDateDone = '1';
      const formatted = formatDiscourseLocalDate(dateEl);
      if (formatted) {
        const orig = (dateEl.textContent || '').trim();
        if (orig && !dateEl.title) dateEl.title = orig;
        dateEl.textContent = formatted;
      }
    });

    // 6. Optimize images & remove Discourse lightbox meta footer clutter
    container.querySelectorAll<HTMLElement>('.lightbox-wrapper .meta').forEach((el) => {
      el.remove();
    });

    container.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      if (img.dataset.ldImg === '1') return;
      // Reaction artwork lives inside the prose block but is a 15px inline glyph,
      // not a content image. Classifying it as `<prefix>-content-img` gives it
      // `display: block`, which breaks the reaction pill layout.
      if (/-reaction-img\b/.test(img.className)) return;
      img.dataset.ldImg = '1';
      const eager = Boolean(container.closest('[data-ld-preview]') || container.hasAttribute('data-ld-preview'));
      if (eager) img.loading = 'eager';
      else if (!img.loading) img.loading = 'lazy';
      img.decoding = 'async';

      const srcAttr = img.getAttribute('data-ld-proxy-src') || img.src || '';
      const isEmoji =
        img.classList.contains('emoji') ||
        img.classList.contains('emoji-only') ||
        srcAttr.includes('/images/emoji/') ||
        srcAttr.includes('/emoji/');
      const isInlineDecor =
        isEmoji ||
        img.classList.contains('avatar') ||
        img.classList.contains('site-icon') ||
        img.classList.contains('onebox-avatar') ||
        (img.classList.contains('thumbnail') && Boolean(img.closest('aside.onebox')));

      if (isEmoji) {
        img.classList.add(`${prefix}-emoji`);
      } else if (!isInlineDecor) {
        img.classList.add(`${prefix}-content-img`);
        // Reserve intrinsic aspect ratio from Discourse's cooked width/height
        // attributes to prevent scroll jump (CLS) while lazy images decode.
        const w = Number(img.getAttribute('width') || 0);
        const h = Number(img.getAttribute('height') || 0);
        // Preview images must use their real bitmap size. An aspect-ratio box
        // reserved for Discourse's transparent placeholder collapses to nothing
        // until the upload URL resolves.
        if (eager) img.style.aspectRatio = '';
        else if (w > 20 && h > 20 && !img.style.aspectRatio) {
          img.style.aspectRatio = `${w} / ${h}`;
        }
      }
    });
  }
}
