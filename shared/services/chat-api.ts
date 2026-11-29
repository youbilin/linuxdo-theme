import type {
  LdChatChannel,
  LdChatMessage,
  LdChatReaction,
  LdChatUpload,
  LdChatUser,
} from '../types/discourse';
import { getCsrfToken, DiscourseApiError } from './discourse-api';

async function chatFetch<T>(
  url: string,
  opts?: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: Record<string, unknown>;
    signal?: AbortSignal;
  },
  retriedCsrf = false
): Promise<T> {
  const method = opts?.method || 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'Discourse-Present': 'true',
  };
  if (method !== 'GET') {
    const csrf = await getCsrfToken(retriedCsrf);
    if (csrf) headers['X-CSRF-Token'] = csrf;
    if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    signal: opts?.signal,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  if (res.status === 204) return {} as T;

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    // non-json
  }

  if (!res.ok) {
    const errs = Array.isArray(parsed.errors) ? parsed.errors.join('；') : '';
    const errText = errs || (typeof parsed.error === 'string' ? parsed.error : '') || text;
    if (
      method !== 'GET' &&
      !retriedCsrf &&
      res.status === 403 &&
      (/csrf|authenticity/i.test(errText) || !errText.trim())
    ) {
      return chatFetch<T>(url, opts, true);
    }
    if (res.status === 429) {
      throw new DiscourseApiError(errs || '发送过于频繁，请稍候片刻', 429);
    }
    throw new DiscourseApiError(
      errs || (typeof parsed.error === 'string' ? parsed.error : `Chat 请求失败 (HTTP ${res.status})`),
      res.status
    );
  }
  return parsed as T;
}

function normalizeChatUser(raw: unknown): LdChatUser {
  const u = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: Number(u.id || 0),
    username: String(u.username || ''),
    name: typeof u.name === 'string' ? u.name : undefined,
    avatar_template: String(u.avatar_template || ''),
  };
}

function normalizeChannel(
  raw: Record<string, unknown>,
  trackingMap?: Record<string, { unread_count?: number; mention_count?: number }>
): LdChatChannel {
  const id = Number(raw.id || 0);
  const chatable = (raw.chatable || {}) as Record<string, unknown>;
  const dmUsersRaw = Array.isArray(chatable.users) ? (chatable.users as unknown[]) : [];
  const tracking = trackingMap?.[String(id)];
  const membership = (raw.current_user_membership || {}) as Record<string, unknown>;
  const lastRaw = raw.last_message as Record<string, unknown> | null | undefined;

  return {
    id,
    title: String(raw.title || raw.unicode_title || ''),
    unicode_title: String(raw.unicode_title || raw.title || ''),
    slug: String(raw.slug || ''),
    description: typeof raw.description === 'string' ? raw.description : undefined,
    status: String(raw.status || 'open'),
    chatable_type: String(raw.chatable_type || 'Category'),
    category_color: typeof chatable.color === 'string' ? chatable.color : undefined,
    memberships_count: Number(raw.memberships_count || 0),
    unread_count: Number(tracking?.unread_count || 0),
    mention_count: Number(tracking?.mention_count || 0),
    dm_users: dmUsersRaw.map(normalizeChatUser).filter((u) => Boolean(u.username)),
    following: typeof membership.following === 'boolean' ? membership.following : undefined,
    last_message:
      lastRaw && lastRaw.id
        ? {
            id: Number(lastRaw.id),
            message: String(lastRaw.message || ''),
            cooked: String(lastRaw.cooked || ''),
            created_at: String(lastRaw.created_at || ''),
            user: lastRaw.user ? normalizeChatUser(lastRaw.user) : undefined,
          }
        : null,
  };
}

function normalizeMessage(raw: Record<string, unknown>): LdChatMessage {
  const inReply = raw.in_reply_to as Record<string, unknown> | null | undefined;
  const rawReactions = Array.isArray(raw.reactions) ? (raw.reactions as Array<Record<string, unknown>>) : [];
  const reactions: LdChatReaction[] = rawReactions
    .map((r) => ({
      emoji: String(r.emoji || ''),
      count: Number(r.count || 0),
      reacted: Boolean(r.reacted),
    }))
    .filter((r) => r.emoji && r.count > 0);

  const rawUploads = Array.isArray(raw.uploads) ? (raw.uploads as Array<Record<string, unknown>>) : [];
  const uploads: LdChatUpload[] = rawUploads
    .map((u) => ({
      id: Number(u.id || 0),
      url: String(u.url || ''),
      short_url: typeof u.short_url === 'string' ? u.short_url : undefined,
      original_filename: typeof u.original_filename === 'string' ? u.original_filename : undefined,
      width: typeof u.width === 'number' ? u.width : undefined,
      height: typeof u.height === 'number' ? u.height : undefined,
    }))
    .filter((u) => Boolean(u.url));

  return {
    id: Number(raw.id || 0),
    chat_channel_id: Number(raw.chat_channel_id || 0),
    message: String(raw.message || ''),
    cooked: String(raw.cooked || ''),
    created_at: String(raw.created_at || ''),
    deleted_at: typeof raw.deleted_at === 'string' ? raw.deleted_at : null,
    edited: Boolean(raw.edited),
    user: normalizeChatUser(raw.user),
    in_reply_to:
      inReply && inReply.id
        ? {
            id: Number(inReply.id),
            excerpt: String(inReply.excerpt || inReply.message || ''),
            user: normalizeChatUser(inReply.user),
          }
        : null,
    reactions,
    uploads,
  };
}

export interface MyChatChannelsResult {
  publicChannels: LdChatChannel[];
  dmChannels: LdChatChannel[];
  totalUnread: number;
}

export async function fetchMyChatChannels(signal?: AbortSignal): Promise<MyChatChannelsResult> {
  const raw = await chatFetch<Record<string, unknown>>('/chat/api/me/channels.json', { signal });
  const trackingRoot = (raw.tracking || {}) as Record<string, unknown>;
  const channelTracking = (trackingRoot.channel_tracking || {}) as Record<
    string,
    { unread_count?: number; mention_count?: number }
  >;

  const pubRaw = Array.isArray(raw.public_channels)
    ? (raw.public_channels as Array<Record<string, unknown>>)
    : [];
  const dmRaw = Array.isArray(raw.direct_message_channels)
    ? (raw.direct_message_channels as Array<Record<string, unknown>>)
    : [];

  const publicChannels = pubRaw.map((c) => normalizeChannel(c, channelTracking));
  const dmChannels = dmRaw
    .map((c) => normalizeChannel(c, channelTracking))
    .sort((a, b) => {
      const ta = a.last_message?.created_at ? Date.parse(a.last_message.created_at) : 0;
      const tb = b.last_message?.created_at ? Date.parse(b.last_message.created_at) : 0;
      return tb - ta;
    });

  let totalUnread = 0;
  for (const ch of [...publicChannels, ...dmChannels]) {
    totalUnread += ch.unread_count;
  }

  return { publicChannels, dmChannels, totalUnread };
}

export async function fetchPublicChatChannels(signal?: AbortSignal): Promise<LdChatChannel[]> {
  const raw = await chatFetch<{ channels?: Array<Record<string, unknown>> }>(
    '/chat/api/channels.json?status=open&limit=25',
    { signal }
  );
  return (raw.channels || []).map((c) => normalizeChannel(c));
}

export async function apiJoinChatChannel(channelId: number): Promise<void> {
  await chatFetch(`/chat/api/channels/${channelId}/memberships/me.json`, { method: 'POST' });
}

export async function apiCreateOrOpenDmChannel(targetUsername: string): Promise<LdChatChannel> {
  const clean = targetUsername.replace(/^@/, '').trim();
  if (!clean) throw new DiscourseApiError('请输入对方的用户名', 400);
  const raw = await chatFetch<{ channel?: Record<string, unknown> }>(
    '/chat/api/direct-message-channels.json',
    {
      method: 'POST',
      body: {
        target_usernames: [clean],
        upsert: true,
      },
    }
  );
  if (!raw.channel) {
    throw new DiscourseApiError('无法打开聊天会话（对方可能已关闭私聊）', 400);
  }
  return normalizeChannel(raw.channel);
}

export interface ChatMessagesPage {
  messages: LdChatMessage[];
  canLoadMorePast: boolean;
  canLoadMoreFuture: boolean;
}

export async function fetchChatMessages(
  channelId: number,
  opts?: {
    pageSize?: number;
    targetMessageId?: number;
    direction?: 'past' | 'future';
    signal?: AbortSignal;
  }
): Promise<ChatMessagesPage> {
  const params = new URLSearchParams();
  params.set('page_size', String(opts?.pageSize ?? 40));
  if (opts?.targetMessageId) params.set('target_message_id', String(opts.targetMessageId));
  if (opts?.direction) params.set('direction', opts.direction);

  const raw = await chatFetch<{
    messages?: Array<Record<string, unknown>>;
    meta?: { can_load_more_past?: boolean; can_load_more_future?: boolean };
  }>(`/chat/api/channels/${channelId}/messages.json?${params.toString()}`, {
    signal: opts?.signal,
  });

  const messages = (raw.messages || [])
    .map(normalizeMessage)
    .filter((m) => m.id > 0 && !m.deleted_at)
    .sort((a, b) => a.id - b.id);

  return {
    messages,
    canLoadMorePast: Boolean(raw.meta?.can_load_more_past),
    canLoadMoreFuture: Boolean(raw.meta?.can_load_more_future),
  };
}

export async function apiSendChatMessage(opts: {
  channelId: number;
  message: string;
  inReplyToId?: number | null;
  uploadIds?: number[];
}): Promise<{ messageId: number }> {
  const body: Record<string, unknown> = {
    message: opts.message,
  };
  if (opts.inReplyToId) body.in_reply_to_id = opts.inReplyToId;
  if (opts.uploadIds && opts.uploadIds.length > 0) body.upload_ids = opts.uploadIds;

  const raw = await chatFetch<{ message_id?: number }>(`/chat/${opts.channelId}.json`, {
    method: 'POST',
    body,
  });
  return { messageId: Number(raw.message_id || 0) };
}

export async function apiReactChatMessage(
  channelId: number,
  messageId: number,
  emoji: string,
  action: 'add' | 'remove'
): Promise<void> {
  await chatFetch(`/chat/${channelId}/react/${messageId}.json`, {
    method: 'PUT',
    body: { emoji, react_action: action },
  });
}

export async function apiDeleteChatMessage(channelId: number, messageId: number): Promise<void> {
  await chatFetch(`/chat/api/channels/${channelId}/messages/${messageId}.json`, {
    method: 'DELETE',
  });
}

export async function apiMarkChatChannelRead(channelId: number, messageId: number): Promise<void> {
  if (!messageId) return;
  try {
    await chatFetch(`/chat/api/channels/${channelId}/read.json`, {
      method: 'PUT',
      body: { message_id: messageId },
    });
  } catch {
    // non-critical read cursor update
  }
}
