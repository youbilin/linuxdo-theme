/**
 * Polishes Discourse `cooked` HTML inside our Apple UI reading canvas:
 * - Adds Copy & Fold buttons to long code blocks
 * - Normalizes lazy images & marks lightbox-clickable images (skipping emojis/avatars)
 * - Enables click-to-reveal on Discourse `.spoiled` / `.spoiler` elements
 * - Strips Discourse lightbox meta overlays that duplicate filenames
 */
export function enhanceDiscourseProse(
  root: HTMLElement,
  opts: {
    autoFoldLongCode: boolean;
    onToast?: (msg: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
  }
): void {
  // 1. Code blocks: copy + fold for long snippets
  root.querySelectorAll<HTMLPreElement>('pre').forEach((pre) => {
    if (pre.dataset.ldEnhanced === '1') return;
    if (!pre.closest('.ld-prose')) return;
    pre.dataset.ldEnhanced = '1';

    const codeEl = pre.querySelector('code');
    const text = codeEl?.textContent || pre.textContent || '';
    const lineCount = text.split('\n').length;

    const toolbar = document.createElement('div');
    toolbar.className = 'ld-code-toolbar';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ld-code-btn';
    copyBtn.textContent = '复制代码';
    copyBtn.onclick = async (ev) => {
      ev.stopPropagation();
      try {
        await navigator.clipboard.writeText(text);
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

    if (opts.autoFoldLongCode && lineCount >= 18) {
      pre.classList.add('is-folded');
      const foldBtn = document.createElement('button');
      foldBtn.type = 'button';
      foldBtn.className = 'ld-code-btn';
      foldBtn.textContent = `展开 (${lineCount} 行)`;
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
  root.querySelectorAll<HTMLElement>('.spoiler, .spoiled').forEach((sp) => {
    if (sp.dataset.ldSpoiler === '1') return;
    if (!sp.closest('.ld-prose')) return;
    sp.dataset.ldSpoiler = '1';
    sp.classList.add('ld-spoiler-blur');
    sp.title = '点击显示隐藏内容';
    sp.onclick = () => sp.classList.toggle('is-revealed');
  });

  // 3. Optimize images & remove Discourse lightbox meta footer clutter
  root.querySelectorAll<HTMLElement>('.lightbox-wrapper .meta').forEach((el) => {
    el.remove();
  });

  root.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    if (img.dataset.ldImg === '1') return;
    if (!img.closest('.ld-prose')) return;
    img.dataset.ldImg = '1';
    if (!img.loading) img.loading = 'lazy';
    img.decoding = 'async';
    const isEmoji =
      img.classList.contains('emoji') ||
      img.classList.contains('avatar') ||
      img.classList.contains('site-icon') ||
      img.src.includes('/images/emoji/') ||
      img.src.includes('emoji');
    if (isEmoji) {
      img.classList.add('ld-emoji');
    } else {
      img.classList.add('ld-content-img');
    }
  });
}
