import type {
  LdAcceptedAnswer,
  LdBoostItem,
  LdPoll,
  LdPostItem,
  LdSiteCapabilities,
  LdTopicListItem,
  LdUserBrief,
} from '../types/discourse';
import { formatSmallActionText, normalizeTags } from '../utils/format';
import { escapeHtml } from '../utils/html';

export function normalizeTopicList(raw: Record<string, unknown>): {
  topics: LdTopicListItem[];
  moreUrl: string | null;
} {
  const usersArr = Array.isArray(raw.users) ? (raw.users as Array<Record<string, unknown>>) : [];
  const userMap = new Map<number, LdUserBrief>();
  for (const u of usersArr) {
    const id = Number(u.id);
    if (!id) continue;
    userMap.set(id, {
      id,
      username: String(u.username || ''),
      name: typeof u.name === 'string' ? u.name : undefined,
      avatar_template: String(u.avatar_template || ''),
      trust_level: typeof u.trust_level === 'number' ? u.trust_level : undefined,
      admin: Boolean(u.admin),
      moderator: Boolean(u.moderator),
      flair_name: typeof u.flair_name === 'string' ? u.flair_name : null,
    });
  }

  const tl = (raw.topic_list || {}) as Record<string, unknown>;
  const rawTopics = Array.isArray(tl.topics) ? (tl.topics as Array<Record<string, unknown>>) : [];
  const topics: LdTopicListItem[] = [];

  for (const t of rawTopics) {
    const id = Number(t.id);
    if (!id) continue;
    const posters = Array.isArray(t.posters) ? (t.posters as Array<Record<string, unknown>>) : [];
    const firstPosterId = Number(posters[0]?.user_id || 0);
    const lastPosterEntry =
      posters.find((p) => String(p.extras || '').includes('latest')) || posters[posters.length - 1];
    const lastPosterId = Number(lastPosterEntry?.user_id || firstPosterId);

    topics.push({
      id,
      title: String(t.title || ''),
      slug: String(t.slug || 'topic'),
      posts_count: Number(t.posts_count || 1),
      reply_count: Number(t.reply_count || Math.max(0, Number(t.posts_count || 1) - 1)),
      highest_post_number: Number(t.highest_post_number || t.posts_count || 1),
      created_at: String(t.created_at || ''),
      last_posted_at: String(t.last_posted_at || t.bumped_at || t.created_at || ''),
      bumped_at: String(t.bumped_at || t.last_posted_at || t.created_at || ''),
      views: Number(t.views || 0),
      like_count: Number(t.like_count || 0),
      category_id: Number(t.category_id || 0),
      tags: normalizeTags(t.tags),
      pinned: Boolean(t.pinned || t.pinned_globally),
      closed: Boolean(t.closed),
      archived: Boolean(t.archived),
      unseen: typeof t.unseen === 'boolean' ? t.unseen : undefined,
      unread_posts: typeof t.unread_posts === 'number' ? t.unread_posts : undefined,
      last_read_post_number:
        typeof t.last_read_post_number === 'number' ? t.last_read_post_number : undefined,
      excerpt: typeof t.excerpt === 'string' ? t.excerpt : undefined,
      has_accepted_answer: Boolean(t.has_accepted_answer),
      author: userMap.get(firstPosterId) || null,
      lastPoster: userMap.get(lastPosterId) || null,
      archetype: typeof t.archetype === 'string' ? t.archetype : undefined,
    });
  }

  const moreUrl = typeof tl.more_topics_url === 'string' && tl.more_topics_url ? tl.more_topics_url : null;
  return { topics, moreUrl };
}

export function normalizeBoost(b: Record<string, unknown>): LdBoostItem | null {
  const id = b.id;
  if (id === undefined || id === null) return null;
  const u = (b.user || {}) as Record<string, unknown>;
  return {
    id: typeof id === 'number' ? id : String(id),
    cooked: String(b.cooked || ''),
    raw: typeof b.raw === 'string' ? b.raw : undefined,
    can_delete: typeof b.can_delete === 'boolean' ? b.can_delete : undefined,
    can_flag: typeof b.can_flag === 'boolean' ? b.can_flag : undefined,
    user: {
      id: Number(u.id || 0),
      username: String(u.username || ''),
      name: typeof u.name === 'string' ? u.name : undefined,
      avatar_template: String(u.avatar_template || ''),
    },
  };
}

export function normalizePost(p: Record<string, unknown>, caps: LdSiteCapabilities): LdPostItem {
  const mainReactionId = caps.mainReactionId;
  const actions = Array.isArray(p.actions_summary) ? (p.actions_summary as Array<Record<string, unknown>>) : [];
  const likeAction = actions.find((a) => Number(a.id) === 2);
  const rawReactions = Array.isArray(p.reactions) ? (p.reactions as Array<Record<string, unknown>>) : [];
  const reactions = rawReactions
    .map((r) => ({
      id: String(r.id || ''),
      type: String(r.type || 'emoji'),
      count: Number(r.count || 0),
    }))
    .filter((r) => r.id && r.count > 0);

  const curReactRaw = p.current_user_reaction as Record<string, unknown> | null | undefined;
  const current_user_reaction =
    curReactRaw && curReactRaw.id
      ? {
          id: String(curReactRaw.id),
          type: String(curReactRaw.type || 'emoji'),
          can_undo: curReactRaw.can_undo !== false,
        }
      : null;

  const yours = Boolean(p.yours);
  const mainReactionEntry = reactions.find((r) => r.id === mainReactionId);
  const usedMainReaction =
    Boolean(p.current_user_used_main_reaction) ||
    current_user_reaction?.id === mainReactionId ||
    Boolean(likeAction?.acted && !current_user_reaction);

  const like_count = Math.max(
    Number(likeAction?.count || 0),
    Number(mainReactionEntry?.count || 0)
  );
  const can_undo_like = current_user_reaction
    ? current_user_reaction.can_undo !== false
    : likeAction?.acted
      ? likeAction.can_undo !== false
      : true;
  const can_like =
    !yours &&
    (likeAction
      ? Boolean(likeAction.can_act || (likeAction.acted && can_undo_like))
      : !current_user_reaction || can_undo_like);

  const rawBoosts = Array.isArray(p.boosts) ? (p.boosts as Array<Record<string, unknown>>) : [];
  const boosts = rawBoosts
    .map(normalizeBoost)
    .filter((b): b is LdBoostItem => Boolean(b));

  const replyToUserRaw = p.reply_to_user as Record<string, unknown> | null | undefined;

  const postType = Number(p.post_type || 1);
  const actionCode = typeof p.action_code === 'string' && p.action_code ? p.action_code : null;
  const actionCodeWho =
    typeof p.action_code_who === 'string' && p.action_code_who ? p.action_code_who : null;
  const rawCooked = String(p.cooked || '');
  const cooked =
    !rawCooked.trim() && (postType === 3 || actionCode)
      ? `<div data-ld-small-action="1">${escapeHtml(formatSmallActionText(actionCode, actionCodeWho))}</div>`
      : rawCooked;

  return {
    id: Number(p.id),
    topic_id: Number(p.topic_id),
    post_number: Number(p.post_number || 1),
    post_type: postType,
    action_code: actionCode,
    action_code_who: actionCodeWho,
    username: String(p.username || ''),
    name: typeof p.name === 'string' ? p.name : undefined,
    display_username: typeof p.display_username === 'string' ? p.display_username : undefined,
    avatar_template: String(p.avatar_template || ''),
    created_at: String(p.created_at || ''),
    updated_at: typeof p.updated_at === 'string' ? p.updated_at : undefined,
    cooked,
    raw: typeof p.raw === 'string' ? p.raw : undefined,
    reply_count: Number(p.reply_count || 0),
    reply_to_post_number:
      typeof p.reply_to_post_number === 'number' ? p.reply_to_post_number : null,
    reply_to_user: replyToUserRaw?.username
      ? {
          username: String(replyToUserRaw.username),
          name: typeof replyToUserRaw.name === 'string' ? replyToUserRaw.name : undefined,
          avatar_template:
            typeof replyToUserRaw.avatar_template === 'string' ? replyToUserRaw.avatar_template : undefined,
        }
      : null,
    yours,
    can_edit: Boolean(p.can_edit),
    can_delete: Boolean(p.can_delete),
    trust_level: typeof p.trust_level === 'number' ? p.trust_level : undefined,
    admin: Boolean(p.admin),
    moderator: Boolean(p.moderator),
    staff: Boolean(p.staff),
    primary_group_name: typeof p.primary_group_name === 'string' ? p.primary_group_name : null,
    flair_name: typeof p.flair_name === 'string' ? p.flair_name : null,
    reactions,
    current_user_reaction,
    current_user_used_main_reaction: usedMainReaction,
    reaction_users_count:
      typeof p.reaction_users_count === 'number' ? p.reaction_users_count : undefined,
    like_count,
    liked: usedMainReaction,
    can_like,
    can_undo_like,
    boosts,
    can_boost:
      typeof p.can_boost === 'boolean'
        ? p.can_boost
        : caps.boostsEnabled && !yours,
    bookmarked: Boolean(p.bookmarked),
    bookmark_id: typeof p.bookmark_id === 'number' ? p.bookmark_id : null,
    read: typeof p.read === 'boolean' ? p.read : undefined,
    reads: typeof p.reads === 'number' ? p.reads : undefined,
    accepted_answer: Boolean(p.accepted_answer),
    can_accept_answer: Boolean(p.can_accept_answer),
    can_unaccept_answer: Boolean(p.can_unaccept_answer),
    polls: Array.isArray(p.polls) ? (p.polls as LdPoll[]) : undefined,
    polls_votes:
      p.polls_votes && typeof p.polls_votes === 'object'
        ? (p.polls_votes as Record<string, string[]>)
        : undefined,
  };
}

function parseAnswerItem(item: unknown, posts: LdPostItem[]): LdAcceptedAnswer | null {
  if (!item || typeof item !== 'object') return null;
  const o = item as Record<string, unknown>;
  let postNumber = Number(o.post_number || 0);
  if ((!Number.isFinite(postNumber) || postNumber < 1) && (o.post_id || o.id)) {
    const targetId = Number(o.post_id || o.id);
    const matched = posts.find((p) => p.id === targetId);
    if (matched) postNumber = matched.post_number;
  }
  if (!Number.isFinite(postNumber) || postNumber < 1) return null;
  const excerptRaw =
    typeof o.excerpt === 'string' && o.excerpt.trim()
      ? o.excerpt
      : typeof o.cooked === 'string' && o.cooked.trim()
        ? o.cooked
        : undefined;
  return {
    post_number: postNumber,
    username: String(o.username || ''),
    name: typeof o.name === 'string' && o.name.trim() ? o.name : undefined,
    excerpt: excerptRaw,
    accepter_username:
      typeof o.accepter_username === 'string' && o.accepter_username.trim()
        ? o.accepter_username
        : undefined,
    accepter_name:
      typeof o.accepter_name === 'string' && o.accepter_name.trim() ? o.accepter_name : undefined,
  };
}

/**
 * Normalizes `discourse-solved` topic solutions across both Discourse 2026
 * (`accepted_answers: [...]`) and classic (`accepted_answer: {...}`) payloads,
 * with fallback to post-level `accepted_answer: true` flags.
 */
export function normalizeAcceptedAnswers(
  raw: Record<string, unknown>,
  posts: LdPostItem[]
): LdAcceptedAnswer[] {
  const out: LdAcceptedAnswer[] = [];
  const seen = new Set<number>();
  const push = (ans: LdAcceptedAnswer | null) => {
    if (!ans || seen.has(ans.post_number)) return;
    seen.add(ans.post_number);
    out.push(ans);
  };

  if (Array.isArray(raw.accepted_answers)) {
    for (const item of raw.accepted_answers) push(parseAnswerItem(item, posts));
  }
  if (raw.accepted_answer && typeof raw.accepted_answer === 'object') {
    push(parseAnswerItem(raw.accepted_answer, posts));
  }
  if (out.length === 0) {
    for (const p of posts) {
      if (p.accepted_answer) {
        push({
          post_number: p.post_number,
          username: p.username,
          name: p.name,
          excerpt: p.cooked,
        });
      }
    }
  }
  return out;
}
