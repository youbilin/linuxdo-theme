import type {
  LdConnectMetric,
  LdConnectTrustProgress,
  LdCreditDailyStat,
  LdCreditMyRank,
  LdCreditSnapshot,
  LdCreditUserInfo,
} from '../types/discourse';
import { fetchUserProfile } from './discourse-api';

interface GmXhrResponse {
  status: number;
  responseText: string;
  finalUrl?: string;
}

declare function GM_xmlhttpRequest(details: {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
  withCredentials?: boolean;
  anonymous?: boolean;
  onload?: (res: GmXhrResponse) => void;
  onerror?: () => void;
  ontimeout?: () => void;
}): void;

function gmRequest(opts: {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeout?: number;
}): Promise<GmXhrResponse> {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      reject(new Error('当前运行环境缺少 GM_xmlhttpRequest 跨域权限'));
      return;
    }
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      ...(opts.headers || {}),
    };
    let data: string | undefined;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      data = JSON.stringify(opts.body);
    }
    GM_xmlhttpRequest({
      method: opts.method,
      url: opts.url,
      headers,
      data,
      timeout: opts.timeout ?? 15_000,
      withCredentials: true,
      anonymous: false,
      onload: (res) => resolve(res),
      onerror: () => reject(new Error('跨站请求失败，请检查网络或油猴跨域权限')),
      ontimeout: () => reject(new Error('请求超时，请稍后重试')),
    });
  });
}

// ── LINUX DO Credit (https://credit.linux.do) ────────────────────────────────
const CREDIT_BASE = 'https://credit.linux.do';

interface CreditEnvelope<T> {
  data: T | null;
  error_msg?: string;
}

async function creditJson<T>(
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown
): Promise<{ status: number; data: T | null; errorMsg: string }> {
  const res = await gmRequest({
    method,
    url: `${CREDIT_BASE}${path}`,
    headers: { Accept: 'application/json' },
    body,
  });
  let parsed: CreditEnvelope<T> = { data: null, error_msg: '' };
  try {
    parsed = JSON.parse(res.responseText) as CreditEnvelope<T>;
  } catch {
    if (res.status === 403 || res.responseText.includes('Just a moment')) {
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
  force = false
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
    creditJson<LdCreditUserInfo>('/api/v1/oauth/user-info', 'GET'),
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
    cachedCredit = { data: snap, ts: Date.now() };
    return snap;
  }

  const [dailyRes, rankRes] = await Promise.all([
    creditJson<LdCreditDailyStat[]>('/api/v1/dashboard/stats/daily?days=7', 'GET').catch(() => ({
      status: 500,
      data: [] as LdCreditDailyStat[],
      errorMsg: '',
    })),
    creditJson<{ user?: LdCreditMyRank }>('/api/v1/leaderboard/me', 'GET').catch(() => ({
      status: 500,
      data: null,
      errorMsg: '',
    })),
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

export async function fetchConnectTrustProgress(force = false): Promise<LdConnectTrustProgress> {
  if (!force && cachedConnect && Date.now() - cachedConnect.ts < 60_000) {
    return cachedConnect.data;
  }

  const res = await gmRequest({
    method: 'GET',
    url: 'https://connect.linux.do/',
    headers: { Accept: 'text/html,application/xhtml+xml' },
  });

  const html = res.responseText || '';
  if (
    res.status === 401 ||
    res.status === 403 ||
    res.finalUrl?.includes('/login') ||
    html.includes('Just a moment')
  ) {
    const unauth: LdConnectTrustProgress = {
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
    cachedConnect = { data: unauth, ts: Date.now() };
    return unauth;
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
