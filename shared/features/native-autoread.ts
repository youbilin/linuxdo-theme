/* ==========================================================================
   Native Discourse Auto-Browse Runner (Pure DOM, Zero Preact)
   - Mounted ONLY when activeTheme === 'native' (or pass-through routes).
   - Provides a visible bottom-left `▶ 自动浏览` pill, `Alt+Shift+A` shortcut,
     and `ld:toggle-autoread` CustomEvent bridge for the extension popup.
   - Runs continuously even in background tabs via `bgSleep` + API stream
     reading (`fetchTopicDetail` / `fetchTopicPostsByIds`), strictly confirming
     read state ONLY after `POST /topics/timings` returns HTTP 2xx OK.
   ========================================================================== */

import { CF_VERIFIED_STORAGE_KEY, isCloudflareChallengeDocument } from '../bootstrap/prepaint';
import {
  apiSendTimingsDetailed,
  fetchTopicDetail,
  fetchTopicFeed,
  fetchTopicPostsByIds,
} from '../services/discourse-api';
import {
  invalidateCsrfToken,
  isCfChallengeActive,
  openCfVerificationPage,
  subscribeCfChallenge,
  verifyCfSession,
} from '../services/http';
import { loadSettings, saveSettings, subscribeExternalSettings } from '../services/storage';
import { bgSleep } from '../utils/bg-timer';
import { isTopicUnread } from './read-track';
import {
  computeResumeStreamOffset,
  detectNativeDark,
  isEditableTarget,
  NATIVE_AUTOREAD_STYLE_CSS,
  parseTopicIdFromLocation,
} from './native-autoread-ui';

export { computeResumeStreamOffset };

type NativeMode = 'current' | 'random';
type NativeSpeed = 'gentle' | 'normal' | 'fast';
type NativeStatus = 'idle' | 'checking-cf' | 'running' | 'waiting-cf' | 'done' | 'error';

const SPEED_CFG: Record<NativeSpeed, { stepDwellMs: number; timingMs: number; topicGapMs: number; batch: number }> = {
  gentle: { stepDwellMs: 1400, timingMs: 2600, topicGapMs: 2200, batch: 3 },
  normal: { stepDwellMs: 850, timingMs: 2200, topicGapMs: 1500, batch: 4 },
  fast: { stepDwellMs: 480, timingMs: 1800, topicGapMs: 1000, batch: 5 },
};

const NATIVE_RESUME_STORAGE_KEY = '__ld_na_resume_v1';

export function mountNativeAutoReader(): () => void {
  if (typeof document === 'undefined' || !document.body) return () => {};

  let disposed = false;
  let panelOpen = false;
  let mode: NativeMode = 'current';
  let speed: NativeSpeed = 'normal';
  let status: NativeStatus = 'idle';
  let cfVerified = false;
  let verifiedUser: string | null = null;
  let message = '支持切标签页后台挂机 · 启动前检测过盾与登录态（Alt+Shift+A）';
  let currentTopicTitle = '';
  let currentTopicId: number | null = parseTopicIdFromLocation();
  let currentTopicSlug = 'topic';
  let completedTopics = 0;
  let totalReadPosts = 0;
  let currentFloor = 0;
  let totalFloors = 0;
  let runId = 0;
  let skipRequested = false;
  let resumeAfterCf = false;
  let autoOpenCfVerify = Boolean(loadSettings().autoOpenCfVerify);
  let lastAutoVerifyAt = 0;
  let consecutiveAutoVerify = 0;
  let sleepAbort: AbortController | null = null;
  const visitedIds = new Set<number>();
  const confirmedByTopic = new Map<number, Set<number>>();
  let interruptedTopic: { id: number; slug: string; title: string; floor: number } | null = null;
  let pendingNativeSync: { id: number; slug: string; floor: number } | null = null;
  let lastNativeFloorJumpAt = 0;

  if (!document.querySelector('style[data-ld-native-autoread-style="1"]')) {
    const style = document.createElement('style');
    style.setAttribute('data-ld-native-autoread-style', '1');
    style.textContent = NATIVE_AUTOREAD_STYLE_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.setAttribute('data-ld-native-autoread-fab', '1');
  fab.setAttribute('aria-label', '自动浏览');
  fab.title = '自动浏览（Alt+Shift+A）';
  document.body.appendChild(fab);

  const panel = document.createElement('aside');
  panel.setAttribute('data-ld-native-autoread-panel', '1');
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', '自动浏览控制面板');
  panel.style.display = 'none';
  document.body.appendChild(panel);

  const sleep = async (ms: number, myRunId: number): Promise<boolean> => {
    if (disposed || runId !== myRunId || skipRequested) return false;
    sleepAbort?.abort();
    const ctrl = new AbortController();
    sleepAbort = ctrl;
    const ok = await bgSleep(ms, ctrl.signal);
    if (sleepAbort === ctrl) sleepAbort = null;
    return ok && !disposed && runId === myRunId && !skipRequested;
  };

  const render = () => {
    if (disposed) return;
    const dark = detectNativeDark() ? '1' : '0';
    const isRunning = status === 'running' || status === 'checking-cf';
    const isWaitingCf = status === 'waiting-cf';
    fab.setAttribute('data-dark', dark);
    fab.setAttribute('data-running', isRunning ? '1' : '0');
    fab.textContent = isRunning
      ? `▶ 自动浏览中${currentFloor ? ` #${currentFloor}` : ''}`
      : isWaitingCf
        ? '⚠ 等待过盾'
        : '▶ 自动浏览';

    panel.setAttribute('data-dark', dark);
    panel.style.display = panelOpen ? 'flex' : 'none';
    if (!panelOpen) return;

    const topicId = parseTopicIdFromLocation();
    panel.innerHTML = '';

    const head = document.createElement('div');
    head.setAttribute('data-ld-na-row', '1');
    head.setAttribute('data-ld-na-head', '1');
    const title = document.createElement('span');
    title.setAttribute('data-ld-na-title', '1');
    const dot = document.createElement('span');
    dot.setAttribute('data-ld-na-dot', '1');
    dot.setAttribute('data-state', isRunning ? 'running' : isWaitingCf ? 'waiting-cf' : 'idle');
    const titleText = document.createElement('span');
    titleText.textContent = cfVerified && verifiedUser ? `自动浏览 · @${verifiedUser}` : '自动浏览';
    title.append(dot, titleText);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('data-ld-na-btn', '1');
    closeBtn.style.cssText = 'height:24px;padding:0 8px';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => {
      panelOpen = false;
      render();
    };
    head.append(title, closeBtn);

    const optRow = document.createElement('div');
    optRow.setAttribute('data-ld-na-row', '1');

    const modeSeg = document.createElement('div');
    modeSeg.setAttribute('data-ld-na-seg', '1');
    for (const [id, label] of [
      ['current', '当前话题'],
      ['random', '随机话题'],
    ] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-ld-na-seg-btn', '1');
      b.textContent = label;
      if (mode === id) b.setAttribute('data-active', '1');
      b.disabled = isRunning;
      b.onclick = () => {
        mode = id;
        render();
      };
      modeSeg.appendChild(b);
    }

    const speedSeg = document.createElement('div');
    speedSeg.setAttribute('data-ld-na-seg', '1');
    for (const [id, label] of [
      ['gentle', '舒缓'],
      ['normal', '标准'],
      ['fast', '快速'],
    ] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-ld-na-seg-btn', '1');
      b.textContent = label;
      if (speed === id) b.setAttribute('data-active', '1');
      b.onclick = () => {
        speed = id;
        render();
      };
      speedSeg.appendChild(b);
    }
    optRow.append(modeSeg, speedSeg);

    const meta = document.createElement('div');
    meta.setAttribute('data-ld-na-meta', '1');
    const msgEl = document.createElement('div');
    msgEl.textContent = message;
    meta.append(msgEl);
    if (currentTopicTitle) {
      const topicEl = document.createElement('div');
      topicEl.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      topicEl.textContent = `话题：${currentTopicTitle}`;
      meta.append(topicEl);
    }
    const statsEl = document.createElement('div');
    statsEl.textContent = `进度：${currentFloor || 0}/${totalFloors || '-'} · 已完成 ${completedTopics} 话题 · ${totalReadPosts} 帖`;
    meta.append(statsEl);

    const autoVerifyLabel = document.createElement('label');
    autoVerifyLabel.setAttribute('data-ld-na-opt', '1');
    autoVerifyLabel.title = '勾选后，触发 Cloudflare 盾时自动在后台新开原站验证页，通过后自动关闭并续跑';
    const autoVerifyCheck = document.createElement('input');
    autoVerifyCheck.type = 'checkbox';
    autoVerifyCheck.checked = autoOpenCfVerify;
    autoVerifyCheck.onchange = () => {
      autoOpenCfVerify = autoVerifyCheck.checked;
      saveSettings({ ...loadSettings(), autoOpenCfVerify });
    };
    const autoVerifyText = document.createElement('span');
    autoVerifyText.textContent = '触发盾时自动新开标签页过盾（后台可挂机）';
    autoVerifyLabel.append(autoVerifyCheck, autoVerifyText);
    meta.append(autoVerifyLabel);

    const actRow = document.createElement('div');
    actRow.setAttribute('data-ld-na-row', '1');
    actRow.style.justifyContent = 'flex-end';

    if (isWaitingCf) {
      const verifyBtn = document.createElement('button');
      verifyBtn.type = 'button';
      verifyBtn.setAttribute('data-ld-na-btn', '1');
      verifyBtn.setAttribute('data-primary', '1');
      verifyBtn.textContent = '打开原站验证页';
      verifyBtn.onclick = () => {
        openCfVerificationPage(location.origin);
        message = '已打开纯净原站验证页，通过后将自动继续…';
        render();
      };
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.setAttribute('data-ld-na-btn', '1');
      retryBtn.textContent = '已过盾，继续';
      retryBtn.onclick = () => {
        consecutiveAutoVerify = 0;
        void startRun(mode, true, Boolean(interruptedTopic));
      };
      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.setAttribute('data-ld-na-btn', '1');
      stopBtn.setAttribute('data-danger', '1');
      stopBtn.textContent = '停止';
      stopBtn.onclick = () => stopRun();
      actRow.append(verifyBtn, retryBtn, stopBtn);
    } else if (isRunning) {
      if (mode === 'random') {
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.setAttribute('data-ld-na-btn', '1');
        skipBtn.textContent = '换下一题';
        skipBtn.onclick = () => {
          skipRequested = true;
          sleepAbort?.abort();
        };
        actRow.appendChild(skipBtn);
      }
      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.setAttribute('data-ld-na-btn', '1');
      stopBtn.setAttribute('data-danger', '1');
      stopBtn.textContent = '停止浏览';
      stopBtn.onclick = () => stopRun();
      actRow.append(stopBtn);
    } else {
      if (mode === 'current' && !topicId) {
        const randBtn = document.createElement('button');
        randBtn.type = 'button';
        randBtn.setAttribute('data-ld-na-btn', '1');
        randBtn.textContent = '改用随机话题';
        randBtn.onclick = () => {
          consecutiveAutoVerify = 0;
          void startRun('random', false);
        };
        actRow.appendChild(randBtn);
      }
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.setAttribute('data-ld-na-btn', '1');
      startBtn.setAttribute('data-primary', '1');
      startBtn.textContent = '开始自动浏览';
      startBtn.disabled = mode === 'current' && !topicId;
      startBtn.onclick = () => {
        consecutiveAutoVerify = 0;
        invalidateCsrfToken();
        void startRun(mode, true);
      };
      actRow.appendChild(startBtn);
    }

    panel.append(head, optRow, meta, actRow);
  };

  const persistNativeSession = (active: boolean) => {
    try {
      if (!active) {
        sessionStorage.removeItem(NATIVE_RESUME_STORAGE_KEY);
        return;
      }
      sessionStorage.setItem(
        NATIVE_RESUME_STORAGE_KEY,
        JSON.stringify({
          mode,
          speed,
          panelOpen,
          currentTopicId,
          currentTopicSlug,
          currentTopicTitle,
          currentFloor: Math.max(1, currentFloor || 1),
          visitedIds: Array.from(visitedIds).slice(-200),
          completedTopics,
          totalReadPosts,
          savedAt: Date.now(),
        })
      );
    } catch {
      /* ignore sessionStorage restriction */
    }
  };

  const clickNativeRoute = (topicId: number, slug: string, floor: number) => {
    try {
      const safeSlug = encodeURIComponent(slug && slug !== 'topic' ? slug : 'topic');
      const targetPath = `/t/${safeSlug}/${topicId}${floor > 1 ? `/${Math.floor(floor)}` : ''}`;
      const container = document.querySelector('#main-outlet') || document.body;
      if (!container) return;
      const a = document.createElement('a');
      a.href = targetPath;
      a.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none';
      container.appendChild(a);
      a.click();
      a.remove();
    } catch {
      /* keep API runner alive even if DOM route fails */
    }
  };

  const navigateNativeTopicInPlace = (topicId: number, slug = 'topic', floor = 1) => {
    if (!topicId || topicId <= 0) return;
    if (parseTopicIdFromLocation() === topicId) {
      pendingNativeSync = null;
      scrollNativeFloorIfVisible(topicId, floor, slug);
      return;
    }
    if ((typeof document !== 'undefined' && document.hidden) || isCloudflareChallengeDocument()) {
      pendingNativeSync = { id: topicId, slug, floor };
      return;
    }
    pendingNativeSync = null;
    persistNativeSession(true);
    lastNativeFloorJumpAt = Date.now();
    clickNativeRoute(topicId, slug, floor);
  };

  const stopRun = (reason?: string) => {
    runId += 1;
    skipRequested = false;
    resumeAfterCf = false;
    interruptedTopic = null;
    pendingNativeSync = null;
    confirmedByTopic.clear();
    persistNativeSession(false);
    sleepAbort?.abort();
    sleepAbort = null;
    status = 'idle';
    message = reason || '已停止自动浏览';
    render();
  };

  const enterWaitingCf = (baseMsg: string) => {
    if (currentTopicId && currentTopicId > 0) {
      interruptedTopic = {
        id: currentTopicId,
        slug: currentTopicSlug || 'topic',
        title: currentTopicTitle,
        floor: Math.max(1, currentFloor || 1),
      };
    }
    resumeAfterCf = true;
    status = 'waiting-cf';
    cfVerified = false;
    persistNativeSession(true);
    const now = Date.now();
    const canAutoOpen =
      autoOpenCfVerify && now - lastAutoVerifyAt >= 45_000 && consecutiveAutoVerify < 3;
    if (canAutoOpen) {
      lastAutoVerifyAt = now;
      consecutiveAutoVerify += 1;
      openCfVerificationPage(location.origin, { active: false, autoClose: true });
      message = '触发 Cloudflare 验证，已自动后台新开原站验证页，通过后自动关闭并继续…';
    } else {
      message = baseMsg;
    }
    render();
  };

  const markNativePostReadDom = (topicId: number, postNums: number[]) => {
    if (typeof document === 'undefined' || document.hidden) return;
    if (parseTopicIdFromLocation() !== topicId) return;
    for (const pn of postNums) {
      const el = document.querySelector(`.topic-post[data-post-number="${pn}"], [data-post-number="${pn}"]`);
      if (!el) continue;
      el.classList.add('read');
      const dot = el.querySelector('.read-state');
      if (dot) dot.classList.add('read');
    }
  };

  const scrollNativeFloorIfVisible = (topicId: number, postNum: number, slug = currentTopicSlug) => {
    if (typeof document === 'undefined' || document.hidden) return;
    if (parseTopicIdFromLocation() !== topicId) return;
    const exact = document.querySelector<HTMLElement>(
      `.topic-post[data-post-number="${postNum}"], article[data-post-number="${postNum}"], [data-post-number="${postNum}"]`
    );
    if (exact) {
      try {
        exact.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        /* ignore */
      }
      return;
    }
    // Discourse native virtual PostStream only mounts ~20 posts at once:
    // scroll to the nearest boundary post to trigger Ember's infinite loader,
    // or ask Ember's SPA router to jump directly to `/t/<slug>/<id>/<floor>`.
    const mounted = Array.from(
      document.querySelectorAll<HTMLElement>('.topic-post[data-post-number], article[data-post-number]')
    );
    let minFloor = Number.POSITIVE_INFINITY;
    let maxFloor = 0;
    let maxEl: HTMLElement | null = null;
    for (const node of mounted) {
      const n = Number(node.getAttribute('data-post-number'));
      if (!Number.isFinite(n) || n <= 0) continue;
      if (n < minFloor) minFloor = n;
      if (n > maxFloor) {
        maxFloor = n;
        maxEl = node;
      }
    }
    if (maxEl && postNum > maxFloor && postNum - maxFloor <= 22) {
      try {
        maxEl.scrollIntoView({ behavior: 'smooth', block: 'end' });
      } catch {
        /* ignore */
      }
      return;
    }
    const now = Date.now();
    if (now - lastNativeFloorJumpAt >= 2600) {
      lastNativeFloorJumpAt = now;
      clickNativeRoute(topicId, slug || 'topic', postNum);
    }
  };

  const readTopicViaApi = async (
    topicId: number,
    myRunId: number,
    resumeFloor = 1,
    topicSlug = 'topic'
  ): Promise<'completed' | 'skipped' | 'cf' | 'cancelled' | 'error'> => {
    try {
      currentTopicId = topicId;
      currentTopicSlug = topicSlug || 'topic';
      if (parseTopicIdFromLocation() !== topicId) {
        navigateNativeTopicInPlace(topicId, currentTopicSlug, resumeFloor);
      }

      const detail = await fetchTopicDetail(topicId, {
        postNumber: resumeFloor > 1 ? resumeFloor : undefined,
        force: true,
      });
      if (disposed || runId !== myRunId) return 'cancelled';
      if (skipRequested) return 'skipped';
      if (isCfChallengeActive()) return 'cf';

      currentTopicTitle = detail.title;
      currentTopicSlug = detail.slug || currentTopicSlug;
      const streamIds = detail.stream && detail.stream.length > 0 ? detail.stream : detail.posts.map((p) => p.id);
      const postsById = new Map(detail.posts.map((p) => [p.id, p]));
      totalFloors = Math.max(detail.posts_count || 0, streamIds.length, detail.posts.length);
      render();

      const cfg = SPEED_CFG[speed];
      let confirmedFloors = confirmedByTopic.get(topicId);
      if (!confirmedFloors) {
        confirmedFloors = new Set<number>();
        confirmedByTopic.set(topicId, confirmedFloors);
      }
      for (const p of detail.posts) {
        if (p.read === true) confirmedFloors.add(p.post_number);
      }
      if (resumeFloor > 1) {
        scrollNativeFloorIfVisible(topicId, resumeFloor);
      }

      // Resume directly at the chunk overlapping `resumeFloor` so CF recovery never restarts from #1
      const startOffset = computeResumeStreamOffset(streamIds, detail.posts, resumeFloor);
      for (let offset = startOffset; offset < streamIds.length; offset += 20) {
        if (disposed || runId !== myRunId) return 'cancelled';
        if (skipRequested) return 'skipped';
        if (isCfChallengeActive()) return 'cf';

        const chunkIds = streamIds.slice(offset, offset + 20);
        const missingIds = chunkIds.filter((id) => !postsById.has(id));
        if (missingIds.length > 0) {
          const fetched = await fetchTopicPostsByIds(topicId, missingIds);
          if (disposed || runId !== myRunId) return 'cancelled';
          if (isCfChallengeActive()) return 'cf';
          for (const p of fetched) {
            postsById.set(p.id, p);
            if (p.read === true) confirmedFloors.add(p.post_number);
          }
        }

        const chunkPosts = chunkIds
          .map((id) => postsById.get(id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
          .sort((a, b) => a.post_number - b.post_number);

        const unreadPostsInChunk = chunkPosts.filter(
          (p) =>
            p.read !== true &&
            !confirmedFloors.has(p.post_number) &&
            !(resumeFloor > 1 && p.post_number < resumeFloor)
        );

        for (let i = 0; i < unreadPostsInChunk.length; i += cfg.batch) {
          const slice = unreadPostsInChunk.slice(i, i + cfg.batch);
          const unreadNums: number[] = [];
          for (const p of slice) {
            if (disposed || runId !== myRunId) return 'cancelled';
            if (skipRequested) return 'skipped';
            if (isCfChallengeActive()) return 'cf';

            scrollNativeFloorIfVisible(topicId, p.post_number, currentTopicSlug);
            currentFloor = p.post_number;
            message = `正在浏览 #${p.post_number} / ${totalFloors || '?'} 楼…`;
            render();

            const okSleep = await sleep(cfg.stepDwellMs, myRunId);
            if (!okSleep) return skipRequested ? 'skipped' : 'cancelled';
            unreadNums.push(p.post_number);
          }

          if (unreadNums.length > 0) {
            message = `正在同步已读（#${unreadNums[0]}–#${unreadNums[unreadNums.length - 1]}）…`;
            render();
            const delays = [1600, 4200, 9000];
            let synced = false;
            for (let attempt = 0; attempt <= delays.length; attempt++) {
              const res = await apiSendTimingsDetailed(topicId, unreadNums, cfg.timingMs);
              if (res.ok) {
                synced = true;
                break;
              }
              if (res.cfBlocked || isCfChallengeActive()) return 'cf';
              if (res.authError) return 'error';
              if (attempt >= delays.length) break;
              if (res.status === 403 || res.status === 422) invalidateCsrfToken();
              const waitMs = res.rateLimited ? Math.round(delays[attempt] * 1.5) : delays[attempt];
              message = res.rateLimited
                ? `触发频控 (429)，${Math.ceil(waitMs / 1000)}s 后自动继续…`
                : `重试同步已读 (${attempt + 1}/${delays.length})…`;
              render();
              const retryOk = await sleep(waitMs, myRunId);
              if (!retryOk) return skipRequested ? 'skipped' : 'cancelled';
            }
            if (!synced) return isCfChallengeActive() ? 'cf' : 'error';
            for (const pn of unreadNums) confirmedFloors.add(pn);
            consecutiveAutoVerify = 0;
            totalReadPosts += unreadNums.length;
            markNativePostReadDom(topicId, unreadNums);
            persistNativeSession(true);
            render();
          }
        }
      }

      visitedIds.add(topicId);
      confirmedByTopic.delete(topicId);
      if (interruptedTopic?.id === topicId) interruptedTopic = null;
      consecutiveAutoVerify = 0;
      completedTopics += 1;
      persistNativeSession(mode === 'random');
      render();
      return 'completed';
    } catch {
      return isCfChallengeActive() ? 'cf' : 'error';
    }
  };

  const pickRandomTopic = async (
    myRunId: number
  ): Promise<{ id: number; slug: string; title: string; startFloor: number } | null> => {
    const curId = currentTopicId || parseTopicIdFromLocation();
    for (const kind of ['unseen', 'unread', 'latest'] as const) {
      if (disposed || runId !== myRunId || isCfChallengeActive()) return null;
      try {
        const res = await fetchTopicFeed(kind, { force: false });
        if (disposed || runId !== myRunId) return null;
        const pool = res.topics.filter((t) => t.id > 0 && t.id !== curId && !visitedIds.has(t.id));
        const unread = pool.filter((t) => isTopicUnread(t));
        const finalPool = unread.length > 0 ? unread : kind === 'latest' ? pool : [];
        if (finalPool.length > 0) {
          const picked = finalPool[Math.floor(Math.random() * finalPool.length)];
          const startFloor =
            picked.last_read_post_number && picked.last_read_post_number > 0 && isTopicUnread(picked)
              ? picked.last_read_post_number
              : 1;
          return { id: picked.id, slug: picked.slug, title: picked.title, startFloor };
        }
      } catch {
        if (isCfChallengeActive()) return null;
      }
    }
    return null;
  };

  const startRun = async (chosenMode: NativeMode, clearCooldown = false, resuming = false) => {
    const myRunId = ++runId;
    mode = chosenMode;
    skipRequested = false;
    panelOpen = true;
    resumeAfterCf = false;
    const resumeTarget = resuming ? interruptedTopic : null;
    if (!resuming) interruptedTopic = null;
    status = 'checking-cf';
    message = '正在检测 Cloudflare 过盾与登录态…';
    render();

    const check = await verifyCfSession({ clearCooldown, surfaceChallenge: true });
    if (disposed || runId !== myRunId) return;

    if (check.cfBlocked) {
      enterWaitingCf('尚未过 Cloudflare 盾：请点击「打开原站验证页」完成验证');
      return;
    }
    if (!check.ok) {
      status = 'error';
      message = check.error || '无法连接源站，请先完成过盾';
      render();
      return;
    }
    if (!check.loggedIn) {
      status = 'idle';
      cfVerified = true;
      verifiedUser = null;
      persistNativeSession(false);
      message = '已过盾，但当前未登录 LINUX DO（仅登录态可标记已读）';
      render();
      return;
    }

    cfVerified = true;
    verifiedUser = check.username || null;
    status = 'running';
    message = `✓ 已过盾 (@${verifiedUser || 'user'})，开始自动浏览…`;
    render();

    if (chosenMode === 'current') {
      const tid = parseTopicIdFromLocation() || resumeTarget?.id || null;
      if (!tid) {
        status = 'idle';
        persistNativeSession(false);
        message = '当前不在话题详情页，请打开话题或使用「随机话题」';
        render();
        return;
      }
      const startFloor = resumeTarget && resumeTarget.id === tid ? resumeTarget.floor : 1;
      const res = await readTopicViaApi(tid, myRunId, startFloor, resumeTarget?.slug || 'topic');
      if (disposed || runId !== myRunId) return;
      if (res === 'cf') {
        enterWaitingCf('同步已读时触发 Cloudflare 验证，请过盾后继续');
      } else if (res === 'completed') {
        status = 'done';
        persistNativeSession(false);
        message = '当前话题已确认标记为已读 ✓';
      } else if (res === 'error') {
        status = 'error';
        persistNativeSession(false);
        message = '部分楼层已读同步失败，已暂停';
      }
      render();
      return;
    }

    // Continuous in-place random topic loop (syncs visible native SPA route + survives background tabs)
    let topicsSinceCheck = 0;
    const initialTopicId = parseTopicIdFromLocation();
    let pendingFirstTarget: { id: number; slug: string; title: string; startFloor: number } | null =
      resumeTarget
        ? {
            id: resumeTarget.id,
            slug: resumeTarget.slug || 'topic',
            title: resumeTarget.title || currentTopicTitle,
            startFloor: Math.max(1, resumeTarget.floor || 1),
          }
        : initialTopicId && !visitedIds.has(initialTopicId)
          ? { id: initialTopicId, slug: 'topic', title: '', startFloor: 1 }
          : null;

    while (!disposed && runId === myRunId) {
      skipRequested = false;

      if (topicsSinceCheck >= 4) {
        topicsSinceCheck = 0;
        const recheck = await verifyCfSession({ surfaceChallenge: true });
        if (disposed || runId !== myRunId) return;
        if (recheck.cfBlocked) {
          enterWaitingCf('触发 Cloudflare 验证，请完成验证后自动继续随机浏览');
          return;
        }
      }

      let nextTarget = pendingFirstTarget;
      pendingFirstTarget = null;

      if (!nextTarget) {
        message = '正在挑选随机未读话题…';
        render();
        nextTarget = await pickRandomTopic(myRunId);
        if (disposed || runId !== myRunId) return;
        if (isCfChallengeActive()) {
          enterWaitingCf('拉取话题列表时触发 Cloudflare 验证，请过盾后继续');
          return;
        }
        if (!nextTarget) {
          status = 'done';
          persistNativeSession(false);
          message = '当前列表话题已全部浏览完成 ✓';
          render();
          return;
        }
      }

      currentTopicId = nextTarget.id;
      currentTopicSlug = nextTarget.slug || 'topic';
      currentTopicTitle = nextTarget.title;
      currentFloor = nextTarget.startFloor;
      totalFloors = 0;
      message = nextTarget.startFloor > 1
        ? `正在从第 #${nextTarget.startFloor} 楼继续：${(nextTarget.title || `#${nextTarget.id}`).slice(0, 22)}…`
        : nextTarget.title
          ? `正在读取：${nextTarget.title.slice(0, 26)}…`
          : `正在读取话题 #${nextTarget.id}…`;
      render();

      const res = await readTopicViaApi(
        nextTarget.id,
        myRunId,
        nextTarget.startFloor,
        nextTarget.slug
      );
      if (disposed || runId !== myRunId) return;
      if (res === 'cf') {
        enterWaitingCf('同步已读时触发 Cloudflare 验证，请过盾后继续');
        return;
      }
      if (res === 'skipped') {
        visitedIds.add(nextTarget.id);
        confirmedByTopic.delete(nextTarget.id);
        if (interruptedTopic?.id === nextTarget.id) interruptedTopic = null;
        skipRequested = false;
        message = '已跳过当前话题，切换下一话题…';
        render();
        continue;
      }
      if (res === 'error') {
        visitedIds.add(nextTarget.id);
        if (interruptedTopic?.id === nextTarget.id) interruptedTopic = null;
        message = '该话题读取受阻，切换下一话题…';
        render();
        await sleep(1200, myRunId);
        continue;
      }

      topicsSinceCheck += 1;
      const gapMs = SPEED_CFG[speed].topicGapMs;
      message = `✓ 本帖所有楼层已确认已读，${(gapMs / 1000).toFixed(1)}s 后切换下一话题…`;
      render();
      const slept = await sleep(gapMs, myRunId);
      if (!slept && (disposed || runId !== myRunId)) return;
    }
  };

  fab.addEventListener('click', () => {
    panelOpen = !panelOpen;
    render();
  });

  const onToggleEvent = (e: Event) => {
    const detail = (e as CustomEvent<{ open?: boolean; mode?: NativeMode }>).detail;
    if (detail?.mode) mode = detail.mode;
    panelOpen = typeof detail?.open === 'boolean' ? detail.open : !panelOpen;
    render();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey && e.shiftKey && (e.code === 'KeyA' || e.key.toLowerCase() === 'a') && !isEditableTarget(e.target)) {
      e.preventDefault();
      panelOpen = !panelOpen;
      render();
    }
  };
  const tryResume = () => {
    if (status === 'waiting-cf' && resumeAfterCf) {
      resumeAfterCf = false;
      void startRun(mode, true, true);
    }
  };
  const onVisibilityChange = () => {
    if (document.hidden) return;
    if (status !== 'running' && status !== 'checking-cf' && status !== 'waiting-cf') return;
    if (pendingNativeSync) {
      const sync = pendingNativeSync;
      pendingNativeSync = null;
      navigateNativeTopicInPlace(sync.id, sync.slug, sync.floor);
    } else if (currentTopicId) {
      if (parseTopicIdFromLocation() !== currentTopicId) {
        navigateNativeTopicInPlace(currentTopicId, currentTopicSlug, Math.max(1, currentFloor || 1));
      } else if (currentFloor > 0) {
        scrollNativeFloorIfVisible(currentTopicId, currentFloor);
      }
    }
  };
  const unsubCf = subscribeCfChallenge((active) => {
    if (!active) tryResume();
  });
  const unsubSettings = subscribeExternalSettings((next) => {
    if (autoOpenCfVerify !== Boolean(next.autoOpenCfVerify)) {
      autoOpenCfVerify = Boolean(next.autoOpenCfVerify);
      render();
    }
  });
  const onStorage = (e: StorageEvent) => {
    if (e.key === CF_VERIFIED_STORAGE_KEY && e.newValue) tryResume();
  };

  window.addEventListener('ld:toggle-autoread', onToggleEvent);
  window.addEventListener('ld:ext-cf-cleared', tryResume);
  window.addEventListener('storage', onStorage);
  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Restore active auto-read session seamlessly if a hard page reload happened mid-run
  try {
    const rawSaved = sessionStorage.getItem(NATIVE_RESUME_STORAGE_KEY);
    if (rawSaved && !isCloudflareChallengeDocument()) {
      sessionStorage.removeItem(NATIVE_RESUME_STORAGE_KEY);
      const saved = JSON.parse(rawSaved) as {
        mode?: NativeMode;
        speed?: NativeSpeed;
        panelOpen?: boolean;
        currentTopicId?: number | null;
        currentTopicSlug?: string;
        currentTopicTitle?: string;
        currentFloor?: number;
        visitedIds?: number[];
        completedTopics?: number;
        totalReadPosts?: number;
        savedAt?: number;
      };
      if (saved && saved.savedAt && Date.now() - saved.savedAt < 15 * 60_000 && saved.currentTopicId) {
        mode = saved.mode === 'random' ? 'random' : 'current';
        speed = saved.speed === 'gentle' || saved.speed === 'fast' ? saved.speed : 'normal';
        panelOpen = saved.panelOpen !== false;
        completedTopics = Number(saved.completedTopics) || 0;
        totalReadPosts = Number(saved.totalReadPosts) || 0;
        for (const id of saved.visitedIds || []) {
          if (Number.isFinite(id) && id > 0) visitedIds.add(id);
        }
        interruptedTopic = {
          id: saved.currentTopicId,
          slug: saved.currentTopicSlug || 'topic',
          title: saved.currentTopicTitle || '',
          floor: Math.max(1, Number(saved.currentFloor) || 1),
        };
        currentTopicId = saved.currentTopicId;
        currentTopicSlug = saved.currentTopicSlug || 'topic';
        currentTopicTitle = saved.currentTopicTitle || '';
        currentFloor = interruptedTopic.floor;
        window.setTimeout(() => {
          if (!disposed) void startRun(mode, true, true);
        }, 400);
      }
    }
  } catch {
    /* ignore corrupt resume snapshot */
  }

  render();

  return () => {
    disposed = true;
    runId += 1;
    sleepAbort?.abort();
    unsubCf();
    unsubSettings();
    window.removeEventListener('ld:toggle-autoread', onToggleEvent);
    window.removeEventListener('ld:ext-cf-cleared', tryResume);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    fab.remove();
    panel.remove();
    document.querySelector('style[data-ld-native-autoread-style="1"]')?.remove();
  };
}
