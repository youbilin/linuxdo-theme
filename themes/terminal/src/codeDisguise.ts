/* ==========================================================================
   Deterministic Code-Embedded Disguise Engine for Terminal TUI
   - Generates realistic TypeScript / Rust / Python / Go code scaffolding
     deterministically from topic/post IDs so posts blend seamlessly as
     docstrings & inline review comments inside authentic source code.
   ========================================================================== */

export type CodeLang = 'ts' | 'rs' | 'py' | 'go';
export type TerminalVariant = 'claude' | 'codex' | 'nvim';
export type SynKind = 'kw' | 'type' | 'fn' | 'str' | 'num' | 'cmt' | 'op' | 'ident' | 'plain';

export interface SynToken {
  k: SynKind;
  t: string;
}

export interface CodeLine {
  lineNo: number;
  diff?: '+' | '-' | ' ';
  tokens: SynToken[];
}

export const CODE_LANGS: Array<{ id: CodeLang; label: string; ext: string; ft: string }> = [
  { id: 'ts', label: 'TS', ext: 'ts', ft: 'typescript' },
  { id: 'rs', label: 'RS', ext: 'rs', ft: 'rust' },
  { id: 'py', label: 'PY', ext: 'py', ft: 'python' },
  { id: 'go', label: 'GO', ext: 'go', ft: 'go' },
];

const KW_SET = new Set([
  'import', 'export', 'from', 'type', 'const', 'let', 'async', 'await', 'function', 'return',
  'if', 'else', 'true', 'false', 'readonly', 'pub', 'fn', 'use', 'mut', 'match', 'def',
  'assert', 'package', 'var', 'func', 'nil', 'error', 'int', 'usize', 'list',
]);

const TOKEN_RE =
  /(\/\/.*$|#.*$|'[^']*'|"[^"]*"|\b0x[0-9a-f]+\b|\b\d+\b|\b[A-Z][A-Za-z0-9_]*\b|\b[a-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[a-z_][A-Za-z0-9_]*\b|::|=>|->|:=|!=|[=<>!?:;.,]+|\s+|.)/gm;

function lexLine(src: string): SynToken[] {
  if (!src) return [];
  const out: SynToken[] = [];
  for (const m of src.matchAll(TOKEN_RE)) {
    const t = m[0];
    let k: SynKind = 'plain';
    if (t.startsWith('//') || t.startsWith('#')) k = 'cmt';
    else if (t.startsWith("'") || t.startsWith('"')) k = 'str';
    else if (/^(?:0x[0-9a-f]+|\d+)$/i.test(t)) k = 'num';
    else if (KW_SET.has(t)) k = 'kw';
    else if (/^[A-Z]/.test(t)) k = 'type';
    else if (/^[a-z_]/.test(t)) {
      const nextCh = src[m.index! + t.length];
      k = nextCh === '(' || nextCh === '!' ? 'fn' : 'ident';
    } else if (/^[:=<>!?.,;-]+$/.test(t)) k = 'op';
    out.push({ k, t });
  }
  return out;
}

function toLines(startLine: number, rows: string[], diffFirst?: '+' | '-'): CodeLine[] {
  return rows.map((src, i) => ({
    lineNo: startLine + i,
    diff: i === 0 && diffFirst ? diffFirst : ' ',
    tokens: lexLine(src),
  }));
}

export function langExt(lang: CodeLang): string {
  return CODE_LANGS.find((l) => l.id === lang)?.ext || 'ts';
}

export function langFiletype(lang: CodeLang): string {
  return CODE_LANGS.find((l) => l.id === lang)?.ft || 'typescript';
}

export function sanitizeSlug(raw?: string | null, fallback = 'core'): string {
  const s = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 22);
  return s || fallback;
}

export function buildFeedFilePath(feedKind: string, catSlug: string | null, lang: CodeLang): string {
  const ext = langExt(lang);
  const seg = catSlug ? sanitizeSlug(catSlug, 'module') : sanitizeSlug(feedKind, 'latest');
  if (lang === 'rs') return `crates/runtime/src/modules/${seg}.${ext}`;
  if (lang === 'py') return `services/dispatcher/modules/${seg}.${ext}`;
  if (lang === 'go') return `pkg/scheduler/${seg}_table.${ext}`;
  return `src/modules/${seg}/registry.${ext}`;
}

export function buildTopicFilePath(topicId: number, catSlug: string | null, lang: CodeLang): string {
  const ext = langExt(lang);
  const mod = sanitizeSlug(catSlug, 'handlers');
  if (lang === 'rs') return `crates/${mod}/src/session_${topicId}.${ext}`;
  if (lang === 'py') return `services/${mod}/session_${topicId}.${ext}`;
  if (lang === 'go') return `pkg/${mod}/handler_${topicId}.${ext}`;
  return `src/${mod}/session_${topicId}.${ext}`;
}

export function getCommentPrefix(lang: CodeLang) {
  if (lang === 'py') return { inline: '#', blockOpen: '"""', blockLine: ' ', blockClose: '"""' };
  if (lang === 'rs') return { inline: '///', blockOpen: '/*!', blockLine: '*', blockClose: '*/' };
  if (lang === 'go') return { inline: '//', blockOpen: '/*', blockLine: '*', blockClose: '*/' };
  return { inline: '//', blockOpen: '/**', blockLine: '*', blockClose: '*/' };
}

export function getFeedHeaderLines(filePath: string, lang: CodeLang, count: number): CodeLine[] {
  const cap = Math.max(count, 16);
  const map: Record<CodeLang, string[]> = {
    ts: [
      `// ${filePath} — active runtime thread dispatch table`,
      `import { RuntimeContext, ThreadSpec, registerEntry } from '@core/runtime';`,
      `import type { SyncCursor } from '../types/protocol';`,
      '',
      `export const DISPATCH_TABLE: readonly ThreadSpec[] = [`,
    ],
    rs: [
      `// Module: ${filePath} — generated thread dispatch table`,
      `use std::sync::Arc;`,
      `use crate::runtime::{Context, ThreadEntry};`,
      '',
      `pub fn build_dispatch_table(cap: usize) -> Vec<ThreadEntry> {`,
      `  let mut entries = Vec::with_capacity(${cap});`,
    ],
    py: [
      `# ${filePath} — workspace thread dispatch registry`,
      `from dataclasses import dataclass`,
      `from core.runtime import Context, ThreadEntry, register_frame`,
      '',
      `DISPATCH_REGISTRY: list[ThreadEntry] = [`,
    ],
    go: [
      `// ${filePath} — runtime dispatch table`,
      `package scheduler`,
      `import "context"`,
      '',
      `var dispatchTable = []ThreadEntry{`,
    ],
  };
  return toLines(1, map[lang]);
}

export function getFeedFooterLines(startLine: number, lang: CodeLang): CodeLine[] {
  const map: Record<CodeLang, string[]> = {
    ts: [
      '];',
      '',
      'export function reconcileDispatch(ctx: RuntimeContext): SyncCursor {',
      '  return ctx.commit(DISPATCH_TABLE);',
      '}',
    ],
    rs: ['  entries', '}'],
    py: [']', '', 'def reconcile_queue(ctx: Context) -> int:', '    return ctx.commit(DISPATCH_REGISTRY)'],
    go: ['}', 'func Reconcile(ctx context.Context) error { return commit(ctx, dispatchTable) }'],
  };
  return toLines(startLine, map[lang]);
}

export function getFeedEntryCodeTokens(
  topicId: number,
  author: string,
  turns: number,
  views: number,
  relTime: string,
  lang: CodeLang
): SynToken[] {
  const hex = `0x${topicId.toString(16).padStart(4, '0')}`;
  if (lang === 'rs') {
    return lexLine(`  entries.push(ThreadEntry::new(${topicId}, "${author}").turns(${turns}).reads(${views})); // ${relTime}`);
  }
  if (lang === 'py') {
    return lexLine(`  ThreadEntry(id=${topicId}, owner="${author}", turns=${turns}, reads=${views}), # ${relTime}`);
  }
  if (lang === 'go') {
    return lexLine(`  {ID: ${topicId}, Owner: "${author}", Turns: ${turns}, Reads: ${views}}, // ${relTime}`);
  }
  return lexLine(`  registerEntry(${hex}, '${author}', { turns: ${turns}, reads: ${views}, updated: '${relTime}' }),`);
}

export function getFeedShardDivider(lineNo: number, shardIndex: number, lang: CodeLang): CodeLine[] {
  const mark = lang === 'py' ? '#' : '//';
  return toLines(lineNo, [`  ${mark} ── shard_0${shardIndex}: checkpoint boundary ──`]);
}

export function getTopicHeaderLines(filePath: string, topicId: number, lang: CodeLang): CodeLine[] {
  const map: Record<CodeLang, string[]> = {
    ts: [
      `// File: ${filePath}  (utf-8, LF, readonly)`,
      `import { RuntimeContext, PatchResult, createPipeline } from '@core/runtime';`,
      `import type { ReviewNote, FrameMetrics } from '../schema/t_${topicId}';`,
      '',
    ],
    rs: [
      `// File: ${filePath}  (utf-8, LF, readonly)`,
      `use crate::runtime::{Context, FrameResult, ReviewPatch};`,
      `use crate::telemetry::record_span;`,
      '',
    ],
    py: [
      `# File: ${filePath}  (utf-8, LF, readonly)`,
      `from typing import AsyncIterator, Optional`,
      `from core.runtime import Context, FrameResult, emit_metric`,
      '',
    ],
    go: [
      `// File: ${filePath}  (utf-8, LF, readonly)`,
      `package handlers`,
      `import ("context"; "core/runtime")`,
      '',
    ],
  };
  return toLines(1, map[lang]);
}

export function getTopicOpSignatureLines(
  startLine: number,
  topicId: number,
  owner: string,
  lang: CodeLang
): CodeLine[] {
  const map: Record<CodeLang, string[]> = {
    ts: [
      `export async function handleSession${topicId}(ctx: RuntimeContext): Promise<PatchResult> {`,
      `  const frame = await ctx.hydrate(${topicId}, { owner: '${owner}' });`,
    ],
    rs: [
      `pub async fn handle_session_${topicId}(ctx: &Context) -> FrameResult {`,
      `  let frame = ctx.hydrate(${topicId}, "${owner}").await?;`,
    ],
    py: [
      `async def handle_session_${topicId}(ctx: Context) -> FrameResult:`,
      `    frame = await ctx.hydrate(${topicId}, owner="${owner}")`,
    ],
    go: [
      `func HandleSession${topicId}(ctx context.Context, rt *runtime.Engine) error {`,
      `  frame, err := rt.Hydrate(ctx, ${topicId}, "${owner}")`,
    ],
  };
  return toLines(startLine, map[lang]);
}

export function getInterPostCodeLines(
  startLine: number,
  postNumber: number,
  username: string,
  lang: CodeLang,
  showDiff: boolean
): CodeLine[] {
  const n = postNumber;
  const tag = sanitizeSlug(username, 'peer').slice(0, 12);
  const diffFirst = showDiff && n % 3 === 0 ? ('+' as const) : undefined;

  const bank: Record<CodeLang, string[][]> = {
    ts: [
      [`  const ack_${n} = frame.verifyPeer('${tag}', ${n});`, `  ctx.recordSpan('turn.${n}', ack_${n}.elapsedMs);`],
      [`  if (frame.watermark < ${n}) {`, `    ctx.advanceCursor(${n});`, `  }`],
      [`  const patch_${n} = createPipeline(ctx).stage({ actor: '${tag}', seq: ${n} });`, `  await ctx.applyPatch(patch_${n});`],
      [`  ctx.cache.revalidate('rev:${n}:${tag}', { ttl: 300 });`],
      [`  const ok = frame.checkInvariant(${n});`, `  if (!ok) ctx.warn('drift@${n}', '${tag}');`],
      [`  ctx.ledger.push({ actor: '${tag}', floor: ${n}, verified: true });`],
    ],
    rs: [
      [`  let ack_${n} = frame.verify_peer("${tag}", ${n})?;`, `  record_span("turn.${n}", ack_${n}.elapsed_ms());`],
      [`  if frame.seq < ${n} {`, `    ctx.advance_cursor(${n});`, `  }`],
      [`  let patch = ReviewPatch::from_actor("${tag}");`, `  ctx.apply_patch(&patch).await?;`],
      [`  ctx.cache.touch("rev:${n}:${tag}", 300);`],
      [`  match frame.checkpoint(${n}) { Ok(v) => ctx.emit(v), Err(e) => return Err(e) }`],
      [`  assert_eq!(frame.is_consistent(), true);`],
    ],
    py: [
      [`    ack_${n} = frame.verify_peer("${tag}", seq=${n})`, `    emit_metric("turn.${n}", ack_${n}.latency_ms)`],
      [`    if frame.watermark < ${n}:`, `        ctx.advance_cursor(${n})`],
      [`    patch = ctx.build_patch(actor="${tag}", floor=${n})`, `    await ctx.apply(patch)`],
      [`    ctx.cache.revalidate("node:${n}:${tag}")`],
      [`    assert frame.is_valid(${n}), "drift at #${n}"`],
      [`    ctx.ledger.append({"actor": "${tag}", "seq": ${n}})`],
    ],
    go: [
      [`  if err := frame.VerifyPeer("${tag}", ${n}); err != nil { return err }`],
      [`  rt.AdvanceCursor(ctx, ${n})`, `  rt.RecordMetric("turn.${n}", "${tag}")`],
      [`  patch := runtime.NewPatch("${tag}", ${n})`, `  _ = rt.Apply(ctx, patch)`],
      [`  rt.Cache.Touch("rev:${n}:${tag}", 300)`],
      [`  if frame.Seq < ${n} { frame.Seq = ${n} }`],
      [`  rt.Ledger.Append(frame.ID, ${n})`],
    ],
  };

  return toLines(startLine, bank[lang][n % 6], diffFirst);
}

export function getTopicFooterLines(startLine: number, topicId: number, lang: CodeLang): CodeLine[] {
  const map: Record<CodeLang, string[]> = {
    ts: [`  return ctx.finalize(frame, ${topicId});`, '}'],
    rs: ['  Ok(frame.finalize())', '}'],
    py: [`    return frame.finalize(topic_id=${topicId})`],
    go: ['  return rt.Finalize(ctx, frame)', '}'],
  };
  return toLines(startLine, map[lang]);
}
