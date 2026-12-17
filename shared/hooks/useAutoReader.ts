/* ==========================================================================
   useAutoReader — Cloudflare-Safe, Server-Confirmed Auto-Reading Engine
   - Strictly verifies Cloudflare clearance + logged-in Discourse session
     BEFORE starting and on every topic transition (`verifyCfSession`).
   - Supports two modes:
       1. `current`: reads every post in the currently open topic (closing any
          leading/middle gaps and loading all trailing batches).
       2. `random`: continuously picks random unread topics from the current
          feed (falling back to `/unseen.json` -> `/unread.json` -> `/latest.json`)
          and reads every post of each topic to completion.
   - Guarantees "帖子状态要是已读才算": posts are ONLY marked read and a topic
     ONLY counts as completed after `POST /topics/timings` returns HTTP 2xx OK
     for every reachable post in the topic.
   - Immediately pauses in `waiting-cf` state if Cloudflare triggers mid-run,
     and auto-verifies/resumes once the user completes verification.
   ========================================================================== */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { LdPostItem, LdTopicDetail, LdTopicListItem } from '../types/discourse';
import type { PostStreamGap } from '../utils/post-stream';
import type { TopicReaderController } from './useTopicReader';
import { apiSendTimingsDetailed, fetchTopicFeed } from '../services/discourse-api';
import {
  invalidateCsrfToken,
  isCfChallengeActive,
  openCfVerificationPage,
  subscribeCfChallenge,
  verifyCfSession,
} from '../services/http';
import { CF_VERIFIED_STORAGE_KEY } from '../bootstrap/prepaint';
import { isTopicUnread } from '../features/read-track';
import { bgSleep } from '../utils/bg-timer';
import {
  collectPendingAutoReadPosts,
  collectUnreadPostNumbers,
  isTopicFullyRead,
  pickNextRandomTopic,
  scrollPostIntoView,
} from './auto-read-helpers';

export {
  collectPendingAutoReadPosts,
  collectUnreadPostNumbers,
  isTopicFullyRead,
  pickNextRandomTopic,
  scrollPostIntoView,
};

export type AutoReadMode = 'current' | 'random';
export type AutoReadSpeed = 'gentle' | 'normal' | 'fast';
export type AutoReadStatus = 'idle' | 'checking-cf' | 'running' | 'waiting-cf' | 'done' | 'error';

export interface AutoReadState {
  panelOpen: boolean;
  mode: AutoReadMode;
  speed: AutoReadSpeed;
  status: AutoReadStatus;
  cfVerified: boolean;
  verifiedUser: string | null;
  message: string;
  currentTopicId: number | null;
  currentTopicTitle: string;
  currentFloor: number;
  readPostsInTopic: number;
  totalPostsInTopic: number;
  completedTopics: number;
  totalReadPosts: number;
}

export interface AutoReadReaderSnapshot {
  detail: LdTopicDetail | null;
  posts: LdPostItem[];
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  trailingCount: number;
  leadingGap: PostStreamGap | null;
  gapsBeforePostId: Map<number, PostStreamGap>;
  atEnd: boolean;
  exhausted: boolean;
  autoLoadPaused?: boolean;
  loadMore: TopicReaderController['loadMore'];
  loadGap: TopicReaderController['loadGap'];
}

export interface UseAutoReaderOptions {
  getActiveTopicId: () => number | null;
  getTopics: () => readonly LdTopicListItem[];
  getReader: () => AutoReadReaderSnapshot | null;
  getScrollContainer: () => HTMLElement | null;
  getPostRoot: () => HTMLElement | null;
  openTopic: (topic: { id: number; slug?: string; postNumber?: number }) => void;
  onPostsMarkedRead: (topicId: number, postNumbers: number[]) => void;
  apiOrigin?: string;
  autoOpenCfVerify?: boolean;
  onToggleAutoOpenCfVerify?: (next: boolean) => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

const SPEED_CONFIG: Record<
  AutoReadSpeed,
  { stepDwellMs: number; timingMs: number; topicGapMs: number; batchPosts: number }
> = {
  gentle: { stepDwellMs: 1500, timingMs: 2600, topicGapMs: 2400, batchPosts: 3 },
  normal: { stepDwellMs: 900, timingMs: 2200, topicGapMs: 1600, batchPosts: 4 },
  fast: { stepDwellMs: 520, timingMs: 1800, topicGapMs: 1100, batchPosts: 5 },
};

export function useAutoReader(options: UseAutoReaderOptions) {
  const optsRef = useRef(options);
  optsRef.current = options;

  const [state, setState] = useState<AutoReadState>({
    panelOpen: false,
    mode: 'current',
    speed: 'normal',
    status: 'idle',
    cfVerified: false,
    verifiedUser: null,
    message: '启动前将自动检测 Cloudflare 过盾状态与登录态',
    currentTopicId: null,
    currentTopicTitle: '',
    currentFloor: 0,
    readPostsInTopic: 0,
    totalPostsInTopic: 0,
    completedTopics: 0,
    totalReadPosts: 0,
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  const [localAutoOpenCf, setLocalAutoOpenCf] = useState(Boolean(options.autoOpenCfVerify));
  useEffect(() => {
    if (options.autoOpenCfVerify !== undefined) {
      setLocalAutoOpenCf(Boolean(options.autoOpenCfVerify));
    }
  }, [options.autoOpenCfVerify]);
  const autoOpenCfVerify = options.autoOpenCfVerify ?? localAutoOpenCf;
  const autoOpenCfVerifyRef = useRef(autoOpenCfVerify);
  autoOpenCfVerifyRef.current = autoOpenCfVerify;

  const setAutoOpenCfVerify = useCallback(
    (next: boolean) => {
      setLocalAutoOpenCf(next);
      autoOpenCfVerifyRef.current = next;
      optsRef.current.onToggleAutoOpenCfVerify?.(next);
    },
    []
  );

  const runIdRef = useRef(0);
  const visitedIdsRef = useRef<Set<number>>(new Set());
  const skipSignalRef = useRef(false);
  const resumeAfterCfRef = useRef(false);
  const sleepAbortRef = useRef<AbortController | null>(null);
  const lastAutoVerifyAtRef = useRef(0);
  const consecutiveAutoVerifyRef = useRef(0);
  const interruptedRef = useRef<{ topicId: number; floor: number; title?: string; slug?: string } | null>(null);
  const confirmedByTopicRef = useRef<Map<number, Set<number>>>(new Map());

  const patchState = useCallback((patch: Partial<AutoReadState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const sleep = useCallback(async (ms: number, runId: number): Promise<boolean> => {
    if (runIdRef.current !== runId || skipSignalRef.current) return false;
    sleepAbortRef.current?.abort();
    const ctrl = new AbortController();
    sleepAbortRef.current = ctrl;
    const ok = await bgSleep(ms, ctrl.signal);
    if (sleepAbortRef.current === ctrl) sleepAbortRef.current = null;
    return ok && runIdRef.current === runId && !skipSignalRef.current;
  }, []);

  const stop = useCallback(
    (reason?: string) => {
      runIdRef.current += 1;
      skipSignalRef.current = false;
      resumeAfterCfRef.current = false;
      interruptedRef.current = null;
      confirmedByTopicRef.current.clear();
      sleepAbortRef.current?.abort();
      sleepAbortRef.current = null;
      patchState({
        status: 'idle',
        message: reason || '已停止自动浏览',
      });
    },
    [patchState]
  );

  const setPanelOpen = useCallback((open: boolean | ((prev: boolean) => boolean)) => {
    setState((prev) => ({
      ...prev,
      panelOpen: typeof open === 'function' ? open(prev.panelOpen) : open,
    }));
  }, []);

  const setMode = useCallback((mode: AutoReadMode) => {
    patchState({ mode });
  }, [patchState]);

  const setSpeed = useCallback((speed: AutoReadSpeed) => {
    patchState({ speed });
  }, [patchState]);

  const openVerifyPage = useCallback(() => {
    openCfVerificationPage(optsRef.current.apiOrigin);
    patchState({
      message: '已打开纯净原站验证页，完成 Cloudflare 勾选后将自动恢复…',
    });
  }, [patchState]);

  const pickCandidateWithFallback = useCallback(
    async (runId: number, currentTopicId: number | null): Promise<LdTopicListItem | null> => {
      const localPick = pickNextRandomTopic(
        optsRef.current.getTopics(),
        visitedIdsRef.current,
        currentTopicId
      );
      if (localPick && isTopicUnread(localPick)) return localPick;

      // Try Discourse unseen -> unread -> latest endpoints for fresh unread topics
      const fallbackFeeds: Array<'unseen' | 'unread' | 'latest'> = ['unseen', 'unread', 'latest'];
      for (const kind of fallbackFeeds) {
        if (runIdRef.current !== runId || isCfChallengeActive()) return null;
        try {
          const res = await fetchTopicFeed(kind, { force: false });
          if (runIdRef.current !== runId) return null;
          const picked = pickNextRandomTopic(res.topics, visitedIdsRef.current, currentTopicId);
          if (picked && (isTopicUnread(picked) || kind === 'latest')) {
            return picked;
          }
        } catch {
          if (isCfChallengeActive()) return null;
        }
      }
      return localPick;
    },
    []
  );

  const waitForTopicReady = useCallback(
    async (targetTopicId: number, runId: number): Promise<'ok' | 'cf' | 'cancelled' | 'error'> => {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        if (runIdRef.current !== runId) return 'cancelled';
        if (isCfChallengeActive()) return 'cf';
        const reader = optsRef.current.getReader();
        if (reader && reader.detail?.id === targetTopicId && !reader.loading) {
          if (reader.posts.length > 0) return 'ok';
          if (reader.error) return isCfChallengeActive() ? 'cf' : 'error';
        }
        if (reader && reader.error && !reader.loading && optsRef.current.getActiveTopicId() === targetTopicId) {
          return isCfChallengeActive() ? 'cf' : 'error';
        }
        const ok = await sleep(250, runId);
        if (!ok) return 'cancelled';
      }
      return isCfChallengeActive() ? 'cf' : 'error';
    },
    [sleep]
  );

  const syncTimingsWithRetry = useCallback(
    async (
      targetTopicId: number,
      postNums: number[],
      timingMs: number,
      runId: number
    ): Promise<'ok' | 'cf' | 'auth' | 'skipped' | 'cancelled' | { error: string }> => {
      const delays = [1600, 4200, 9000];
      let lastErr = '已读同步失败';
      for (let attempt = 0; attempt <= delays.length; attempt++) {
        if (runIdRef.current !== runId) return 'cancelled';
        if (skipSignalRef.current) return 'skipped';
        if (isCfChallengeActive()) return 'cf';

        const res = await apiSendTimingsDetailed(targetTopicId, postNums, timingMs);
        if (res.ok) return 'ok';
        if (res.cfBlocked || isCfChallengeActive()) return 'cf';
        if (res.authError) return 'auth';
        lastErr = res.error || lastErr;

        if (attempt >= delays.length) break;

        if (res.status === 403 || res.status === 422) {
          invalidateCsrfToken();
          patchState({ message: `CSRF 令牌过期，正在刷新并重试同步…` });
        } else if (res.rateLimited) {
          const waitSec = Math.ceil((delays[attempt] * 1.5) / 1000);
          patchState({ message: `触发频控 (429)，${waitSec}s 后自动继续同步…` });
        } else {
          patchState({ message: `网络波动，正在重试同步 (${attempt + 1}/${delays.length})…` });
        }

        const waitMs = res.rateLimited ? Math.round(delays[attempt] * 1.5) : delays[attempt];
        const ok = await sleep(waitMs, runId);
        if (!ok) return skipSignalRef.current ? 'skipped' : 'cancelled';
      }
      return { error: lastErr };
    },
    [patchState, sleep]
  );

  const readTopicToCompletion = useCallback(
    async (
      targetTopicId: number,
      runId: number,
      resumeFloor = 1
    ): Promise<'completed' | 'skipped' | 'cf' | 'auth' | 'cancelled' | 'error'> => {
      const scrolledFloors = new Set<number>();
      let confirmedFloors = confirmedByTopicRef.current.get(targetTopicId);
      if (!confirmedFloors) {
        confirmedFloors = new Set<number>();
        confirmedByTopicRef.current.set(targetTopicId, confirmedFloors);
      }
      let gapLoads = 0;
      let moreLoads = 0;
      let resumeAnchorApplied = resumeFloor <= 1;

      while (runIdRef.current === runId) {
        if (skipSignalRef.current) return 'skipped';
        if (isCfChallengeActive()) return 'cf';

        const reader = optsRef.current.getReader();
        if (!reader || !reader.detail || reader.detail.id !== targetTopicId) {
          const waited = await waitForTopicReady(targetTopicId, runId);
          if (waited !== 'ok') return waited;
          continue;
        }

        // Seed confirmedFloors from server's `post.read === true` & pre-mark prior scrolled floors
        for (const p of reader.posts) {
          if (p.read === true || confirmedFloors.has(p.post_number)) {
            confirmedFloors.add(p.post_number);
            scrolledFloors.add(p.post_number);
          } else if (resumeFloor > 1 && p.post_number < resumeFloor) {
            scrolledFloors.add(p.post_number);
          }
        }
        if (!resumeAnchorApplied && resumeFloor > 1) {
          resumeAnchorApplied = true;
          scrollPostIntoView(
            () => optsRef.current.getPostRoot(),
            () => optsRef.current.getScrollContainer(),
            resumeFloor
          );
        }

        const totalEst = Math.max(
          reader.detail.posts_count || 0,
          reader.detail.stream?.length || 0,
          reader.posts.length
        );
        patchState({
          currentTopicId: targetTopicId,
          currentTopicTitle: reader.detail.title,
          totalPostsInTopic: totalEst,
          readPostsInTopic: confirmedFloors.size,
        });

        // 1. Close leading gap ONLY when reading from #1 (when resumeFloor > 1, earlier floors
        //    are already read and prepending them would shift the viewport away from active posts).
        if (resumeFloor <= 1 && reader.leadingGap && gapLoads < 40) {
          gapLoads += 1;
          patchState({ message: `正在补齐前序楼层（剩余 ${reader.leadingGap.ids.length} 条）…` });
          await reader.loadGap(reader.leadingGap.ids, 'start');
          if (isCfChallengeActive()) return 'cf';
          await sleep(320, runId);
          continue;
        }
        if (reader.gapsBeforePostId.size > 0 && gapLoads < 40) {
          const firstGap = reader.gapsBeforePostId.values().next().value as PostStreamGap | undefined;
          if (firstGap) {
            gapLoads += 1;
            patchState({ message: `正在补齐跳过楼层（${firstGap.ids.length} 条）…` });
            await reader.loadGap(firstGap.ids, 'start');
            if (isCfChallengeActive()) return 'cf';
            await sleep(320, runId);
            continue;
          }
        }

        // 2. Scroll through loaded posts that haven't been viewed yet or remain unread
        const speedCfg = SPEED_CONFIG[stateRef.current.speed];
        const pendingPosts = collectPendingAutoReadPosts(
          reader.posts,
          scrolledFloors,
          confirmedFloors,
          resumeFloor
        );

        if (pendingPosts.length > 0) {
          const batch = pendingPosts.slice(0, speedCfg.batchPosts);
          for (const post of batch) {
            if (runIdRef.current !== runId) return 'cancelled';
            if (skipSignalRef.current) return 'skipped';
            if (isCfChallengeActive()) return 'cf';

            scrollPostIntoView(
              () => optsRef.current.getPostRoot(),
              () => optsRef.current.getScrollContainer(),
              post.post_number
            );
            scrolledFloors.add(post.post_number);
            patchState({
              currentFloor: post.post_number,
              message: `正在阅读 #${post.post_number} / ${totalEst} 楼…`,
            });
            const slept = await sleep(speedCfg.stepDwellMs, runId);
            if (!slept) return skipSignalRef.current ? 'skipped' : 'cancelled';
          }

          // Mark unread posts in this viewed batch via Discourse `/topics/timings`
          const unreadToSync = batch
            .filter((p) => p.read !== true && !confirmedFloors.has(p.post_number))
            .map((p) => p.post_number);

          if (unreadToSync.length > 0) {
            patchState({
              message: `正在向服务器同步已读（#${unreadToSync[0]}–#${unreadToSync[unreadToSync.length - 1]}）…`,
            });
            const syncRes = await syncTimingsWithRetry(
              targetTopicId,
              unreadToSync,
              speedCfg.timingMs,
              runId
            );
            if (syncRes !== 'ok') {
              if (syncRes === 'cf' || syncRes === 'auth' || syncRes === 'skipped' || syncRes === 'cancelled') {
                return syncRes;
              }
              patchState({ message: `同步失败：${syncRes.error}` });
              return 'error';
            }
            for (const pn of unreadToSync) confirmedFloors.add(pn);
            consecutiveAutoVerifyRef.current = 0;
            optsRef.current.onPostsMarkedRead(targetTopicId, unreadToSync);
            setState((prev) => ({
              ...prev,
              readPostsInTopic: confirmedFloors.size,
              totalReadPosts: prev.totalReadPosts + unreadToSync.length,
            }));
          }
          continue;
        }

        // 3. Load next trailing page if any reachable posts remain
        if (reader.trailingCount > 0 && !reader.atEnd && !reader.exhausted && moreLoads < 120) {
          moreLoads += 1;
          patchState({
            message: `正在加载后续回复（剩余 ${reader.trailingCount} 条）…`,
          });
          const beforeCount = reader.posts.length;
          await reader.loadMore({ manual: true });
          if (isCfChallengeActive()) return 'cf';
          const slept = await sleep(380, runId);
          if (!slept) return skipSignalRef.current ? 'skipped' : 'cancelled';
          const afterReader = optsRef.current.getReader();
          if (
            afterReader &&
            afterReader.detail?.id === targetTopicId &&
            afterReader.posts.length === beforeCount &&
            afterReader.autoLoadPaused
          ) {
            // One gentle retry after 4s in case of transient 429 during loadMore
            const retryWait = await sleep(4000, runId);
            if (!retryWait) return skipSignalRef.current ? 'skipped' : 'cancelled';
            await afterReader.loadMore({ manual: true });
            if (isCfChallengeActive()) return 'cf';
            const afterRetry = optsRef.current.getReader();
            if (
              afterRetry &&
              afterRetry.detail?.id === targetTopicId &&
              afterRetry.posts.length === beforeCount &&
              afterRetry.autoLoadPaused
            ) {
              return isCfChallengeActive() ? 'cf' : 'error';
            }
          }
          continue;
        }

        // 4. Final strict read verification across ALL loaded posts in this topic
        const latestReader = optsRef.current.getReader();
        if (!latestReader || latestReader.detail?.id !== targetTopicId) return 'error';
        const remainingUnread = collectUnreadPostNumbers(latestReader.posts, confirmedFloors).filter(
          (pn) => !(resumeFloor > 1 && pn < resumeFloor)
        );
        if (remainingUnread.length > 0) {
          const syncRes = await syncTimingsWithRetry(
            targetTopicId,
            remainingUnread,
            speedCfg.timingMs,
            runId
          );
          if (syncRes !== 'ok') {
            if (syncRes === 'cf' || syncRes === 'auth' || syncRes === 'skipped' || syncRes === 'cancelled') {
              return syncRes;
            }
            return 'error';
          }
          for (const pn of remainingUnread) confirmedFloors.add(pn);
          optsRef.current.onPostsMarkedRead(targetTopicId, remainingUnread);
          setState((prev) => ({
            ...prev,
            readPostsInTopic: confirmedFloors.size,
            totalReadPosts: prev.totalReadPosts + remainingUnread.length,
          }));
        }

        if (isTopicFullyRead(latestReader, confirmedFloors, resumeFloor)) {
          visitedIdsRef.current.add(targetTopicId);
          confirmedByTopicRef.current.delete(targetTopicId);
          if (interruptedRef.current?.topicId === targetTopicId) interruptedRef.current = null;
          consecutiveAutoVerifyRef.current = 0;
          setState((prev) => ({
            ...prev,
            readPostsInTopic: latestReader.posts.length,
            totalPostsInTopic: latestReader.posts.length,
            completedTopics: prev.completedTopics + 1,
          }));
          return 'completed';
        }
        return 'error';
      }

      return 'cancelled';
    },
    [patchState, sleep, syncTimingsWithRetry, waitForTopicReady]
  );

  const enterWaitingCf = useCallback(
    (baseMsg: string) => {
      const st = stateRef.current;
      const tid = st.currentTopicId || optsRef.current.getActiveTopicId();
      if (tid && tid > 0) {
        const readerSlug = optsRef.current.getReader()?.detail?.slug;
        interruptedRef.current = {
          topicId: tid,
          floor: Math.max(1, st.currentFloor || 1),
          title: st.currentTopicTitle || undefined,
          slug: readerSlug || interruptedRef.current?.slug,
        };
      }
      resumeAfterCfRef.current = true;
      const now = Date.now();
      const canAutoOpen =
        autoOpenCfVerifyRef.current &&
        now - lastAutoVerifyAtRef.current >= 45_000 &&
        consecutiveAutoVerifyRef.current < 3;

      if (canAutoOpen) {
        lastAutoVerifyAtRef.current = now;
        consecutiveAutoVerifyRef.current += 1;
        openCfVerificationPage(optsRef.current.apiOrigin, { active: false, autoClose: true });
        patchState({
          status: 'waiting-cf',
          cfVerified: false,
          message: '触发 Cloudflare 验证，已自动后台新开原站验证页，通过后自动关闭并继续…',
        });
        return;
      }

      patchState({
        status: 'waiting-cf',
        cfVerified: false,
        message: baseMsg,
      });
    },
    [patchState]
  );

  const runSession = useCallback(
    async (modeOverride?: AutoReadMode, clearUpstream = false, resuming = false) => {
      const runId = ++runIdRef.current;
      skipSignalRef.current = false;
      resumeAfterCfRef.current = false;
      const mode = modeOverride || stateRef.current.mode;
      let resumeCandidate = resuming ? interruptedRef.current : null;
      if (!resuming) {
        interruptedRef.current = null;
      }

      patchState({
        panelOpen: true,
        mode,
        status: 'checking-cf',
        message: '正在检测 Cloudflare 过盾与登录态…',
      });

      const check = await verifyCfSession({
        clearCooldown: clearUpstream,
        surfaceChallenge: true,
      });
      if (runIdRef.current !== runId) return;

      if (check.cfBlocked) {
        enterWaitingCf('尚未过 Cloudflare 盾：请点击「打开验证页」完成勾选，通过后自动继续');
        return;
      }

      if (!check.ok) {
        patchState({
          status: 'error',
          cfVerified: false,
          message: check.error || '无法连接源站，请检查网络或先完成过盾',
        });
        return;
      }

      if (!check.loggedIn) {
        patchState({
          status: 'idle',
          cfVerified: true,
          verifiedUser: null,
          message: '已过盾，但当前未登录 LINUX DO（仅登录态可标记帖子已读）',
        });
        optsRef.current.onToast?.('请先登录 LINUX DO 账号后再启动自动阅读', 'warning');
        return;
      }

      patchState({
        status: 'running',
        cfVerified: true,
        verifiedUser: check.username || null,
        message: `✓ 已确认过盾 (@${check.username || 'user'})，开始自动浏览…`,
      });

      if (mode === 'current') {
        const activeId = optsRef.current.getActiveTopicId() || resumeCandidate?.topicId || null;
        if (!activeId) {
          patchState({
            status: 'idle',
            message: '当前未打开话题：请先点开一个话题，或切换到「随机话题」模式',
          });
          optsRef.current.onToast?.('请先打开一个话题，或切换为「随机话题」模式', 'warning');
          return;
        }

        const resumeFloor =
          resumeCandidate && resumeCandidate.topicId === activeId ? resumeCandidate.floor : 1;
        if (optsRef.current.getActiveTopicId() !== activeId) {
          optsRef.current.openTopic({
            id: activeId,
            slug: resumeCandidate?.slug,
            postNumber: resumeFloor,
          });
        }

        const waited = await waitForTopicReady(activeId, runId);
        if (waited === 'cf') {
          enterWaitingCf('加载话题时触发 Cloudflare 验证，请完成验证后继续');
          return;
        }
        if (waited !== 'ok') {
          if (runIdRef.current === runId) {
            patchState({ status: 'error', message: '话题未能正常加载，自动阅读已暂停' });
          }
          return;
        }

        const result = await readTopicToCompletion(activeId, runId, resumeFloor);
        if (runIdRef.current !== runId) return;
        if (result === 'cf') {
          enterWaitingCf('同步已读时触发 Cloudflare 验证，已暂停（未确认的楼层不会标记已读）');
        } else if (result === 'auth') {
          patchState({
            status: 'idle',
            message: '登录状态已失效，请重新登录 LINUX DO 后再继续',
          });
        } else if (result === 'completed') {
          patchState({
            status: 'done',
            message: '当前话题所有楼层已确认标记为已读 ✓',
          });
          optsRef.current.onToast?.('当前话题已全部自动阅读并标记已读', 'success');
        } else if (result === 'error') {
          patchState({
            status: 'error',
            message: '部分楼层已读同步受阻，已暂停（点击「开始」将自动刷新令牌并重试）',
          });
        }
        return;
      }

      // ── Random Topic Mode Loop ────────────────────────────────────────────
      let topicsSinceCheck = 0;
      let consecutiveErrors = 0;
      while (runIdRef.current === runId) {
        skipSignalRef.current = false;

        if (topicsSinceCheck >= 4) {
          topicsSinceCheck = 0;
          const recheck = await verifyCfSession({ surfaceChallenge: true });
          if (runIdRef.current !== runId) return;
          if (recheck.cfBlocked) {
            enterWaitingCf('触发 Cloudflare 验证，请完成验证后自动继续随机阅读');
            return;
          }
        }

        const resumeTarget = resumeCandidate;
        resumeCandidate = null;
        let targetTopic: { id: number; slug?: string; title: string; startFloor: number; postsCount?: number } | null = null;

        if (resumeTarget && resumeTarget.topicId > 0) {
          targetTopic = {
            id: resumeTarget.topicId,
            slug: resumeTarget.slug,
            title: resumeTarget.title || stateRef.current.currentTopicTitle || `话题 #${resumeTarget.topicId}`,
            startFloor: Math.max(1, resumeTarget.floor || 1),
          };
        } else {
          const curId = optsRef.current.getActiveTopicId();
          patchState({ message: '正在挑选随机未读话题…' });
          const nextTopic = await pickCandidateWithFallback(runId, curId);
          if (runIdRef.current !== runId) return;
          if (isCfChallengeActive()) {
            enterWaitingCf('拉取随机话题列表时触发 Cloudflare 验证，请过盾后继续');
            return;
          }
          if (!nextTopic) {
            patchState({
              status: 'done',
              message: '当前列表中的话题已全部阅读完成 ✓',
            });
            optsRef.current.onToast?.('随机自动阅读完成，暂无更多新话题', 'success');
            return;
          }
          const initialUnreadFloor =
            nextTopic.last_read_post_number &&
            nextTopic.last_read_post_number > 0 &&
            isTopicUnread(nextTopic)
              ? nextTopic.last_read_post_number
              : 1;
          targetTopic = {
            id: nextTopic.id,
            slug: nextTopic.slug,
            title: nextTopic.title,
            startFloor: initialUnreadFloor,
            postsCount: nextTopic.posts_count || 1,
          };
        }

        const resumingSameTopic = Boolean(
          resumeTarget && optsRef.current.getActiveTopicId() === targetTopic.id
        );
        patchState({
          currentTopicId: targetTopic.id,
          currentTopicTitle: targetTopic.title,
          currentFloor: targetTopic.startFloor,
          ...(!resumingSameTopic
            ? {
                readPostsInTopic: confirmedByTopicRef.current.get(targetTopic.id)?.size || 0,
                totalPostsInTopic: targetTopic.postsCount || stateRef.current.totalPostsInTopic || 1,
              }
            : {}),
          message: resumingSameTopic
            ? `正在从第 #${targetTopic.startFloor} 楼继续：${targetTopic.title.slice(0, 24)}…`
            : `正在打开随机话题：${targetTopic.title.slice(0, 28)}…`,
        });

        if (!resumingSameTopic) {
          optsRef.current.openTopic({
            id: targetTopic.id,
            slug: targetTopic.slug,
            postNumber: targetTopic.startFloor,
          });
        }

        const waited = await waitForTopicReady(targetTopic.id, runId);
        if (runIdRef.current !== runId) return;
        if (waited === 'cf') {
          enterWaitingCf('打开话题时触发 Cloudflare 验证，请完成验证后继续');
          return;
        }
        if (waited !== 'ok') {
          visitedIdsRef.current.add(targetTopic.id);
          if (interruptedRef.current?.topicId === targetTopic.id) interruptedRef.current = null;
          patchState({ message: '该话题加载失败，自动切换下一个随机话题…' });
          await sleep(1200, runId);
          continue;
        }

        const result = await readTopicToCompletion(targetTopic.id, runId, targetTopic.startFloor);
        if (runIdRef.current !== runId) return;
        if (result === 'cf') {
          enterWaitingCf('同步已读时触发 Cloudflare 验证，已暂停（未确认楼层保持未读）');
          return;
        }
        if (result === 'auth') {
          resumeAfterCfRef.current = false;
          patchState({
            status: 'idle',
            message: '登录状态已失效，请重新登录 LINUX DO 后再继续',
          });
          return;
        }
        if (result === 'skipped') {
          visitedIdsRef.current.add(targetTopic.id);
          confirmedByTopicRef.current.delete(targetTopic.id);
          if (interruptedRef.current?.topicId === targetTopic.id) interruptedRef.current = null;
          skipSignalRef.current = false;
          patchState({ message: '已跳过当前话题，切换下一个随机话题…' });
          continue;
        }
        if (result === 'error') {
          consecutiveErrors += 1;
          visitedIdsRef.current.add(targetTopic.id);
          if (interruptedRef.current?.topicId === targetTopic.id) interruptedRef.current = null;
          invalidateCsrfToken();
          if (consecutiveErrors < 3) {
            patchState({
              message: `该话题同步异常 (${consecutiveErrors}/3)，刷新令牌后切换下一话题…`,
            });
            const slept = await sleep(2200, runId);
            if (!slept && runIdRef.current !== runId) return;
            continue;
          }
          resumeAfterCfRef.current = false;
          patchState({
            status: 'error',
            message: '连续 3 个话题同步受阻，已暂停（点击「开始」将自动重置状态并继续）',
          });
          return;
        }

        consecutiveErrors = 0;
        topicsSinceCheck += 1;
        const gapMs = SPEED_CONFIG[stateRef.current.speed].topicGapMs;
        patchState({
          message: `✓ 本帖所有楼层已确认已读，${(gapMs / 1000).toFixed(1)}s 后切换下一随机话题…`,
        });
        const slept = await sleep(gapMs, runId);
        if (!slept && runIdRef.current !== runId) return;
      }
    },
    [enterWaitingCf, patchState, pickCandidateWithFallback, readTopicToCompletion, sleep, waitForTopicReady]
  );

  const start = useCallback(
    (modeOverride?: AutoReadMode) => {
      consecutiveAutoVerifyRef.current = 0;
      invalidateCsrfToken();
      const canResume =
        (stateRef.current.status === 'waiting-cf' || stateRef.current.status === 'error') &&
        Boolean(interruptedRef.current);
      // Always clear stale upstream cooldowns on explicit start so recovery never requires restarting the browser
      void runSession(modeOverride, true, canResume);
    },
    [runSession]
  );

  const retryAfterCf = useCallback(() => {
    consecutiveAutoVerifyRef.current = 0;
    invalidateCsrfToken();
    void runSession(stateRef.current.mode, true, Boolean(interruptedRef.current));
  }, [runSession]);

  const skipTopic = useCallback(() => {
    if (stateRef.current.status === 'running' && stateRef.current.mode === 'random') {
      skipSignalRef.current = true;
      sleepAbortRef.current?.abort();
    }
  }, []);

  // Auto-resume cleanly when the `?ld_cf_verify=1` tab finishes Turnstile,
  // external toggle events, and visible-tab scroll catch-up
  useEffect(() => {
    const tryAutoResume = () => {
      if (stateRef.current.status === 'waiting-cf' && resumeAfterCfRef.current) {
        resumeAfterCfRef.current = false;
        void runSession(stateRef.current.mode, true, true);
      }
    };
    const onVisibility = () => {
      if (!document.hidden && stateRef.current.status === 'running' && stateRef.current.currentFloor > 0) {
        scrollPostIntoView(
          () => optsRef.current.getPostRoot(),
          () => optsRef.current.getScrollContainer(),
          stateRef.current.currentFloor
        );
      }
    };
    const unsubCf = subscribeCfChallenge((active) => {
      if (!active) tryAutoResume();
    });
    const onStorage = (e: StorageEvent) => {
      if (e.key === CF_VERIFIED_STORAGE_KEY && e.newValue) tryAutoResume();
    };
    const onToggleEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ open?: boolean; mode?: AutoReadMode }>).detail;
      setState((prev) => ({
        ...prev,
        ...(detail?.mode ? { mode: detail.mode } : {}),
        panelOpen: typeof detail?.open === 'boolean' ? detail.open : !prev.panelOpen,
      }));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || (e.code !== 'KeyA' && e.key.toLowerCase() !== 'a')) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      e.preventDefault();
      setState((prev) => ({ ...prev, panelOpen: !prev.panelOpen }));
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('ld:ext-cf-cleared', tryAutoResume);
    window.addEventListener('ld:toggle-autoread', onToggleEvent);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubCf();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('ld:ext-cf-cleared', tryAutoResume);
      window.removeEventListener('ld:toggle-autoread', onToggleEvent);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [runSession]);

  // Cancel any in-flight run on unmount
  useEffect(
    () => () => {
      runIdRef.current += 1;
      sleepAbortRef.current?.abort();
    },
    []
  );

  return {
    state,
    autoOpenCfVerify,
    setAutoOpenCfVerify,
    setPanelOpen,
    setMode,
    setSpeed,
    start,
    stop,
    skipTopic,
    openVerifyPage,
    retryAfterCf,
  };
}
