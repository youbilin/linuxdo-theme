import { getThemeRuntime } from '../theme/runtime';

/**
 * Polishes Discourse `cooked` HTML inside any theme's reading canvas:
 * - Adds Copy & Fold buttons to long code blocks
 * - Normalizes lazy images & marks lightbox-clickable images (skipping emojis/avatars)
 * - Enables click-to-reveal on Discourse `.spoiled` / `.spoiler` elements
 * - Strips Discourse lightbox meta overlays that duplicate filenames
 *
 * All generated classes use the active theme's `classPrefix`, so multiple themes
 * stay isolated and CSS rules match `.${prefix}-prose` / `.${prefix}-code-toolbar`.
 */
export function enhanceDiscourseProse(
  root: HTMLElement,
  opts: {
    autoFoldLongCode: boolean;
    onToast?: (msg: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
  }
): void {
  const prefix = getThemeRuntime().classPrefix;
  const proseSelector = `.${prefix}-prose, [data-ld-part="prose"]`;

  // Incremental fast-path: when called on an article container after `loadMore`,
  // process only newly added prose blocks instead of re-querying all prior floors.
  const isProseSelf = root.matches(proseSelector);
  const targets: HTMLElement[] = isProseSelf
    ? [root]
    : Array.from(root.querySelectorAll<HTMLElement>(proseSelector));
  const foldTag = opts.autoFoldLongCode ? '1' : '0';

  for (const container of targets) {
    if (container.dataset.ldProseDone === foldTag) continue;
    container.dataset.ldProseDone = foldTag;

    // 1. Code blocks: copy + fold for long snippets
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

    // 2. Spoilers
    container.querySelectorAll<HTMLElement>('.spoiler, .spoiled').forEach((sp) => {
      if (sp.dataset.ldSpoiler === '1') return;
      sp.dataset.ldSpoiler = '1';
      sp.classList.add(`${prefix}-spoiler-blur`);
      sp.title = '点击显示隐藏内容';
      sp.onclick = () => sp.classList.toggle('is-revealed');
    });

    // 3. Optimize images & remove Discourse lightbox meta footer clutter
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
      const isEmoji =
        img.classList.contains('emoji') ||
        img.classList.contains('avatar') ||
        img.classList.contains('site-icon') ||
        img.src.includes('/images/emoji/') ||
        img.src.includes('/emoji/');
      if (isEmoji) {
        img.classList.add(`${prefix}-emoji`);
      } else {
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
