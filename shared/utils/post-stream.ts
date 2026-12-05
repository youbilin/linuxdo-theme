import type { LdPostItem } from '../types/discourse';

export interface PostStreamGap {
  /** Stable key for rendering (`leading` or `before:<postId>`). */
  key: string;
  /** Ordered unloaded, reachable post IDs inside this gap. */
  ids: number[];
  /** True when this gap sits before the first loaded post. */
  isLeading: boolean;
  /** Floor number of the loaded post immediately before this gap (null for leading gap). */
  afterPostNumber: number | null;
  /** Floor number of the loaded post immediately after this gap. */
  beforePostNumber: number;
}

export interface PostStreamLayout {
  /** Unloaded posts before the first loaded post (e.g. deep-linked past #1). */
  leadingGap: PostStreamGap | null;
  /** Unloaded middle gaps keyed by the `post.id` immediately FOLLOWING the gap. */
  gapsBeforePostId: Map<number, PostStreamGap>;
  /** Reachable unloaded post IDs strictly AFTER the highest loaded post in stream order. */
  trailingIds: number[];
  /** Reachable unloaded posts inside leading + middle gaps (excluded from tail pagination). */
  skippedCount: number;
  /** Total reachable unloaded posts (`skippedCount + trailingIds.length`). */
  totalUnloadedCount: number;
  /** True when at least one post is loaded and no reachable posts remain after the last loaded post. */
  atBottom: boolean;
  /** Floor number of the highest loaded post, or 0 when empty. */
  lastLoadedFloor: number;
}

export interface AnalyzePostStreamOptions {
  /** Stream IDs already known to be deleted/whisper/unreachable. */
  unreachableIds?: ReadonlySet<number>;
}

/**
 * Partitions a Discourse topic's `stream` (ordered post IDs) around the currently
 * loaded sparse window of `posts`.
 *
 * Why this exists:
 * Jumping to the bottom (or to floor #250) loads a disjoint chunk such as
 * `[#1..#20, #281..#300]`. Treating every unloaded ID in `stream` as "more
 * replies to load at the bottom" caused two severe defects:
 *   1. The footer still claimed "load remaining 260 floors" even while #300 was
 *      visible at the bottom.
 *   2. Scrolling at the bottom triggered endless auto-loads of `#21..#280`,
 *      inserting posts above the viewport and tripping Cloudflare rate limits.
 *
 * By separating `leadingGap`, `gapsBeforePostId`, and `trailingIds`, forward
 * scrolling ONLY loads `trailingIds` (after the tail), while skipped earlier
 * gaps are surfaced on demand via explicit click controls.
 */
export function analyzePostStream(
  stream: readonly number[],
  posts: readonly LdPostItem[],
  opts: AnalyzePostStreamOptions = {}
): PostStreamLayout {
  const unreachable = opts.unreachableIds;
  const gapsBeforePostId = new Map<number, PostStreamGap>();

  if (posts.length === 0) {
    const reachable = unreachable ? stream.filter((id) => !unreachable.has(id)) : [...stream];
    return {
      leadingGap: null,
      gapsBeforePostId,
      trailingIds: [],
      skippedCount: 0,
      totalUnloadedCount: reachable.length,
      atBottom: false,
      lastLoadedFloor: 0,
    };
  }

  const lastLoadedFloor = posts[posts.length - 1].post_number;

  if (stream.length === 0) {
    return {
      leadingGap: null,
      gapsBeforePostId,
      trailingIds: [],
      skippedCount: 0,
      totalUnloadedCount: 0,
      atBottom: true,
      lastLoadedFloor,
    };
  }

  const idToIndex = new Map<number, number>();
  for (let i = 0; i < stream.length; i += 1) {
    idToIndex.set(stream[i], i);
  }

  const loadedSet = new Set<number>();
  const anchors: Array<{ post: LdPostItem; idx: number }> = [];
  for (const post of posts) {
    loadedSet.add(post.id);
    const idx = idToIndex.get(post.id);
    if (idx !== undefined) {
      anchors.push({ post, idx });
    }
  }

  if (anchors.length === 0) {
    const remaining = stream.filter(
      (id) => !loadedSet.has(id) && (!unreachable || !unreachable.has(id))
    );
    return {
      leadingGap: null,
      gapsBeforePostId,
      trailingIds: remaining,
      skippedCount: 0,
      totalUnloadedCount: remaining.length,
      atBottom: remaining.length === 0,
      lastLoadedFloor,
    };
  }

  anchors.sort((a, b) => a.idx - b.idx);

  const collectRange = (startIdx: number, endIdxExclusive: number): number[] => {
    const out: number[] = [];
    for (let i = startIdx; i < endIdxExclusive; i += 1) {
      const id = stream[i];
      if (!loadedSet.has(id) && (!unreachable || !unreachable.has(id))) {
        out.push(id);
      }
    }
    return out;
  };

  let skippedCount = 0;

  // 1. Leading gap before the first loaded post
  let leadingGap: PostStreamGap | null = null;
  const first = anchors[0];
  if (first.idx > 0) {
    const ids = collectRange(0, first.idx);
    if (ids.length > 0) {
      leadingGap = {
        key: 'leading',
        ids,
        isLeading: true,
        afterPostNumber: null,
        beforePostNumber: first.post.post_number,
      };
      skippedCount += ids.length;
    }
  }

  // 2. Internal middle gaps between adjacent loaded posts
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const left = anchors[i];
    const right = anchors[i + 1];
    if (right.idx - left.idx <= 1) continue;
    const ids = collectRange(left.idx + 1, right.idx);
    if (ids.length > 0) {
      gapsBeforePostId.set(right.post.id, {
        key: `before:${right.post.id}`,
        ids,
        isLeading: false,
        afterPostNumber: left.post.post_number,
        beforePostNumber: right.post.post_number,
      });
      skippedCount += ids.length;
    }
  }

  // 3. Trailing unloaded IDs strictly AFTER the last loaded post
  const last = anchors[anchors.length - 1];
  const trailingIds = collectRange(last.idx + 1, stream.length);

  return {
    leadingGap,
    gapsBeforePostId,
    trailingIds,
    skippedCount,
    totalUnloadedCount: skippedCount + trailingIds.length,
    atBottom: trailingIds.length === 0,
    lastLoadedFloor,
  };
}

/**
 * Identifies trailing ghost/whisper/deleted stream IDs left over after a real
 * tail fetch (`/t/:id/:lastFloor.json`).
 *
 * When the caller requested `requestedFloor >= freshHighestFloor`, Discourse
 * already returned the very last visible chunk of the topic. Any IDs remaining
 * in `stream` strictly after the highest returned post are hidden/deleted posts
 * that would otherwise keep `trailingIds` non-empty forever.
 */
export function collectTailGhostIds(
  stream: readonly number[],
  returnedPosts: readonly LdPostItem[],
  requestedFloor: number,
  freshHighestFloor: number
): number[] {
  if (stream.length === 0 || returnedPosts.length === 0) return [];
  if (freshHighestFloor > 0 && requestedFloor < freshHighestFloor) return [];

  const returnedIds = new Set(returnedPosts.map((p) => p.id));
  let maxIdx = -1;
  for (let i = stream.length - 1; i >= 0; i -= 1) {
    if (returnedIds.has(stream[i])) {
      maxIdx = i;
      break;
    }
  }
  if (maxIdx === -1 || maxIdx >= stream.length - 1) return [];
  return stream.slice(maxIdx + 1);
}

/** Picks the next batch of IDs from either edge of a skipped gap. */
export function sliceGapBatch(
  ids: readonly number[],
  batchSize: number,
  edge: 'start' | 'end' = 'end'
): number[] {
  const n = Math.max(1, Math.floor(batchSize));
  if (ids.length <= n) return [...ids];
  return edge === 'start' ? ids.slice(0, n) : ids.slice(-n);
}

/**
 * Scrolls a floor element into view inside `scroller`, preferring `block: 'start'`
 * for tall posts so the author/floor header is never clipped above the viewport.
 */
export function scrollFloorIntoView(
  scroller: HTMLElement | null | undefined,
  el: HTMLElement | null | undefined,
  behavior: ScrollBehavior = 'smooth'
): boolean {
  if (!el) return false;
  const tall = scroller ? el.offsetHeight > scroller.clientHeight * 0.72 : false;
  el.scrollIntoView({ behavior, block: tall ? 'start' : 'center' });
  return true;
}
