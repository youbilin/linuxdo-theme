import { escapeHtml } from './html';

/**
 * Local side-by-side preview used while Discourse `/posts/preview.json` is in
 * flight or unavailable. Input is escaped before any markup is added.
 */
export function renderMarkdownFallback(raw: string): string {
  if (!raw.trim()) return '';
  const escaped = escapeHtml(raw).replace(/\r\n/g, '\n');
  const blocks = escaped.split(/\n{2,}/);
  return blocks
    .map((block) => renderBlock(block))
    .filter(Boolean)
    .join('');
}

function renderBlock(block: string): string {
  const fence = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(block.trim());
  if (fence) return `<pre><code>${fence[1]}</code></pre>`;

  const lines = block.split('\n');
  if (lines.every((line) => line.startsWith('&gt; ') || line === '&gt;')) {
    const inner = lines
      .map((line) => line.replace(/^&gt; ?/, ''))
      .join('<br>');
    return `<blockquote><p>${inlineFormat(inner)}</p></blockquote>`;
  }
  if (lines.every((line) => /^(?:- |\* |\d+\. )/.test(line))) {
    const items = lines
      .map((line) => `<li>${inlineFormat(line.replace(/^(?:- |\* |\d+\. )/, ''))}</li>`)
      .join('');
    const ordered = /^\d+\. /.test(lines[0]);
    return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
  }
  if (lines.length === 1) {
    const heading = /^(#{1,4}) (.+)$/.exec(lines[0]);
    if (heading) {
      const level = heading[1].length;
      return `<h${level}>${inlineFormat(heading[2])}</h${level}>`;
    }
  }
  return `<p>${lines.map((line) => inlineFormat(line)).join('<br>')}</p>`;
}

function inlineFormat(text: string): string {
  return text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => renderImage(label, url))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>'
    );
}

/** Turns a cooked or local preview image into a URL the browser can actually load. */
export function absolutizePreviewUrl(raw: string, origin = 'https://linux.do'): string {
  const url = raw.trim();
  if (!url || url.startsWith('upload://') || url.startsWith('data:')) return url.startsWith('data:') ? url : '';
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('/')) return `${origin.replace(/\/+$/, '')}${url}`;
  if (/^https?:\/\//i.test(url)) return url;
  return '';
}

function renderImage(label: string, url: string): string {
  const src = absolutizePreviewUrl(url.replace(/&amp;/g, '&'));
  if (!src) return '';
  const alt = label.replace(/\|.*$/, '').replace(/"/g, '');
  return `<img src="${src}" alt="${alt}" loading="eager" decoding="async">`;
}

/** Rewrites preview <img> tags so lazy/upload placeholders still paint. */
export function hydratePreviewImages(root: ParentNode, origin = 'https://linux.do'): void {
  root.querySelectorAll('img').forEach((img) => {
    const current = img.getAttribute('src') || '';
    const fromData = img.getAttribute('data-src') || img.getAttribute('data-large-src') || '';
    let src = absolutizePreviewUrl(current, origin) || absolutizePreviewUrl(fromData, origin);
    if (!src) {
      const href = img.closest('a')?.getAttribute('href') || '';
      src = absolutizePreviewUrl(href, origin);
    }
    if (src) img.src = src;
    img.loading = 'eager';
    img.decoding = 'async';
  });
}
