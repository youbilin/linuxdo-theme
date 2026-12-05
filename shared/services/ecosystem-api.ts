import type {
  LdConnectMetric,
  LdConnectTrustProgress,
  LdCreditDailyStat,
  LdCreditMyRank,
  LdCreditSnapshot,
  LdCreditUserInfo,
} from '../types/discourse';
import { fetchUserProfile } from './discourse-api';

import { isActiveCreditChallenge, type CreditBridgePayload } from './credit-session';
import { isAbortError, requestText } from './http';

// ── LINUX DO Credit (https://credit.linux.do) ────────────────────────────────
const CREDIT_BASE = 'https://credit.linux.do';

interface CreditEnvelope<T> {
  data?: T | null;
  user?: T | null;
  error_msg?: string;
  message?: string;
  error?: string;
}

function appendCacheBuster(path: string): string {
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}_t=${Date.now()}`;
}

function extractCreditUser(raw: unknown): LdCreditUserInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const candidates = [
    obj.data,
    obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>).user : null,
    obj.user,
    obj,
  ];
  for (const cand of candidates) {
    if (!cand || typeof cand !== 'object') continue;
    const u = cand as Record<string, unknown>;
    if (
      (typeof u.username === 'string' && u.username.length > 0) ||
      u.available_balance !== undefined ||
      (u.id !== undefined && u.id !== null && u.id !== '')
    ) {
      return u as unknown as LdCreditUserInfo;
    }
  }
  return null;
}

async function creditJson<T>(
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown,
  signal?: AbortSignal,
  force = false
): Promise<{ status: number; data: T | null; raw: unknown; errorMsg: string; challenged: boolean }> {
  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    Referer: `${CREDIT_BASE}/home`,
    'Cache-Control': 'no-cache, no-store',
    Pragma: 'no-cache',
  };
  if (method === 'POST') headers.Origin = CREDIT_BASE;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const reqPath = method === 'GET' && force ? appendCacheBuster(path) : path;
  let res;
  try {
    res = await requestText(`${CREDIT_BASE}${reqPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
      transport: 'gm',
      nocache: true,
      omitXhrHeader: true,
      timeoutMs: 15_000,
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    return {
      status: 0,
      data: null,
      raw: null,
      challenged: false,
      errorMsg: err instanceof Error ? err.message : '无法连接 credit.linux.do',
    };
  }

  if (res.finalUrl?.includes('/login')) {
    return {
      status: 401,
      data: null,
      raw: null,
      challenged: false,
      errorMsg: '尚未检测到 Credit 登录会话，请先在 credit.linux.do 完成登录',
    };
  }

  let parsed: CreditEnvelope<T> | null = null;
  try {
    parsed = JSON.parse(res.text) as CreditEnvelope<T>;
  } catch {
    // Not JSON. A logged-in Credit page still embeds Cloudflare's passive
    // detection script; that is not an interstitial. Either way the userscript
    // request did not see the session, so recover from the real Credit page.
    const challenged = true;
    return {
      status: res.status || (isActiveCreditChallenge(res.text, res.headers || '') ? 403 : 200),
      data: null,
      raw: null,
      challenged,
      errorMsg: isActiveCreditChallenge(res.text, res.headers || '')
        ? '跨站请求被 Cloudflare 拦下了。你在浏览器里的登录仍然有效，请点「在 Credit 页面同步」'
        : '你已经登录。跨站请求没有拿到余额 JSON（页面上的 Cloudflare 检测脚本不是验证失败）。请点「在 Credit 页面同步」',
    };
  }

  const errText =
    parsed?.error_msg ||
    parsed?.error ||
    parsed?.message ||
    (res.status === 401
      ? '尚未检测到 Credit 登录状态 (HTTP 401)，请确认已登录 credit.linux.do 并允许油猴跨域权限'
      : res.status >= 400
        ? `HTTP ${res.status}`
        : '');

  return {
    status: res.status,
    data: (parsed?.data ?? null) as T | null,
    raw: parsed,
    challenged: false,
    errorMsg: errText,
  };
}

let cachedCredit: { data: LdCreditSnapshot; ts: number } | null = null;

export function invalidateEcosystemCache(): void {
  cachedCredit = null;
  cachedConnect = null;
}

export async function fetchCreditSnapshot(
  username?: string,
  force = false,
  signal?: AbortSignal
): Promise<LdCreditSnapshot> {
  if (force) cachedCredit = null;
  if (!force && cachedCredit && Date.now() - cachedCredit.ts < 30_000) {
    return cachedCredit.data;
  }

  // Always fetch Discourse gamification_score (Leaderboard 点数) in parallel
  const gamificationPromise = username
    ? fetchUserProfile(username)
        .then((p) => (typeof p.gamification_score === 'number' ? p.gamification_score : null))
        .catch(() => null)
    : Promise.resolve(null);

  let [userRes, gamificationScore] = await Promise.all([
    creditJson<LdCreditUserInfo>('/api/v1/oauth/user-info', 'GET', undefined, signal, force),
    gamificationPromise,
  ]);

  // If a forced refresh hits 401 (e.g. rotated access cookie), warm `/home` once
  // to let credit.linux.do refresh its session cookie, then retry user-info once.
  if (force && userRes.status === 401) {
    try {
      const warm = await requestText(`${CREDIT_BASE}/home`, {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          Referer: `${CREDIT_BASE}/home`,
          'Cache-Control': 'no-cache, no-store',
        },
        signal,
        transport: 'gm',
        nocache: true,
        omitXhrHeader: true,
        timeoutMs: 12_000,
      });
      if (
        warm.status >= 200 &&
        warm.status < 300 &&
        !warm.finalUrl?.includes('/login') &&
        !isActiveCreditChallenge(warm.text, warm.headers || '')
      ) {
        userRes = await creditJson<LdCreditUserInfo>('/api/v1/oauth/user-info', 'GET', undefined, signal, true);
      }
    } catch (err) {
      if (isAbortError(err)) throw err;
    }
  }

  const creditUser =
    userRes.status >= 200 && userRes.status < 300
      ? extractCreditUser(userRes.raw) || userRes.data
      : null;

  if (userRes.status === 401 || !creditUser) {
    const snap: LdCreditSnapshot = {
      loggedIn: false,
      user: null,
      dailyStats: [],
      myRank: null,
      gamificationScore,
      challenged: userRes.challenged,
      errorMsg: userRes.errorMsg || '未登录 LINUX DO Credit',
      fetchedAt: Date.now(),
    };
    // Never pin transient network errors or unauth states in cache; allow immediate retry.
    return snap;
  }

  const [dailyRes, rankRes] = await Promise.all([
    creditJson<LdCreditDailyStat[]>(
      '/api/v1/dashboard/stats/daily?days=7',
      'GET',
      undefined,
      signal,
      force
    ).catch((err) => {
      if (isAbortError(err)) throw err;
      return {
        status: 500,
        data: [] as LdCreditDailyStat[],
        raw: null,
        challenged: false,
        errorMsg: '',
      };
    }),
    creditJson<{ user?: LdCreditMyRank }>(
      '/api/v1/leaderboard/me',
      'GET',
      undefined,
      signal,
      force
    ).catch((err) => {
      if (isAbortError(err)) throw err;
      return {
        status: 500,
        data: null,
        raw: null,
        challenged: false,
        errorMsg: '',
      };
    }),
  ]);

  const snap: LdCreditSnapshot = {
    loggedIn: true,
    user: creditUser,
    dailyStats: Array.isArray(dailyRes.data) ? dailyRes.data : [],
    myRank: rankRes.data?.user ?? null,
    gamificationScore,
    fetchedAt: Date.now(),
  };
  cachedCredit = { data: snap, ts: Date.now() };
  return snap;
}

/** Builds a snapshot from JSON read inside the real credit.linux.do page. */
export function snapshotFromCreditBridge(
  payload: CreditBridgePayload,
  gamificationScore: number | null
): LdCreditSnapshot {
  const user = extractCreditUser(parseJson(payload.userText));
  if (!user) {
    return {
      loggedIn: false,
      user: null,
      dailyStats: [],
      myRank: null,
      gamificationScore,
      challenged: true,
      errorMsg: 'Credit 页面已打开，但还没有读到登录状态。完成验证后会自动再试',
      fetchedAt: Date.now(),
    };
  }
  const dailyData = envelopeData(parseJson(payload.dailyText));
  const rankData = envelopeData(parseJson(payload.rankText));
  const rankObj =
    rankData && typeof rankData === 'object' ? (rankData as { user?: LdCreditMyRank }) : null;
  const snap: LdCreditSnapshot = {
    loggedIn: true,
    user,
    dailyStats: Array.isArray(dailyData) ? (dailyData as LdCreditDailyStat[]) : [],
    myRank: rankObj?.user ?? null,
    gamificationScore,
    fetchedAt: Date.now(),
  };
  cachedCredit = { data: snap, ts: Date.now() };
  return snap;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function envelopeData(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const data = (raw as { data?: unknown }).data;
  return data !== undefined ? data : raw;
}

export async function apiCreditTransfer(opts: {
  recipientId: string;
  recipientUsername: string;
  amount: string;
  payKey: string;
  remark?: string;
}): Promise<void> {
  const res = await creditJson<unknown>('/api/v1/payment/transfer', 'POST', {
    recipient_id: String(opts.recipientId),
    recipient_username: opts.recipientUsername.trim(),
    amount: opts.amount.trim(),
    pay_key: opts.payKey.trim(),
    remark: (opts.remark || '').trim(),
  });
  if (res.status < 200 || res.status >= 300 || res.errorMsg) {
    throw new Error(res.errorMsg || `转账失败 (HTTP ${res.status})`);
  }
  cachedCredit = null;
}

// ── LINUX DO Connect (https://connect.linux.do) ──────────────────────────────
let cachedConnect: { data: LdConnectTrustProgress; ts: number } | null = null;

function parsePairNums(text: string): { cur: number; max: number; curStr: string; maxStr: string } {
  const parts = text.split('/').map((s) => s.trim());
  const curStr = parts[0] || '0';
  const maxStr = parts[1] || '0';
  const cur = parseFloat(curStr.replace(/[^0-9.-]/g, '')) || 0;
  const max = parseFloat(maxStr.replace(/[^0-9.-]/g, '')) || 0;
  return { cur, max, curStr, maxStr };
}

export async function fetchConnectTrustProgress(
  force = false,
  signal?: AbortSignal
): Promise<LdConnectTrustProgress> {
  if (force) cachedConnect = null;
  if (!force && cachedConnect && Date.now() - cachedConnect.ts < 60_000) {
    return cachedConnect.data;
  }

  let res;
  try {
    const url = force ? `https://connect.linux.do/?_t=${Date.now()}` : 'https://connect.linux.do/';
    res = await requestText(url, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        Referer: 'https://connect.linux.do/',
        'Cache-Control': 'no-cache, no-store',
      },
      signal,
      transport: 'gm',
      nocache: true,
      omitXhrHeader: true,
      timeoutMs: 15_000,
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    return {
      loggedIn: false,
      title: 'LINUX DO Connect',
      subtitle: err instanceof Error ? err.message : '暂时无法连接 connect.linux.do',
      achieved: false,
      badgeText: '连接失败',
      summaryNote: '',
      activityRings: [],
      engagementBars: [],
      complianceQuotas: [],
      complianceVetos: [],
      fetchedAt: Date.now(),
    };
  }

  const html = res.text || '';
  if (
    res.status === 401 ||
    res.status === 403 ||
    res.finalUrl?.includes('/login') ||
    html.includes('Just a moment')
  ) {
    return {
      loggedIn: false,
      title: 'LINUX DO Connect',
      subtitle: '请先访问 connect.linux.do 完成登录授权',
      achieved: false,
      badgeText: '未登录',
      summaryNote: '',
      activityRings: [],
      engagementBars: [],
      complianceQuotas: [],
      complianceVetos: [],
      fetchedAt: Date.now(),
    };
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const title = doc.querySelector('.card-title')?.textContent?.trim() || '社区信任级别要求';
  const badgeEl = doc.querySelector('.card-header .badge');
  const badgeText = badgeEl?.textContent?.trim() || '';
  const achieved = Boolean(
    badgeEl?.classList.contains('badge-success') ||
      badgeText.includes('已达到') ||
      badgeText.includes('符合')
  );
  const subtitle = doc.querySelector('.card-subtitle')?.textContent?.trim() || '';

  // 1. Activity rings (.tl3-ring)
  const activityRings: LdConnectMetric[] = [];
  doc.querySelectorAll('.tl3-ring').forEach((el) => {
    const circle = el.querySelector('.tl3-ring-circle');
    const curStr = el.querySelector('.tl3-ring-current')?.textContent?.trim() || '0';
    const targetRaw = el.querySelector('.tl3-ring-target')?.textContent?.trim() || '/ 0';
    const maxStr = targetRaw.replace(/^\//, '').trim();
    const label = el.querySelector('.tl3-ring-label')?.textContent?.trim() || '';
    if (!label) return;
    activityRings.push({
      label,
      current: parseFloat(curStr.replace(/[^0-9.-]/g, '')) || 0,
      target: parseFloat(maxStr.replace(/[^0-9.-]/g, '')) || 0,
      currentText: curStr,
      targetText: maxStr,
      met: Boolean(circle?.classList.contains('met')),
    });
  });

  // 2. Engagement bars (.tl3-bar-item)
  const engagementBars: LdConnectMetric[] = [];
  doc.querySelectorAll('.tl3-bar-item').forEach((el) => {
    const label = el.querySelector('.tl3-bar-label')?.textContent?.trim() || '';
    const numsEl = el.querySelector('.tl3-bar-nums');
    const { cur, max, curStr, maxStr } = parsePairNums(numsEl?.textContent?.trim() || '0/0');
    if (!label) return;
    engagementBars.push({
      label,
      current: cur,
      target: max,
      currentText: curStr,
      targetText: maxStr,
      met: Boolean(numsEl?.classList.contains('met')),
    });
  });

  // 3. Compliance quotas (.tl3-quota-card)
  const complianceQuotas: LdConnectMetric[] = [];
  doc.querySelectorAll('.tl3-quota-card').forEach((el) => {
    const label = el.querySelector('.tl3-quota-label')?.textContent?.trim() || '';
    const { cur, max, curStr, maxStr } = parsePairNums(
      el.querySelector('.tl3-quota-nums')?.textContent?.trim() || '0 / 0'
    );
    if (!label) return;
    complianceQuotas.push({
      label,
      current: cur,
      target: max,
      currentText: curStr,
      targetText: maxStr,
      met: el.classList.contains('met'),
    });
  });

  // 4. Compliance veto cards (.tl3-veto-item)
  const complianceVetos: Array<{ label: string; desc: string; value: string; met: boolean }> = [];
  doc.querySelectorAll('.tl3-veto-item').forEach((el) => {
    const front = el.querySelector('.tl3-veto-front') || el;
    const label = front.querySelector('.tl3-veto-label')?.textContent?.trim() || '';
    const desc = front.querySelector('.tl3-veto-desc')?.textContent?.trim() || '';
    const value = front.querySelector('.tl3-veto-value')?.textContent?.trim() || '0';
    if (!label) return;
    complianceVetos.push({
      label,
      desc,
      value,
      met: el.classList.contains('met'),
    });
  });

  // Fallback for table-based Trust Level views (e.g. TL0/TL1)
  if (activityRings.length === 0 && engagementBars.length === 0) {
    doc.querySelectorAll('table tbody tr').forEach((tr) => {
      const tds = Array.from(tr.querySelectorAll('td')).map((td) => td.textContent?.trim() || '');
      if (tds.length >= 3) {
        const cur = parseFloat(tds[1].replace(/[^0-9.-]/g, '')) || 0;
        const target = parseFloat(tds[2].replace(/[^0-9.-]/g, '')) || 0;
        const met = tr.classList.contains('text-green-600') || tds[1].includes('✓') || cur >= target;
        engagementBars.push({
          label: tds[0],
          current: cur,
          target,
          currentText: tds[1],
          targetText: tds[2],
          met,
        });
      }
    });
  }

  // Extract footer conclusion text if present
  const summaryNote =
    Array.from(doc.querySelectorAll('.card p, .tl3-result, .tl3-note'))
      .map((el) => el.textContent?.trim() || '')
      .filter((t) => t && t !== subtitle)
      .slice(-2)
      .join(' ') || '';

  const hasData =
    activityRings.length > 0 ||
    engagementBars.length > 0 ||
    complianceQuotas.length > 0 ||
    complianceVetos.length > 0;

  const progress: LdConnectTrustProgress = {
    loggedIn: hasData,
    title,
    subtitle,
    achieved,
    badgeText: badgeText || (achieved ? '已达到' : '未达到'),
    summaryNote,
    activityRings,
    engagementBars,
    complianceQuotas,
    complianceVetos,
    fetchedAt: Date.now(),
  };

  cachedConnect = { data: progress, ts: Date.now() };
  return progress;
}
