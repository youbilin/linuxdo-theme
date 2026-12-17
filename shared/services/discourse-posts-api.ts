/* ==========================================================================
   Discourse Post Mutations, Reactions, Boosts, Uploads, Summary & Server Drafts
   ========================================================================== */

import type { LdBoostItem, LdPostItem } from '../types/discourse';
import { escapeHtml } from '../utils/html';
import { getThemeRuntime, siteUrl } from '../theme/runtime';
import { invalidateCache } from './cache';
import { normalizeBoost, normalizePost as normalizePostWithCaps } from './discourse-normalizers';
import { DiscourseApiError, isAbortError, isCfChallengeActive, requestJson, requestMutation } from './http';
import { getSiteCapabilities } from './site-capabilities';

export type LdPostReactionPatch = Pick<
  LdPostItem,
  | 'reactions'
  | 'current_user_reaction'
  | 'current_user_used_main_reaction'
  | 'reaction_users_count'
  | 'like_count'
  | 'liked'
  | 'can_like'
  | 'can_undo_like'
>;

export interface LdCreateReplyResult {
  enqueued: boolean;
  post: LdPostItem | null;
  message?: string;
}

export interface LdTopicSummaryResult {
  mode: 'ai' | 'best-posts';
  text?: string;
  posts?: LdPostItem[];
}

function normalizePost(p: Record<string, unknown>): LdPostItem {
  return normalizePostWithCaps(p, getSiteCapabilities());
}

export async function apiToggleReaction(
  postId: number,
  reactionId: string,
  opts?: { currentlyLiked?: boolean; topicId?: number }
): Promise<LdPostReactionPatch | null> {
  const caps = getSiteCapabilities();
  const safeReaction = encodeURIComponent(reactionId).replace(/%2B/gi, '+');
  try {
    const raw = await requestMutation<Record<string, unknown>>(
      `/discourse-reactions/posts/${postId}/custom-reactions/${safeReaction}/toggle.json`,
      'PUT'
    );
    if (opts?.topicId) invalidateCache(`topic:${opts.topicId}:`);
    if (raw && (Array.isArray(raw.reactions) || Array.isArray(raw.actions_summary) || raw.id)) {
      const norm = normalizePost(raw);
      return {
        reactions: norm.reactions,
        current_user_reaction: norm.current_user_reaction,
        current_user_used_main_reaction: norm.current_user_used_main_reaction,
        reaction_users_count: norm.reaction_users_count,
        like_count: norm.like_count,
        liked: norm.liked,
        can_like: norm.can_like,
        can_undo_like: norm.can_undo_like,
      };
    }
    return null;
  } catch (e) {
    const status = e instanceof DiscourseApiError ? e.status : 0;
    if (status === 404 && reactionId === caps.mainReactionId) {
      if (opts?.currentlyLiked) {
        await requestMutation(`/post_actions/${postId}.json?post_action_type_id=2`, 'DELETE');
      } else {
        await requestMutation('/post_actions.json', 'POST', {
          id: postId,
          post_action_type_id: 2,
          flag_topic: false,
        });
      }
      if (opts?.topicId) invalidateCache(`topic:${opts.topicId}:`);
      return null;
    }
    throw e;
  }
}

export async function apiCreateBoost(
  postId: number,
  raw: string,
  topicId?: number
): Promise<LdBoostItem> {
  const trimmed = raw.trim();
  if (!trimmed) throw new DiscourseApiError('Boost 内容不能为空', 400);
  const res = await requestMutation<Record<string, unknown>>(
    `/discourse-boosts/posts/${postId}/boosts`,
    'POST',
    { raw: trimmed }
  );
  if (topicId) invalidateCache(`topic:${topicId}:`);
  const payload =
    res.boost && typeof res.boost === 'object' ? (res.boost as Record<string, unknown>) : res;
  const parsed = normalizeBoost(payload);
  if (!parsed) throw new DiscourseApiError('Boost 返回数据异常', 500);
  return {
    ...parsed,
    raw: parsed.raw ?? trimmed,
    cooked: parsed.cooked || `<p>${escapeHtml(trimmed)}</p>`,
    can_delete: parsed.can_delete ?? true,
  };
}

export async function apiDeleteBoost(boostId: number | string, topicId?: number): Promise<void> {
  await requestMutation(`/discourse-boosts/boosts/${boostId}`, 'DELETE');
  if (topicId) invalidateCache(`topic:${topicId}:`);
}

export async function apiCreateBookmark(postId: number): Promise<{ id?: number }> {
  return requestMutation('/bookmarks.json', 'POST', {
    bookmarkable_id: postId,
    bookmarkable_type: 'Post',
    auto_delete_preference: 3,
  });
}

export async function apiDeleteBookmark(bookmarkId: number): Promise<void> {
  await requestMutation(`/bookmarks/${bookmarkId}.json`, 'DELETE');
}

export async function apiAcceptSolution(postId: number, topicId?: number): Promise<void> {
  await requestMutation('/solution/accept', 'POST', { id: postId });
  if (topicId) invalidateCache(`topic:${topicId}:`);
  invalidateCache('feed:');
}

export async function apiUnacceptSolution(postId: number, topicId?: number): Promise<void> {
  await requestMutation('/solution/unaccept', 'POST', { id: postId });
  if (topicId) invalidateCache(`topic:${topicId}:`);
  invalidateCache('feed:');
}

export async function apiCreateReply(opts: {
  topicId: number;
  raw: string;
  replyToPostNumber?: number | null;
  archetype?: string;
  typingDurationMs?: number;
  composerOpenMs?: number;
}): Promise<LdCreateReplyResult> {
  const trimmed = opts.raw.trim();
  if (!trimmed) throw new DiscourseApiError('回复内容不能为空', 400);
  const typingMs = Math.max(800, Math.round(opts.typingDurationMs ?? 1500));
  const openMs = Math.max(typingMs + 400, Math.round(opts.composerOpenMs ?? typingMs + 1200));
  const body: Record<string, unknown> = {
    topic_id: opts.topicId,
    raw: trimmed,
    archetype: opts.archetype || 'regular',
    nested_post: true,
    typing_duration_msecs: typingMs,
    composer_open_duration_msecs: openMs,
  };
  if (opts.replyToPostNumber && opts.replyToPostNumber > 0) {
    body.reply_to_post_number = opts.replyToPostNumber;
  }
  const res = await requestMutation<Record<string, unknown>>('/posts.json', 'POST', body);
  invalidateCache(`topic:${opts.topicId}:`);

  if (res.action === 'enqueued') {
    const pending = res.pending_post as Record<string, unknown> | undefined;
    const msg =
      (typeof res.message === 'string' && res.message.trim()) ||
      (pending ? '回复已提交，等待审核通过后显示' : '回复已进入审核队列');
    return { enqueued: true, post: null, message: msg };
  }

  const rawPost =
    res.post && typeof res.post === 'object' ? (res.post as Record<string, unknown>) : res;
  if (!Number(rawPost.id)) {
    throw new DiscourseApiError('服务器未返回有效的回复数据，请刷新确认', 500);
  }
  return { enqueued: false, post: normalizePost(rawPost) };
}

export async function apiCreateTopic(opts: {
  title: string;
  raw: string;
  categoryId: number;
  tags?: string[];
  targetRecipients?: string;
  typingDurationMs?: number;
  composerOpenMs?: number;
}): Promise<{ topicId: number; postId: number; enqueued?: boolean; message?: string }> {
  const typingMs = Math.max(1000, Math.round(opts.typingDurationMs ?? 2000));
  const openMs = Math.max(typingMs + 500, Math.round(opts.composerOpenMs ?? typingMs + 1500));
  const body: Record<string, unknown> = {
    title: opts.title,
    raw: opts.raw,
    archetype: opts.targetRecipients ? 'private_message' : 'regular',
    nested_post: true,
    typing_duration_msecs: typingMs,
    composer_open_duration_msecs: openMs,
  };
  if (opts.targetRecipients) {
    body.target_recipients = opts.targetRecipients;
  } else {
    body.category = opts.categoryId;
    if (opts.tags && opts.tags.length > 0) body.tags = opts.tags;
  }
  const res = await requestMutation<Record<string, unknown>>('/posts.json', 'POST', body);
  invalidateCache('feed:');
  if (res.action === 'enqueued') {
    return {
      topicId: 0,
      postId: 0,
      enqueued: true,
      message:
        (typeof res.message === 'string' && res.message.trim()) ||
        '话题已提交审核，通过后将自动发布',
    };
  }
  const rawPost =
    res.post && typeof res.post === 'object' ? (res.post as Record<string, unknown>) : res;
  return {
    topicId: Number(rawPost.topic_id || res.topic_id || 0),
    postId: Number(rawPost.id || res.id || 0),
  };
}

/** Cooks Markdown with Discourse so the editor preview matches the published post. */
export async function apiPreviewMarkdown(
  raw: string,
  topicId?: number,
  signal?: AbortSignal
): Promise<string> {
  const body: Record<string, unknown> = { raw };
  if (topicId) body.topic_id = topicId;
  const res = await requestJson<Record<string, unknown>>('/posts/preview.json', {
    method: 'POST',
    body,
    csrf: true,
    dedupe: false,
    signal,
    timeoutMs: 12_000,
    // Typing preview must fall back locally instead of covering the composer.
    surfaceChallenge: false,
  });
  const cooked = res.cooked ?? res.html ?? res.preview;
  return typeof cooked === 'string' ? cooked : '';
}

const uploadUrlCache = new Map<string, string>();

function readUploadRows(payload: unknown): Array<{ short_url?: string; url?: string }> {
  let value = payload;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is { short_url?: string; url?: string } => !!row && typeof row === 'object');
}

/**
 * Resolves `upload://` ids the way Discourse's composer does.
 * `POST /uploads/lookup-urls` returns the canonical file URL (often the CDN).
 * Failures stay uncached so the short-url fallback can be upgraded later.
 */
export async function apiLookupUploadUrls(
  shortUrls: string[],
  signal?: AbortSignal
): Promise<Map<string, string>> {
  const unique = [
    ...new Set(shortUrls.map((url) => url.trim()).filter((url) => /^upload:\/\//i.test(url))),
  ].slice(0, 100);
  const pending = unique.filter((url) => !uploadUrlCache.has(url));
  if (pending.length > 0) {
    const form = new FormData();
    for (const url of pending) form.append('short_urls[]', url);
    try {
      const res = await requestJson<unknown>('/uploads/lookup-urls.json', {
        method: 'POST',
        body: form,
        csrf: true,
        dedupe: false,
        signal,
        timeoutMs: 8_000,
        surfaceChallenge: false,
      });
      for (const row of readUploadRows(res)) {
        const key = typeof row.short_url === 'string' ? row.short_url : '';
        const url = typeof row.url === 'string' ? row.url.trim() : '';
        if (!key || !url || url === 'missing' || /\/images\/transparent\./i.test(url)) continue;
        const abs = siteUrl(url);
        if (abs) uploadUrlCache.set(key, abs);
      }
      if (signal?.aborted) return new Map();
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) throw err;
    }
  }
  const resolved = new Map<string, string>();
  for (const key of unique) {
    const hit = uploadUrlCache.get(key);
    if (hit) resolved.set(key, hit);
  }
  return resolved;
}

export async function apiEditPost(
  postId: number,
  raw: string,
  topicId?: number
): Promise<LdPostItem> {
  const res = await requestMutation<{ post?: Record<string, unknown> }>(
    `/posts/${postId}.json`,
    'PUT',
    { post: { raw } }
  );
  if (topicId) invalidateCache(`topic:${topicId}:`);
  return normalizePost((res.post || res) as Record<string, unknown>);
}

export async function apiUploadImage(file: File): Promise<{
  id: number;
  url: string;
  short_url?: string;
  markdown: string;
}> {
  const form = new FormData();
  form.append('upload_type', 'composer');
  form.append('type', 'composer');
  form.append('synchronous', 'true');
  form.append('files[]', file, file.name || `image-${Date.now()}.png`);
  const clientId = encodeURIComponent(getThemeRuntime().uploadClientId);
  const res = await requestMutation<Record<string, unknown>>(
    `/uploads.json?client_id=${clientId}`,
    'POST',
    form
  );
  const id = Number(res.id || 0);
  const url = String(res.url || res.short_url || '');
  const shortUrl = typeof res.short_url === 'string' ? res.short_url : url;
  const w = Number(res.width || 0);
  const h = Number(res.height || 0);
  const alt = (file.name || 'image').replace(/\.[^.]+$/, '');
  const dims = w > 0 && h > 0 ? `|${w}x${h}` : '';
  return { id, url, short_url: shortUrl, markdown: `![${alt}${dims}](${shortUrl})` };
}

export interface TimingsSyncResult {
  ok: boolean;
  status: number;
  cfBlocked: boolean;
  rateLimited: boolean;
  authError: boolean;
  error?: string;
}

export async function apiSendTimingsMapDetailed(
  topicId: number,
  timings: Record<number, number>,
  topicTime?: number
): Promise<TimingsSyncResult> {
  if (!topicId || topicId <= 0) {
    return { ok: false, status: 0, cfBlocked: false, rateLimited: false, authError: false, error: '无效话题 ID' };
  }
  const entries = Object.entries(timings)
    .map(([k, v]) => [Math.floor(Number(k)), Math.max(1000, Math.round(Number(v)))] as const)
    .filter(([pn, ms]) => Number.isFinite(pn) && pn > 0 && Number.isFinite(ms) && ms > 0);
  if (entries.length === 0) {
    return { ok: true, status: 200, cfBlocked: false, rateLimited: false, authError: false };
  }

  try {
    for (let i = 0; i < entries.length; i += 20) {
      const batch = entries.slice(i, i + 20);
      const params = new URLSearchParams();
      let batchSum = 0;
      for (const [pn, ms] of batch) {
        params.append(`timings[${pn}]`, String(ms));
        batchSum += ms;
      }
      const effectiveTopicTime = Math.max(
        1000,
        Math.round(topicTime && topicTime > 0 ? topicTime : Math.max(batchSum, batch.length * 400))
      );
      params.append('topic_time', String(effectiveTopicTime));
      params.append('topic_id', String(topicId));

      await requestMutation('/topics/timings', 'POST', params, {
        headers: {
          Accept: '*/*',
          'X-SILENCE-LOGGER': 'true',
          'Discourse-Background': 'true',
          'Discourse-Logged-In': 'true',
        },
      });
    }
    invalidateCache(`topic:${topicId}:`);
    invalidateCache('feed:');
    return { ok: true, status: 200, cfBlocked: false, rateLimited: false, authError: false };
  } catch (err) {
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn('[ld-timings] /topics/timings failed', err);
    }
    const status = err && typeof err === 'object' && 'status' in err ? Number((err as { status?: number }).status) || 0 : 0;
    const message = err instanceof Error ? err.message : '已读同步失败';
    const cfBlocked = isCfChallengeActive() || /cloudflare|人机验证/i.test(message);
    const rateLimited = !cfBlocked && (status === 429 || /频控|过于频繁|429/i.test(message));
    const authError = !cfBlocked && status === 401;
    return { ok: false, status, cfBlocked, rateLimited, authError, error: message };
  }
}

export async function apiSendTimingsMap(
  topicId: number,
  timings: Record<number, number>,
  topicTime?: number
): Promise<boolean> {
  const res = await apiSendTimingsMapDetailed(topicId, timings, topicTime);
  return res.ok;
}

export async function apiSendTimingsDetailed(
  topicId: number,
  postNumbers: number[],
  ms = 2500
): Promise<TimingsSyncResult> {
  const unique = Array.from(
    new Set(postNumbers.filter((n) => Number.isFinite(n) && n > 0).map((n) => Math.floor(n)))
  );
  if (unique.length === 0) {
    return { ok: true, status: 200, cfBlocked: false, rateLimited: false, authError: false };
  }
  const duration = Math.max(1000, Math.round(ms));
  const timings: Record<number, number> = {};
  for (const pn of unique) timings[pn] = duration;
  return apiSendTimingsMapDetailed(topicId, timings, Math.max(duration, unique.length * 400));
}

export async function apiSendTimings(
  topicId: number,
  postNumbers: number[],
  ms = 2500
): Promise<boolean> {
  const res = await apiSendTimingsDetailed(topicId, postNumbers, ms);
  return res.ok;
}

export async function fetchTopicSummary(
  topicId: number,
  opts?: { tryAi?: boolean; signal?: AbortSignal }
): Promise<LdTopicSummaryResult> {
  if (opts?.tryAi) {
    try {
      const ai = await requestJson<{ summary?: { summarized_text?: string } }>(
        `/discourse-ai/summarization/t/${topicId}.json`,
        { signal: opts.signal }
      );
      if (ai?.summary?.summarized_text) {
        return { mode: 'ai', text: ai.summary.summarized_text };
      }
    } catch {
      /* fall back to native best-posts summary */
    }
  }
  const raw = await requestJson<{ post_stream?: { posts?: Array<Record<string, unknown>> } }>(
    `/t/${topicId}.json?filter=summary`,
    { signal: opts?.signal }
  );
  const posts = (raw.post_stream?.posts || []).map(normalizePost);
  return { mode: 'best-posts', posts };
}

export async function apiFetchServerDraft(
  draftKey: string
): Promise<{ reply: string; title?: string; sequence: number } | null> {
  try {
    const res = await requestJson<{ draft?: string | null; draft_sequence?: number }>(
      `/drafts/${encodeURIComponent(draftKey)}.json`
    );
    if (!res?.draft) return null;
    const parsed = JSON.parse(res.draft) as { reply?: string; title?: string };
    return {
      reply: typeof parsed.reply === 'string' ? parsed.reply : '',
      title: typeof parsed.title === 'string' ? parsed.title : undefined,
      sequence: Number(res.draft_sequence || 0),
    };
  } catch {
    return null;
  }
}

export async function apiSaveServerDraft(opts: {
  draftKey: string;
  reply: string;
  title?: string;
  sequence?: number;
}): Promise<number> {
  try {
    const data = JSON.stringify({
      reply: opts.reply,
      ...(opts.title !== undefined ? { title: opts.title } : {}),
      action: opts.draftKey.startsWith('topic_') ? 'reply' : 'createTopic',
    });
    const res = await requestMutation<{ draft_sequence?: number }>('/drafts.json', 'POST', {
      draft_key: opts.draftKey,
      sequence: opts.sequence ?? 0,
      data,
      force_save: true,
    });
    return Number(res?.draft_sequence ?? opts.sequence ?? 0);
  } catch {
    return opts.sequence ?? 0;
  }
}

export async function apiDeleteServerDraft(draftKey: string, sequence = 0): Promise<void> {
  try {
    await requestMutation(
      `/drafts/${encodeURIComponent(draftKey)}.json?sequence=${sequence}`,
      'DELETE'
    );
  } catch {
    /* best-effort */
  }
}
