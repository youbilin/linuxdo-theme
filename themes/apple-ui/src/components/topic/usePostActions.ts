import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type {
  LdBoostItem,
  LdCurrentUser,
  LdPostItem,
  LdSiteCapabilities,
} from '@ld-shared/types/discourse';
import {
  apiAcceptSolution,
  apiCreateBookmark,
  apiCreateBoost,
  apiDeleteBookmark,
  apiDeleteBoost,
  apiEditPost,
  apiToggleReaction,
  apiUnacceptSolution,
  fetchPostRaw,
} from '@ld-shared/services/discourse-api';
import { escapeHtml } from '@ld-shared/utils/html';

export function applyOptimisticReaction(
  post: LdPostItem,
  reactionId: string,
  mainReactionId: string
): LdPostItem {
  const prevCur = post.current_user_reaction?.id || (post.liked ? mainReactionId : null);
  const removing = prevCur === reactionId;
  const nextReactions = post.reactions.map((r) => ({ ...r }));

  if (prevCur) {
    const idx = nextReactions.findIndex((r) => r.id === prevCur);
    if (idx >= 0) {
      nextReactions[idx].count = Math.max(0, nextReactions[idx].count - 1);
    }
  }
  if (!removing) {
    const idx = nextReactions.findIndex((r) => r.id === reactionId);
    if (idx >= 0) {
      nextReactions[idx].count += 1;
    } else {
      nextReactions.push({ id: reactionId, type: 'emoji', count: 1 });
    }
  }

  const filtered = nextReactions.filter((r) => r.count > 0);
  const nextMain = filtered.find((r) => r.id === mainReactionId);
  const nextLiked = !removing && reactionId === mainReactionId;
  const nextLikeCount =
    nextMain?.count ??
    (reactionId === mainReactionId
      ? Math.max(0, post.like_count + (removing ? -1 : 1))
      : prevCur === mainReactionId
        ? Math.max(0, post.like_count - 1)
        : post.like_count);

  return {
    ...post,
    reactions: filtered,
    current_user_reaction: removing ? null : { id: reactionId, type: 'emoji', can_undo: true },
    current_user_used_main_reaction: nextLiked,
    liked: nextLiked,
    like_count: nextLikeCount,
    can_undo_like: true,
  };
}

export interface UsePostActionsOptions {
  user: LdCurrentUser | null;
  topicArchived: boolean;
  capabilities: LdSiteCapabilities;
  setPosts: (updater: (prev: LdPostItem[]) => LdPostItem[]) => void;
  onSolutionChanged?: (post: LdPostItem, accepted: boolean) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/**
 * Per-post mutations for TopicSheet: reactions, boosts, bookmarks, solutions,
 * and inline post editing. Extracted so TopicSheet stays focused on reader orchestration.
 */
export function usePostActions({
  user,
  topicArchived,
  capabilities,
  setPosts,
  onSolutionChanged,
  onToast,
}: UsePostActionsOptions) {
  const [pickerPostId, setPickerPostId] = useState<number | null>(null);
  const [boostPostId, setBoostPostId] = useState<number | null>(null);
  const [reactingIds, setReactingIds] = useState<Set<number>>(() => new Set());
  const [boostingIds, setBoostingIds] = useState<Set<number>>(() => new Set());
  const reactingRef = useRef<Set<number>>(new Set());
  const boostingRef = useRef<Set<number>>(new Set());

  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [editingRaw, setEditingRaw] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const editingRawRef = useRef('');
  const savingEditRef = useRef(false);

  const closePopovers = useCallback(() => {
    setPickerPostId(null);
    setBoostPostId(null);
  }, []);

  const resetPostActions = useCallback(() => {
    setPickerPostId(null);
    setBoostPostId(null);
    setEditingPostId(null);
    editingRawRef.current = '';
    setEditingRaw('');
  }, []);

  // Close reaction picker & boost popover on outside pointer down (not click,
  // so drag-selecting text inside the Boost input never dismisses the popover).
  useEffect(() => {
    if (pickerPostId === null && boostPostId === null) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '.ld-apple-boost-popover, .ld-apple-react-picker, .ld-apple-boost-trigger, [data-ld-keep-popover]'
        )
      ) {
        return;
      }
      closePopovers();
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [pickerPostId, boostPostId, closePopovers]);

  const handleToggleReaction = useCallback(
    async (post: LdPostItem, reactionId: string) => {
      if (!user) {
        onToast('请先登录后再点赞或回应', 'warning');
        return;
      }
      if (post.yours) {
        onToast('不能给自己的帖子点赞或回应', 'warning');
        return;
      }
      if (topicArchived) {
        onToast('已归档的话题无法互动', 'warning');
        return;
      }
      if (post.current_user_reaction && !post.can_undo_like) {
        onToast('已超过取消/修改回应的时间窗口', 'warning');
        return;
      }

      setPickerPostId(null);

      // Synchronous guard against concurrent double-clicks on the same post
      if (reactingRef.current.has(post.id)) return;
      reactingRef.current.add(post.id);
      setReactingIds(new Set(reactingRef.current));

      const snapshot = post;
      const optimistic = applyOptimisticReaction(post, reactionId, capabilities.mainReactionId);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? optimistic : p)));

      try {
        const patch = await apiToggleReaction(post.id, reactionId, {
          currentlyLiked: snapshot.liked,
          topicId: snapshot.topic_id,
        });
        if (patch) {
          setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...patch } : p)));
        }
      } catch (err) {
        // Roll back only the reaction fields so concurrent edits/bookmarks survive.
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? {
                  ...p,
                  reactions: snapshot.reactions,
                  like_count: snapshot.like_count,
                  liked: snapshot.liked,
                  current_user_reaction: snapshot.current_user_reaction,
                  can_undo_like: snapshot.can_undo_like,
                }
              : p
          )
        );
        onToast(err instanceof Error ? err.message : '回应失败', 'error');
      } finally {
        reactingRef.current.delete(post.id);
        setReactingIds(new Set(reactingRef.current));
      }
    },
    [user, topicArchived, capabilities.mainReactionId, setPosts, onToast]
  );

  const handleTogglePicker = useCallback((postId: number) => {
    setBoostPostId(null);
    setPickerPostId((cur) => (cur === postId ? null : postId));
  }, []);

  const handleToggleBoost = useCallback((postId: number) => {
    setPickerPostId(null);
    setBoostPostId((cur) => (cur === postId ? null : postId));
  }, []);

  const handleCreateBoost = useCallback(
    async (post: LdPostItem, raw: string): Promise<boolean> => {
      if (!user) {
        onToast('请先登录后再发送 Boost', 'warning');
        return false;
      }
      if (!post.can_boost) {
        onToast(post.yours ? '不能给自己的帖子发送 Boost' : '当前帖子暂不可发送 Boost', 'warning');
        return false;
      }

      const trimmed = raw.trim();
      if (!trimmed) return false;

      const prevCanBoost = post.can_boost;
      const tempId = `pending-${Date.now()}`;
      const optimisticBoost: LdBoostItem = {
        id: tempId,
        raw: trimmed,
        cooked: `<p>${escapeHtml(trimmed)}</p>`,
        can_delete: true,
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          avatar_template: user.avatar_template,
        },
      };

      if (boostingRef.current.has(post.id)) return false;
      boostingRef.current.add(post.id);
      setBoostingIds(new Set(boostingRef.current));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, boosts: [...p.boosts, optimisticBoost], can_boost: false }
            : p
        )
      );

      try {
        const created = await apiCreateBoost(post.id, trimmed, post.topic_id);
        const merged: LdBoostItem = {
          ...created,
          can_delete: created.can_delete ?? true,
          user: {
            id: created.user.id || user.id,
            username: created.user.username || user.username,
            name: created.user.name ?? user.name,
            avatar_template: created.user.avatar_template || user.avatar_template,
          },
        };
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, boosts: p.boosts.map((b) => (b.id === tempId ? merged : b)), can_boost: false }
              : p
          )
        );
        setBoostPostId((cur) => (cur === post.id ? null : cur));
        onToast('已发送 Boost 快捷回复', 'success');
        return true;
      } catch (err) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, boosts: p.boosts.filter((b) => b.id !== tempId), can_boost: prevCanBoost }
              : p
          )
        );
        onToast(err instanceof Error ? err.message : 'Boost 发送失败', 'error');
        return false;
      } finally {
        boostingRef.current.delete(post.id);
        setBoostingIds(new Set(boostingRef.current));
      }
    },
    [user, setPosts, onToast]
  );

  const handleDeleteBoost = useCallback(
    async (post: LdPostItem, boost: LdBoostItem) => {
      if (String(boost.id).startsWith('pending-')) return;
      const removedIndexRef = { current: -1 };
      const isMine = Boolean(
        user &&
          (boost.user.id === user.id ||
            (boost.user.username && boost.user.username === user.username))
      );

      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== post.id) return p;
          removedIndexRef.current = p.boosts.findIndex((b) => b.id === boost.id);
          return {
            ...p,
            boosts: p.boosts.filter((b) => b.id !== boost.id),
            can_boost: isMine ? true : p.can_boost,
          };
        })
      );

      try {
        await apiDeleteBoost(boost.id, post.topic_id);
        onToast('已撤回 Boost', 'default');
      } catch (err) {
        const removedIndex = removedIndexRef.current;
        setPosts((prev) =>
          prev.map((p) => {
            if (p.id !== post.id || p.boosts.some((b) => b.id === boost.id)) return p;
            const boosts = [...p.boosts];
            boosts.splice(Math.max(0, removedIndex), 0, boost);
            return { ...p, boosts, can_boost: post.can_boost };
          })
        );
        onToast(err instanceof Error ? err.message : '删除 Boost 失败', 'error');
      }
    },
    [user, setPosts, onToast]
  );

  const handleToggleBookmark = useCallback(
    async (post: LdPostItem) => {
      if (!user) {
        onToast('请先登录后再收藏书签', 'warning');
        return;
      }
      try {
        if (post.bookmarked && post.bookmark_id) {
          await apiDeleteBookmark(post.bookmark_id);
          setPosts((prev) =>
            prev.map((p) => (p.id === post.id ? { ...p, bookmarked: false, bookmark_id: null } : p))
          );
          onToast('已取消书签', 'default');
        } else {
          const res = await apiCreateBookmark(post.id);
          setPosts((prev) =>
            prev.map((p) =>
              p.id === post.id ? { ...p, bookmarked: true, bookmark_id: res.id || null } : p
            )
          );
          onToast('已添加到我的书签', 'success');
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : '书签操作失败', 'error');
      }
    },
    [user, setPosts, onToast]
  );

  const handleStartEdit = useCallback(
    async (post: LdPostItem) => {
      try {
        const raw = post.raw || (await fetchPostRaw(post.id));
        editingRawRef.current = raw;
        setEditingPostId(post.id);
        setEditingRaw(raw);
      } catch (err) {
        onToast(err instanceof Error ? err.message : '获取帖子源码失败', 'error');
      }
    },
    [onToast]
  );

  const handleChangeEditingRaw = useCallback((value: string) => {
    editingRawRef.current = value;
    setEditingRaw(value);
  }, []);

  const handleSaveEdit = useCallback(
    async (post: LdPostItem) => {
      const raw = editingRawRef.current.trim();
      if (!raw || savingEditRef.current) return;
      savingEditRef.current = true;
      setSavingEdit(true);
      try {
        const updated = await apiEditPost(post.id, raw, post.topic_id);
        setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...updated } : p)));
        setEditingPostId(null);
        editingRawRef.current = '';
        onToast('帖子已更新', 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : '更新失败', 'error');
      } finally {
        savingEditRef.current = false;
        setSavingEdit(false);
      }
    },
    [setPosts, onToast]
  );

  const handleCancelEdit = useCallback(() => {
    editingRawRef.current = '';
    setEditingPostId(null);
  }, []);

  const handleToggleSolution = useCallback(
    async (post: LdPostItem) => {
      if (!user || topicArchived) return;
      const unaccepting = Boolean(post.accepted_answer);
      try {
        if (unaccepting) {
          await apiUnacceptSolution(post.id, post.topic_id);
          setPosts((prev) =>
            prev.map((p) =>
              p.id === post.id
                ? { ...p, accepted_answer: false, can_accept_answer: true, can_unaccept_answer: false }
                : p
            )
          );
          onSolutionChanged?.(post, false);
          onToast(`已取消 #${post.post_number} 的解决方案标记`, 'default');
        } else {
          await apiAcceptSolution(post.id, post.topic_id);
          setPosts((prev) =>
            prev.map((p) =>
              p.id === post.id
                ? { ...p, accepted_answer: true, can_accept_answer: false, can_unaccept_answer: true }
                : p.accepted_answer
                  ? { ...p, accepted_answer: false, can_accept_answer: true, can_unaccept_answer: false }
                  : p
            )
          );
          onSolutionChanged?.(post, true);
          onToast(`已将 #${post.post_number} 采纳为解决方案`, 'success');
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : '更新解决方案状态失败', 'error');
      }
    },
    [user, topicArchived, setPosts, onSolutionChanged, onToast]
  );

  return {
    pickerPostId,
    boostPostId,
    reactingIds,
    boostingIds,
    editingPostId,
    editingRaw,
    savingEdit,
    hasOpenPopover: pickerPostId !== null || boostPostId !== null,
    closePopovers,
    resetPostActions,
    handleToggleReaction,
    handleTogglePicker,
    handleToggleBoost,
    handleCreateBoost,
    handleDeleteBoost,
    handleToggleBookmark,
    handleToggleSolution,
    handleStartEdit,
    handleChangeEditingRaw,
    handleSaveEdit,
    handleCancelEdit,
  };
}
