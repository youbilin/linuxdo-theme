/* Small HTML helpers shared by themes. Kept dependency-free so they stay cheap
   enough to call per-feed-row on every render. */

const ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
};

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Discourse `excerpt` / `cooked` -> plain text.
 * Order matters: strip tags first, then decode entities, so an escaped
 * `&lt;script&gt;` never turns into a real tag inside the output.
 */
export function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(nbsp|lt|gt|amp|quot|#39|#x27|apos);/g, (m) => ENTITY_MAP[m] || m)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Truncates plain text without cutting a surrogate pair in half. */
export function truncateText(text: string, max: number): string {
  if (max <= 0) return '';
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max).join('')}…`;
}
