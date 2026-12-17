/* ==========================================================================
   Native Discourse Unread Blue-Dot Indicators
   - PostReadDot: renders Discourse's signature blue dot (`.read-state`) on
     individual posts whose server state is `post.read === false`. Smoothly
     fades out ONLY when `POST /topics/timings` returns HTTP 2xx OK.
   - TopicUnreadDot: renders Discourse's blue dot for unseen topics (`unseen`)
     and blue unread-count pill for tracked topics with unread replies.
   ========================================================================== */

import type { LdTopicListItem } from '../types/discourse';
import { isTopicUnread } from '../features/read-track';

export { isTopicUnread };

export interface PostReadDotProps {
  /** Server-reported `post.read` boolean (`false` = unread, `true` = read). */
  read?: boolean;
  /** Guests don't have per-post server read state on Discourse. */
  loggedIn?: boolean;
}

export function PostReadDot({ read, loggedIn = true }: PostReadDotProps) {
  if (!loggedIn || read === undefined) return null;
  const unread = read === false;
  return (
    <span
      data-ld-read-state={unread ? 'unread' : 'read'}
      title={unread ? '未读帖子（过盾并同步阅读后蓝点消失）' : '已读'}
      aria-label={unread ? '未读帖子' : undefined}
      aria-hidden={unread ? undefined : 'true'}
    />
  );
}

export interface TopicUnreadDotProps {
  topic: Pick<LdTopicListItem, 'unseen' | 'unread_posts' | 'last_read_post_number' | 'highest_post_number'>;
  /** Compact mode renders only a blue dot (even for unread replies count). */
  compact?: boolean;
}

export function TopicUnreadDot({ topic, compact = false }: TopicUnreadDotProps) {
  const unreadPosts =
    typeof topic.unread_posts === 'number' && topic.unread_posts > 0
      ? topic.unread_posts
      : typeof topic.last_read_post_number === 'number' &&
          topic.last_read_post_number > 0 &&
          topic.highest_post_number > topic.last_read_post_number
        ? topic.highest_post_number - topic.last_read_post_number
        : 0;

  if (unreadPosts > 0) {
    if (compact) {
      return (
        <span
          data-ld-unread-dot="new"
          title={`${unreadPosts} 条未读帖子`}
          aria-label={`${unreadPosts} 条未读帖子`}
        />
      );
    }
    return (
      <span
        data-ld-unread-dot="unread"
        title={`${unreadPosts} 条未读帖子`}
        aria-label={`${unreadPosts} 条未读帖子`}
      >
        <i data-ld-unread-dot-pip="1" aria-hidden="true" />
        {unreadPosts > 99 ? '99+' : unreadPosts}
      </span>
    );
  }

  if (topic.unseen === true) {
    return (
      <span
        data-ld-unread-dot="new"
        title="未读新话题"
        aria-label="未读新话题"
      />
    );
  }

  return null;
}
