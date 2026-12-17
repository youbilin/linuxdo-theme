/* ==========================================================================
   Auto-Reader Pure Helpers & Robust Post-Level DOM Scroll Tracker
   ========================================================================== */

import type { LdPostItem, LdTopicDetail, LdTopicListItem } from '../types/discourse';
import type { PostStreamGap } from '../utils/post-stream';
import { isTopicUnread } from '../features/read-track';

export interface AutoReadCompletionSnapshot {
  detail: LdTopicDetail | null;
  posts: LdPostItem[];
  leadingGap: PostStreamGap | null;
  gapsBeforePostId: Map<number, PostStreamGap>;
  trailingCount: number;
  atEnd: boolean;
  exhausted: boolean;
}

/** Picks a random unvisited topic, prioritizing unread topics first. */
export function pickNextRandomTopic(
  topics: readonly LdTopicListItem[],
  visitedIds: ReadonlySet<number>,
  currentTopicId?: number | null,
  rng: () => number = Math.random
): LdTopicListItem | null {
  const candidates = topics.filter(
    (t) => t.id > 0 && !visitedIds.has(t.id) && t.id !== currentTopicId
  );
  if (candidates.length === 0) return null;
  const unreadPool = candidates.filter((t) => isTopicUnread(t));
  const pool = unreadPool.length > 0 ? unreadPool : candidates;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[idx] || null;
}

/** Returns sorted post numbers in `posts` not yet confirmed `read === true`. */
export function collectUnreadPostNumbers(
  posts: readonly LdPostItem[],
  confirmedSet?: ReadonlySet<number>
): number[] {
  const nums: number[] = [];
  for (const p of posts) {
    if (p.read !== true && !confirmedSet?.has(p.post_number)) {
      nums.push(p.post_number);
    }
  }
  return nums.sort((a, b) => a - b);
}

/** Selects posts still needing reading/syncing, skipping confirmed & earlier resume floors. */
export function collectPendingAutoReadPosts(
  posts: readonly LdPostItem[],
  scrolledFloors: ReadonlySet<number>,
  confirmedFloors: ReadonlySet<number>,
  resumeFloor = 1
): LdPostItem[] {
  return posts.filter((p) => {
    if (p.read === true || confirmedFloors.has(p.post_number)) return false;
    if (resumeFloor > 1 && p.post_number < resumeFloor) return false;
    return !scrolledFloors.has(p.post_number) || !confirmedFloors.has(p.post_number);
  });
}

/** True ONLY when every reachable post (>= resumeFloor) is loaded AND confirmed read. */
export function isTopicFullyRead(
  reader: AutoReadCompletionSnapshot,
  confirmedSet?: ReadonlySet<number>,
  resumeFloor = 1
): boolean {
  if (!reader.detail || reader.posts.length === 0) return false;
  if (resumeFloor <= 1 && reader.leadingGap !== null) return false;
  if (reader.gapsBeforePostId.size > 0) return false;
  if (reader.trailingCount > 0 && !reader.atEnd && !reader.exhausted) return false;
  return reader.posts.every(
    (p) =>
      (resumeFloor > 1 && p.post_number < resumeFloor) ||
      p.read === true ||
      Boolean(confirmedSet?.has(p.post_number))
  );
}

function findPostElement(postRoot: HTMLElement, postNumber: number): HTMLElement | null {
  const exact = postRoot.querySelector<HTMLElement>(
    `[data-post-number="${postNumber}"], [data-ld-post-number="${postNumber}"]`
  );
  if (exact) return exact;
  // Fallback when exact floor is filtered/hidden (onlyOP / banMode=remove):
  // track nearest rendered floor <= postNumber so the UI still follows along.
  const all = postRoot.querySelectorAll<HTMLElement>('[data-post-number], [data-ld-post-number]');
  let best: HTMLElement | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  all.forEach((node) => {
    const n = Number(
      node.getAttribute('data-post-number') || node.getAttribute('data-ld-post-number')
    );
    if (!Number.isFinite(n) || n <= 0) return;
    const dist = n <= postNumber ? postNumber - n : n - postNumber + 1000;
    if (dist < bestDist) {
      bestDist = dist;
      best = node;
    }
  });
  return best;
}

function applyScrollToPost(
  postRoot: HTMLElement,
  scrollContainer: HTMLElement | null,
  el: HTMLElement
): void {
  const prev = postRoot.querySelector<HTMLElement>('[data-ld-autoread-active="1"]');
  if (prev && prev !== el) prev.removeAttribute('data-ld-autoread-active');
  el.setAttribute('data-ld-autoread-active', '1');

  try {
    const canUseContainer =
      Boolean(scrollContainer) &&
      scrollContainer !== document.documentElement &&
      scrollContainer !== document.body &&
      scrollContainer!.scrollHeight > scrollContainer!.clientHeight + 2 &&
      scrollContainer!.contains(el);
    if (canUseContainer && scrollContainer) {
      const cRect = scrollContainer.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const targetTop = scrollContainer.scrollTop + (eRect.top - cRect.top) - 72;
      scrollContainer.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  } catch {
    try {
      el.scrollIntoView();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Scrolls the active post into view with up to 4 animation-frame retries so newly
 * appended posts (after `openTopic` / `loadMore` / `loadGap`) never miss their scroll.
 */
export function scrollPostIntoView(
  getPostRoot: () => HTMLElement | null,
  getScrollContainer: () => HTMLElement | null,
  postNumber: number,
  retriesLeft = 4
): void {
  if (typeof document !== 'undefined' && document.hidden) return;
  const postRoot = getPostRoot();
  if (!postRoot) {
    if (retriesLeft > 0 && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() =>
        scrollPostIntoView(getPostRoot, getScrollContainer, postNumber, retriesLeft - 1)
      );
    }
    return;
  }
  const exact = postRoot.querySelector<HTMLElement>(
    `[data-post-number="${postNumber}"], [data-ld-post-number="${postNumber}"]`
  );
  if (exact) {
    applyScrollToPost(postRoot, getScrollContainer(), exact);
    return;
  }
  if (retriesLeft > 0 && typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() =>
      scrollPostIntoView(getPostRoot, getScrollContainer, postNumber, retriesLeft - 1)
    );
    return;
  }
  const fallback = findPostElement(postRoot, postNumber);
  if (fallback) {
    applyScrollToPost(postRoot, getScrollContainer(), fallback);
  }
}
