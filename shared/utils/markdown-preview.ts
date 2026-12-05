import { escapeHtml } from './html';

/**
 * Local side-by-side preview used while Discourse `/posts/preview.json` is in
 * flight or unavailable. Input is escaped before any markup is added.
 *
 * Discourse leaves freshly uploaded images as `upload://…` (and, once cooked,
 * as `<img src="/images/transparent.png" data-orig-src="upload://…">`). The
 * stock composer resolves those with `/uploads/lookup-urls`. This preview does
 * the same, and paints `/uploads/short-url/…` immediately so the image is not
 * blank while that lookup is in flight.
 */
export function renderMarkdownFallback(raw: string, origin = 'https://linux.do'): string {
  if (!raw.trim()) return '';
  const escaped = escapeHtml(raw).replace(/\r\n/g, '\n');
  const blocks = escaped.split(/\n{2,}/);
  return blocks
    .map((block) => renderBlock(block, origin))
    .filter(Boolean)
    .join('');
}

function renderBlock(block: string, origin: string): string {
  const fence = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(block.trim());
  if (fence) return `<pre><code>${fence[1]}</code></pre>`;

  const lines = block.split('\n');
  if (lines.every((line) => line.startsWith('&gt; ') || line === '&gt;')) {
    const inner = lines
      .map((line) => line.replace(/^&gt; ?/, ''))
      .join('<br>');
    return `<blockquote><p>${inlineFormat(inner, origin)}</p></blockquote>`;
  }
  if (lines.every((line) => /^(?:- |\* |\d+\. )/.test(line))) {
    const items = lines
      .map((line) => `<li>${inlineFormat(line.replace(/^(?:- |\* |\d+\. )/, ''), origin)}</li>`)
      .join('');
    const ordered = /^\d+\. /.test(lines[0]);
    return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
  }
  if (lines.length === 1) {
    const heading = /^(#{1,4}) (.+)$/.exec(lines[0]);
    if (heading) {
      const level = heading[1].length;
      return `<h${level}>${inlineFormat(heading[2], origin)}</h${level}>`;
    }
  }
  return `<p>${lines.map((line) => inlineFormat(line, origin)).join('<br>')}</p>`;
}

function inlineFormat(text: string, origin: string): string {
  return text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => renderImage(label, url, origin))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>'
    );
}

/** Discourse's invisible stand-in, not a photo the preview should keep. */
export function isPlaceholderPreviewSrc(raw: string): boolean {
  const url = raw.trim();
  if (!url) return true;
  if (/^upload:\/\//i.test(url)) return true;
  if (/^data:/i.test(url)) return url.length < 256;
  return (
    /\/images\/transparent\.(?:png|gif|webp)(?:[?#]|$)/i.test(url) ||
    /\/images\/(?:image-placeholder|placeholder)[^/?#]*(?:[?#]|$)/i.test(url) ||
    /\/404(?:[?#]|$)/.test(url)
  );
}

/** Turns a cooked or local preview image into a URL the browser can actually load. */
export function absolutizePreviewUrl(raw: string, origin = 'https://linux.do'): string {
  const url = raw.trim().replace(/&amp;/g, '&');
  if (!url) return '';
  if (/^data:/i.test(url)) return url;
  const upload = /^upload:\/\/([a-zA-Z0-9]+)(\.[a-zA-Z0-9]+)?$/i.exec(url);
  if (upload) {
    return `${origin.replace(/\/+$/, '')}/uploads/short-url/${upload[1]}${upload[2] || ''}`;
  }
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('/')) return `${origin.replace(/\/+$/, '')}${url}`;
  if (/^https?:\/\//i.test(url)) return url;
  return '';
}

export interface PreviewImageAttrs {
  src?: string;
  dataSrc?: string;
  dataLargeSrc?: string;
  dataOrigSrc?: string;
  href?: string;
}

function looksLikeMediaUrl(url: string): boolean {
  return /\/uploads\/|\/secure(?:-media)?-uploads\/|\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?:[?#]|$)/i.test(url);
}

function usablePreviewUrl(raw: string | undefined, origin: string, requireMedia = false): string {
  if (!raw) return '';
  const abs = absolutizePreviewUrl(raw, origin);
  if (!abs || isPlaceholderPreviewSrc(abs)) return '';
  if (requireMedia && !looksLikeMediaUrl(abs)) return '';
  return abs;
}

/**
 * Picks a loadable image URL. A real `src` wins. Discourse's transparent
 * placeholder loses to `data-orig-src="upload://…"`, which becomes the
 * short-url redirect the browser can paint immediately.
 */
export function pickPreviewImageSrc(attrs: PreviewImageAttrs, origin = 'https://linux.do'): string {
  return (
    usablePreviewUrl(attrs.src, origin) ||
    usablePreviewUrl(attrs.dataOrigSrc, origin) ||
    usablePreviewUrl(attrs.dataLargeSrc, origin) ||
    usablePreviewUrl(attrs.dataSrc, origin) ||
    usablePreviewUrl(attrs.href, origin, true) ||
    ''
  );
}

function renderImage(label: string, url: string, origin: string): string {
  const decoded = url.replace(/&amp;/g, '&');
  const src = pickPreviewImageSrc({ src: decoded }, origin);
  if (!src) return '';
  const alt = label.replace(/\|.*$/, '').replace(/"/g, '');
  const orig = /^upload:\/\//i.test(decoded) ? ` data-orig-src="${decoded.replace(/"/g, '')}"` : '';
  return `<img src="${src}" alt="${alt}"${orig} loading="eager" decoding="async">`;
}

function firstSrcsetUrl(srcset: string): string {
  return srcset.split(',')[0]?.trim().split(/\s+/)[0] || '';
}

/** Rewrites preview <img> tags so lazy/upload placeholders still paint. */
export function hydratePreviewImages(root: ParentNode, origin = 'https://linux.do'): void {
  root.querySelectorAll('img').forEach((img) => {
    const src = pickPreviewImageSrc(
      {
        src: img.getAttribute('src') || '',
        dataOrigSrc: img.getAttribute('data-orig-src') || '',
        dataLargeSrc: img.getAttribute('data-large-src') || img.getAttribute('data-large-upload') || '',
        dataSrc:
          img.getAttribute('data-src') ||
          img.getAttribute('data-small-upload') ||
          firstSrcsetUrl(img.getAttribute('srcset') || ''),
        href: img.closest('a')?.getAttribute('href') || '',
      },
      origin
    );
    if (src) img.src = src;
    img.loading = 'eager';
    img.decoding = 'async';
  });
}

/** `upload://` ids still sitting on preview images, ready for lookup-urls. */
export function collectPreviewShortUrls(root: ParentNode): string[] {
  const found = new Set<string>();
  root.querySelectorAll('img[data-orig-src]').forEach((img) => {
    const orig = img.getAttribute('data-orig-src') || '';
    if (/^upload:\/\//i.test(orig)) found.add(orig);
  });
  return [...found];
}

/** Swaps short-url placeholders for the canonical upload URL from lookup-urls. */
export function applyResolvedUploadUrls(root: ParentNode, resolved: ReadonlyMap<string, string>): void {
  if (resolved.size === 0) return;
  root.querySelectorAll<HTMLImageElement>('img[data-orig-src]').forEach((img) => {
    const url = resolved.get(img.getAttribute('data-orig-src') || '');
    if (!url || img.src === url) return;
    img.src = url;
  });
}
