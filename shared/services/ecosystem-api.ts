import type {
  LdConnectMetric,
  LdConnectTrustProgress,
  LdCreditDailyStat,
  LdCreditMyRank,
  LdCreditSnapshot,
  LdCreditUserInfo,
} from '../types/discourse';
import { fetchUserProfile } from './discourse-api';

import { isAbortError, requestText } from './http';

// ── LINUX DO Credit (https://credit.linux.do) ────────────────────────────────
const CREDIT_BASE = 'https://credit.linux.do';

interface CreditEnvelope<T> {
  data: T | null;
  error_msg?: string;
}

async function creditJson<T>(
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown,
  signal?: AbortSignal
): Promise<{ status: number; data: T | null; errorMsg: string }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await requestText(`${CREDIT_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
      transport: 'gm',
      timeoutMs: 15_000,
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    return {
      status: 0,
      data: null,
      errorMsg: err instanceof Error ? err.message : '无法连接 credit.linux.do',
    };
  }

  let parsed: CreditEnvelope<T> = { data: null, error_msg: '' };
  try {
    parsed = JSON.parse(res.text) as CreditEnvelope<T>;
  } catch {
    if (res.status === 403 || res.text.includes('Just a moment')) {
      return {
        status: res.status,
        data: null,
        errorMsg: '请先在新标签页访问 credit.linux.do 完成验证与登录',
      };
    }
  }
  return {
    status: res.status,
    data: parsed.data ?? null,
    errorMsg: parsed.error_msg || (res.status >= 400 ? `HTTP ${res.status}` : ''),
  };
}

let cachedCredit: { data: LdCreditSnapshot; ts: number } | null = null;

export async function fetchCreditSnapshot(
  username?: string,
  force = false,
  signal?: AbortSignal
): Promise<LdCreditSnapshot> {
  if (!force && cachedCredit && Date.now() - cachedCredit.ts < 30_000) {
    return cachedCredit.data;
  }

  // Always fetch Discourse gamification_score (Leaderboard 点数) in parallel
  const gamificationPromise = username
    ? fetchUserProfile(username)
        .then((p) => (typeof p.gamification_score === 'number' ? p.gamification_score : null))
        .catch(() => null)
    : Promise.resolve(null);

  const [userRes, gamificationScore] = await Promise.all([
    creditJson<LdCreditUserInfo>('/api/v1/oauth/user-info', 'GET', undefined, signal),
    gamificationPromise,
  ]);

  if (userRes.status === 401 || !userRes.data) {
    const snap: LdCreditSnapshot = {
      loggedIn: false,
      user: null,
      dailyStats: [],
      myRank: null,
      gamificationScore,
      errorMsg: userRes.errorMsg || '未登录 LINUX DO Credit',
      fetchedAt: Date.now(),
    };
    // Never pin transient network errors or unauth states in cache; allow immediate retry.
    return snap;
  }

  const [dailyRes, rankRes] = await Promise.all([
    creditJson<LdCreditDailyStat[]>('/api/v1/dashboard/stats/daily?days=7', 'GET', undefined, signal).catch((err) => {
      if (isAbortError(err)) throw err;
      return {
        status: 500,
        data: [] as LdCreditDailyStat[],
        errorMsg: '',
      };
    }),
    creditJson<{ user?: LdCreditMyRank }>('/api/v1/leaderboard/me', 'GET', undefined, signal).catch((err) => {
      if (isAbortError(err)) throw err;
      return {
        status: 500,
        data: null,
        errorMsg: '',
      };
    }),
  ]);

  const snap: LdCreditSnapshot = {
    loggedIn: true,
    user: userRes.data,
    dailyStats: Array.isArray(dailyRes.data) ? dailyRes.data : [],
    myRank: rankRes.data?.user ?? null,
    gamificationScore,
    fetchedAt: Date.now(),
  };
  cachedCredit = { data: snap, ts: Date.now() };
  return snap;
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
  if (!force && cachedConnect && Date.now() - cachedConnect.ts < 60_000) {
    return cachedConnect.data;
  }

  let res;
  try {
    res = await requestText('https://connect.linux.do/', {
      headers: { Accept: 'text/html,application/xhtml+xml' },
      signal,
      transport: 'gm',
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
