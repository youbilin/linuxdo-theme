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
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>'
    );
}
