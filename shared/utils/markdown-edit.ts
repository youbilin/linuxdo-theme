/**
 * Caret-aware Markdown insertions for composer textareas.
 * Selection is wrapped; an empty caret inserts a placeholder the user can replace.
 */

export interface MarkdownEditResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

export interface MarkdownWrapSpec {
  before: string;
  after: string;
  /** Inserted when the selection is empty. */
  placeholder: string;
}

export function applyMarkdownWrap(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  spec: MarkdownWrapSpec
): MarkdownEditResult {
  const start = clampIndex(selectionStart, value.length);
  const end = clampIndex(Math.max(selectionEnd, start), value.length);
  const selected = value.slice(start, end);
  const inner = selected.length > 0 ? selected : spec.placeholder;
  const next = `${value.slice(0, start)}${spec.before}${inner}${spec.after}${value.slice(end)}`;
  const innerStart = start + spec.before.length;
  return {
    value: next,
    selectionStart: selected.length > 0 ? innerStart : innerStart,
    selectionEnd: innerStart + inner.length,
  };
}

export function applyMarkdownLinePrefix(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string
): MarkdownEditResult {
  const start = clampIndex(selectionStart, value.length);
  const end = clampIndex(Math.max(selectionEnd, start), value.length);
  const blockStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const blockEndIdx = value.indexOf('\n', end);
  const blockEnd = blockEndIdx === -1 ? value.length : blockEndIdx;
  const block = value.slice(blockStart, blockEnd);
  const lines = block.split('\n');
  const allPrefixed = lines.every((line) => line.startsWith(prefix) || line.length === 0);
  const nextLines = lines.map((line) => {
    if (!line) return line;
    return allPrefixed ? line.slice(prefix.length) : `${prefix}${line}`;
  });
  const nextBlock = nextLines.join('\n');
  const next = `${value.slice(0, blockStart)}${nextBlock}${value.slice(blockEnd)}`;
  return {
    value: next,
    selectionStart: blockStart,
    selectionEnd: blockStart + nextBlock.length,
  };
}

export function applyMarkdownLink(
  value: string,
  selectionStart: number,
  selectionEnd: number
): MarkdownEditResult {
  const start = clampIndex(selectionStart, value.length);
  const end = clampIndex(Math.max(selectionEnd, start), value.length);
  const selected = value.slice(start, end);
  const isUrl = /^https?:\/\//i.test(selected.trim());
  const label = selected && !isUrl ? selected : '链接文字';
  const href = isUrl ? selected.trim() : 'https://';
  const insertion = `[${label}](${href})`;
  const next = `${value.slice(0, start)}${insertion}${value.slice(end)}`;
  const hrefStart = start + label.length + 3;
  return {
    value: next,
    selectionStart: isUrl ? start + 1 : start + 1,
    selectionEnd: isUrl ? start + 1 + label.length : hrefStart + href.length,
  };
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return length;
  return Math.min(length, Math.max(0, index));
}
