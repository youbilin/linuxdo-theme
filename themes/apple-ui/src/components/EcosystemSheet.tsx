import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type {
  LdConnectTrustProgress,
  LdCreditSnapshot,
  LdCurrentUser,
  LdUserProfile,
} from '@ld-shared/types/discourse';
import {
  closeCreditBridge,
  openCreditBridge,
  waitForCreditBridge,
  type CreditBridgePayload,
} from '@ld-shared/services/credit-session';
import {
  apiCreditTransfer,
  fetchConnectTrustProgress,
  fetchCreditSnapshot,
  snapshotFromCreditBridge,
} from '@ld-shared/services/ecosystem-api';
import { fetchUserProfile, isAbortError } from '@ld-shared/services/discourse-api';
import { resolveAvatarUrl } from '@ld-shared/utils/format';
import {
  IconAward,
  IconCheck,
  IconClose,
  IconCoins,
  IconExternal,
  IconRefresh,
  IconSend,
} from './Icons';

export type EcosystemTab = 'credit' | 'connect';

interface EcosystemSheetProps {
  initialTab: EcosystemTab;
  initialTransferUsername?: string | null;
  user: LdCurrentUser | null;
  onClose: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

function fmtMoney(val?: string | number | null): string {
  const num = typeof val === 'number' ? val : parseFloat(String(val ?? '0'));
  if (!Number.isFinite(num)) return '0.00';
  return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPayLevel(lv?: number): string {
  if (lv === 3) return '黑金';
  if (lv === 2) return '白金';
  if (lv === 1) return '黄金';
  return '普通';
}

export function EcosystemSheet({
  initialTab,
  initialTransferUsername,
  user,
  onClose,
  onToast,
}: EcosystemSheetProps) {
  const [tab, setTab] = useState<EcosystemTab>(initialTab);

  // Credit state
  const [credit, setCredit] = useState<LdCreditSnapshot | null>(null);
  const [creditLoading, setCreditLoading] = useState(false);

  // Connect state
  const [connect, setConnect] = useState<LdConnectTrustProgress | null>(null);
  const [connectLoading, setConnectLoading] = useState(false);

  // Transfer form state
  const [recipientInput, setRecipientInput] = useState(initialTransferUsername || '');
  const [resolvedRecipient, setResolvedRecipient] = useState<LdUserProfile | null>(null);
  const [resolvingUser, setResolvingUser] = useState(false);
  const [recipientErr, setRecipientErr] = useState('');
  const [amount, setAmount] = useState('');
  const [payKey, setPayKey] = useState('');
  const [remark, setRemark] = useState('');
  const [transferring, setTransferring] = useState(false);
  const creditAbortRef = useRef<AbortController | null>(null);
  const connectAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
      creditAbortRef.current?.abort();
      connectAbortRef.current?.abort();
    },
    []
  );

  const loadCredit = useCallback(
    async (force = false, notify = false, bridge?: Promise<CreditBridgePayload | null>) => {
      creditAbortRef.current?.abort();
      const ctrl = new AbortController();
      creditAbortRef.current = ctrl;
      setCreditLoading(true);
      try {
        const snap = await fetchCreditSnapshot(user?.username, force, ctrl.signal);
        if (ctrl.signal.aborted || !mountedRef.current) return;
        if (snap.loggedIn) {
          closeCreditBridge();
          setCredit(snap);
          if (notify) onToast('已同步 LINUX DO Credit 最新状态', 'success');
          return;
        }
        if (snap.challenged && bridge) {
          setCredit({ ...snap, errorMsg: '正在 Credit 页面同步登录状态…' });
          const payload = await bridge;
          if (ctrl.signal.aborted || !mountedRef.current) return;
          if (payload) {
            const bridged = snapshotFromCreditBridge(payload, snap.gamificationScore);
            setCredit(bridged);
            if (bridged.loggedIn) {
              closeCreditBridge();
              if (notify) onToast('已通过 Credit 页面同步登录状态', 'success');
            } else if (notify) {
              onToast(bridged.errorMsg || '尚未检测到 Credit 登录状态', 'warning');
            }
            return;
          }
        }
        setCredit(snap);
        if (notify) onToast(snap.errorMsg || '尚未检测到 Credit 登录状态', 'warning');
      } catch (err) {
        if (!ctrl.signal.aborted && !isAbortError(err)) {
          onToast(err instanceof Error ? err.message : '加载 LDC 积分失败', 'error');
        }
      } finally {
        if (!ctrl.signal.aborted && mountedRef.current) setCreditLoading(false);
      }
    },
    [user?.username, onToast]
  );

  const syncCreditFromPage = useCallback(() => {
    const pending = waitForCreditBridge(90_000);
    const popup = openCreditBridge();
    if (!popup) {
      onToast('浏览器拦截了 Credit 窗口，请允许本站弹窗后重试', 'warning');
      return;
    }
    void loadCredit(true, true, pending);
  }, [loadCredit, onToast]);

  const loadConnect = useCallback(
    async (force = false, notify = false) => {
      connectAbortRef.current?.abort();
      const ctrl = new AbortController();
      connectAbortRef.current = ctrl;
      setConnectLoading(true);
      try {
        const data = await fetchConnectTrustProgress(force, ctrl.signal);
        if (!ctrl.signal.aborted && mountedRef.current) {
          setConnect(data);
          if (notify) {
            if (data.loggedIn) onToast('已刷新社区等级进度', 'success');
            else onToast(data.subtitle || '尚未检测到 Connect 登录状态', 'warning');
          }
        }
      } catch (err) {
        if (!ctrl.signal.aborted && !isAbortError(err)) {
          onToast(err instanceof Error ? err.message : '加载社区等级进度失败', 'error');
        }
      } finally {
        if (!ctrl.signal.aborted && mountedRef.current) setConnectLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (tab === 'credit' && !credit) {
      void loadCredit();
    } else if (tab === 'connect' && !connect) {
      void loadConnect();
    }
  }, [tab, credit, connect, loadCredit, loadConnect]);

  // Auto-refresh login state when the user returns from credit.linux.do / connect.linux.do.
  const creditLoggedInRef = useRef(Boolean(credit?.loggedIn));
  creditLoggedInRef.current = Boolean(credit?.loggedIn);
  const creditChallengedRef = useRef(Boolean(credit?.challenged));
  creditChallengedRef.current = Boolean(credit?.challenged);
  const connectLoggedInRef = useRef(Boolean(connect?.loggedIn));
  connectLoggedInRef.current = Boolean(connect?.loggedIn);
  const lastAutoRefreshRef = useRef(0);

  useEffect(() => {
    const maybeAutoRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastAutoRefreshRef.current < 2_000) return;
      if (tab === 'credit' && !creditLoggedInRef.current && !creditChallengedRef.current) {
        lastAutoRefreshRef.current = now;
        void loadCredit(true, false);
      } else if (tab === 'connect' && !connectLoggedInRef.current) {
        lastAutoRefreshRef.current = now;
        void loadConnect(true, false);
      }
    };
    document.addEventListener('visibilitychange', maybeAutoRefresh);
    window.addEventListener('focus', maybeAutoRefresh);
    return () => {
      document.removeEventListener('visibilitychange', maybeAutoRefresh);
      window.removeEventListener('focus', maybeAutoRefresh);
    };
  }, [tab, loadCredit, loadConnect]);

  const resolveRecipientUser = useCallback(async (rawName: string) => {
    const clean = rawName.replace(/^@/, '').trim();
    if (!clean) {
      setResolvedRecipient(null);
      setRecipientErr('');
      return null;
    }
    setResolvingUser(true);
    setRecipientErr('');
    try {
      const p = await fetchUserProfile(clean);
      if (!p.id) throw new Error('未找到该用户');
      if (mountedRef.current) setResolvedRecipient(p);
      return p;
    } catch {
      if (mountedRef.current) {
        setResolvedRecipient(null);
        setRecipientErr(`未找到用户 @${clean}`);
      }
      return null;
    } finally {
      if (mountedRef.current) setResolvingUser(false);
    }
  }, []);

  useEffect(() => {
    if (initialTransferUsername) {
      void resolveRecipientUser(initialTransferUsername);
    }
  }, [initialTransferUsername, resolveRecipientUser]);

  const handleTransfer = async () => {
    if (transferring) return;
    const cleanName = recipientInput.replace(/^@/, '').trim();
    if (!cleanName) {
      onToast('请填写收款人用户名', 'warning');
      return;
    }
    const amtNum = parseFloat(amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      onToast('请输入大于 0 的转账金额', 'warning');
      return;
    }
    if (!payKey.trim() || payKey.trim().length > 6) {
      onToast('请输入 6 位以内的支付密码', 'warning');
      return;
    }

    let target = resolvedRecipient;
    if (!target || target.username.toLowerCase() !== cleanName.toLowerCase()) {
      target = await resolveRecipientUser(cleanName);
    }
    if (!target || !target.id) {
      onToast('收款人验证失败，请检查用户名', 'error');
      return;
    }
    if (user && target.username.toLowerCase() === user.username.toLowerCase()) {
      onToast('不能给自己转账', 'warning');
      return;
    }

    setTransferring(true);
    try {
      await apiCreditTransfer({
        recipientId: String(target.id),
        recipientUsername: target.username,
        amount: amtNum.toFixed(2),
        payKey: payKey.trim(),
        remark: remark.trim(),
      });
      onToast(`已成功向 @${target.username} 转账 ${amtNum.toFixed(2)} LDC`, 'success');
      if (mountedRef.current) {
        setAmount('');
        setPayKey('');
        setRemark('');
        void loadCredit(true);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '转账失败', 'error');
    } finally {
      if (mountedRef.current) setTransferring(false);
    }
  };

  // Compute 7-day income & expense totals + chart max
  const statsSummary = useMemo(() => {
    const list = credit?.dailyStats || [];
    let income7d = 0;
    let expense7d = 0;
    let maxBar = 1;
    for (const d of list) {
      const inc = parseFloat(d.income) || 0;
      const exp = parseFloat(d.expense) || 0;
      income7d += inc;
      expense7d += exp;
      if (inc > maxBar) maxBar = inc;
      if (exp > maxBar) maxBar = exp;
    }
    const totalIncome = parseFloat(credit?.user?.total_receive || '0') || 0;
    const totalExpense =
      (parseFloat(credit?.user?.total_payment || '0') || 0) +
      (parseFloat(credit?.user?.total_transfer || '0') || 0);
    return {
      list: [...list].reverse(),
      income7d,
      expense7d,
      totalIncome,
      totalExpense,
      maxBar,
    };
  }, [credit]);

  const isLoading = tab === 'credit' ? creditLoading : connectLoading;
  const externalUrl = tab === 'credit' ? 'https://credit.linux.do/home' : 'https://connect.linux.do/';

  const panelRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: '.ld-apple-icon-btn' });

  return (
    <div class="ld-apple-sheet-layer is-open">
      <div class="ld-apple-sheet-scrim" onClick={onClose} />
      <div ref={panelRef} class="ld-apple-sheet-panel is-medium" role="dialog" aria-modal="true" aria-label="LINUX DO 社区生态">
        <div class="ld-apple-sheet-header">
          <div class="ld-apple-sheet-header-left">
            <button type="button" class="ld-apple-icon-btn" onClick={onClose} aria-label="关闭">
              <IconClose size={17} />
            </button>
            <div class="ld-apple-seg-inline" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'credit'}
                class={`ld-apple-seg-inline-btn ${tab === 'credit' ? 'is-active' : ''}`}
                onClick={() => setTab('credit')}
              >
                <IconCoins size={13} />
                LDC 积分
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'connect'}
                class={`ld-apple-seg-inline-btn ${tab === 'connect' ? 'is-active' : ''}`}
                onClick={() => setTab('connect')}
              >
                <IconAward size={13} />
                社区等级
              </button>
            </div>
          </div>

          <div class="ld-apple-sheet-header-right">
            <button
              type="button"
              class={`ld-apple-icon-btn ${isLoading ? 'is-spinning' : ''}`}
              disabled={isLoading}
              onClick={() =>
                tab === 'credit'
                  ? credit?.challenged
                    ? syncCreditFromPage()
                    : void loadCredit(true, true)
                  : void loadConnect(true, true)
              }
              title="刷新数据"
            >
              <IconRefresh size={15} />
            </button>
            <a
              class="ld-apple-icon-btn"
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="在新标签页打开原站"
            >
              <IconExternal size={15} />
            </a>
          </div>
        </div>

        <div class="ld-apple-sheet-scroll" style={{ padding: '18px 22px 32px' }}>
          {/* ── TAB 1: LDC CREDIT ──────────────────────────────────────── */}
          {tab === 'credit' && (
            <div class="ld-apple-eco-stack">
              {creditLoading && !credit ? (
                <>
                  <div class="ld-apple-skel" style={{ height: '108px', borderRadius: '16px' }} />
                  <div class="ld-apple-skel" style={{ height: '130px', borderRadius: '16px' }} />
                  <div class="ld-apple-skel" style={{ height: '210px', borderRadius: '16px' }} />
                </>
              ) : credit && !credit.loggedIn ? (
                <>
                  {credit.gamificationScore !== null && (
                    <div class="ld-apple-eco-card">
                      <div class="ld-apple-eco-card-label">Leaderboard 点数</div>
                      <div class="ld-apple-eco-hero-val ld-apple-num">
                        {credit.gamificationScore.toLocaleString('en-US')}
                      </div>
                      <div class="ld-apple-eco-sub">来自 LINUX DO 社区声望排行榜</div>
                    </div>
                  )}

                  <div class="ld-apple-eco-card ld-apple-empty" style={{ padding: '32px 20px' }}>
                    <IconCoins size={28} />
                    <strong style={{ fontSize: '15px', color: 'var(--ld-text-primary)' }}>
                      暂未获取到 LINUX DO Credit 登录态
                    </strong>
                    <div style={{ fontSize: '13px', maxWidth: '390px', lineHeight: 1.6 }}>
                      {credit.errorMsg || '请先前往 credit.linux.do/home 完成登录或 Cloudflare 验证，切回本页后会自动刷新（也可手动点击刷新）。'}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <a
                        class="ld-apple-btn ld-apple-btn-primary"
                        href="https://credit.linux.do/home"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        打开 Credit（验证/登录）
                        <IconExternal size={13} />
                      </a>
                      <button
                        type="button"
                        class="ld-apple-btn ld-apple-btn-secondary"
                        disabled={creditLoading}
                        onClick={() => (credit.challenged ? syncCreditFromPage() : void loadCredit(true, true))}
                      >
                        {creditLoading
                          ? '正在刷新…'
                          : credit.challenged
                            ? '在 Credit 页面同步'
                            : '已完成，立即刷新'}
                      </button>
                    </div>
                  </div>
                </>
              ) : credit?.user ? (
                <>
                  {/* Top 3 KPI Cards */}
                  <div class="ld-apple-eco-kpi-grid">
                    <div class="ld-apple-eco-card">
                      <div class="ld-apple-eco-card-label">当前余额</div>
                      <div class="ld-apple-eco-hero-val ld-apple-num" style={{ color: 'var(--ld-accent)' }}>
                        {fmtMoney(credit.user.available_balance)}
                        <span class="ld-apple-eco-unit">LDC</span>
                      </div>
                      <div class="ld-apple-eco-sub">
                        {parseFloat(credit.user.pending_balance) > 0
                          ? `未来在途 ${fmtMoney(credit.user.pending_balance)} LDC`
                          : `支付等级 · ${fmtPayLevel(credit.user.pay_level)}`}
                      </div>
                    </div>

                    <div class="ld-apple-eco-card">
                      <div class="ld-apple-eco-card-label">今日剩余额度</div>
                      <div class="ld-apple-eco-hero-val ld-apple-num">
                        {parseFloat(credit.user.remain_quota) < 0 ? (
                          '无限制'
                        ) : (
                          <>
                            {fmtMoney(credit.user.remain_quota)}
                            <span class="ld-apple-eco-unit">LDC</span>
                          </>
                        )}
                      </div>
                      <div class="ld-apple-eco-sub">
                        {credit.user.daily_limit && credit.user.daily_limit > 0
                          ? `每日上限 ${credit.user.daily_limit} LDC`
                          : '每日 0 点自动重置'}
                      </div>
                    </div>

                    <div class="ld-apple-eco-card">
                      <div class="ld-apple-eco-card-label">Leaderboard 点数</div>
                      <div class="ld-apple-eco-hero-val ld-apple-num">
                        {credit.gamificationScore !== null
                          ? credit.gamificationScore.toLocaleString('en-US')
                          : fmtMoney(credit.user.community_balance)}
                      </div>
                      <div class="ld-apple-eco-sub">
                        {credit.myRank?.rank
                          ? `LDC 榜单第 #${credit.myRank.rank} 名`
                          : `社区基准 ${fmtMoney(credit.user.community_balance)}`}
                      </div>
                    </div>
                  </div>

                  {/* Income & Expense Statistics */}
                  <div class="ld-apple-eco-card">
                    <div class="ld-apple-eco-section-head">
                      <strong>收支统计</strong>
                      <span class="ld-apple-eco-sub">累计 + 近 7 日趋势</span>
                    </div>

                    <div class="ld-apple-eco-stat-split">
                      <div class="ld-apple-eco-stat-box is-income">
                        <span class="ld-apple-eco-card-label">收入统计</span>
                        <strong class="ld-apple-num">+{fmtMoney(statsSummary.totalIncome)} LDC</strong>
                        <span class="ld-apple-eco-sub ld-apple-num">
                          近 7 日 +{fmtMoney(statsSummary.income7d)} LDC
                        </span>
                      </div>

                      <div class="ld-apple-eco-stat-box is-expense">
                        <span class="ld-apple-eco-card-label">支出统计</span>
                        <strong class="ld-apple-num">-{fmtMoney(statsSummary.totalExpense)} LDC</strong>
                        <span class="ld-apple-eco-sub ld-apple-num">
                          近 7 日 -{fmtMoney(statsSummary.expense7d)} LDC
                        </span>
                      </div>
                    </div>

                    {statsSummary.list.length > 0 && (
                      <div class="ld-apple-eco-chart">
                        {statsSummary.list.map((d) => {
                          const inc = parseFloat(d.income) || 0;
                          const exp = parseFloat(d.expense) || 0;
                          const incPct = Math.round((inc / statsSummary.maxBar) * 100);
                          const expPct = Math.round((exp / statsSummary.maxBar) * 100);
                          return (
                            <div key={d.date} class="ld-apple-eco-chart-row">
                              <span class="ld-apple-eco-chart-date ld-apple-num">{d.date.slice(5)}</span>
                              <div class="ld-apple-eco-chart-bars">
                                <div class="ld-apple-eco-bar-track">
                                  <div
                                    class="ld-apple-eco-bar-fill is-income"
                                    style={{ width: `${inc > 0 ? Math.max(4, incPct) : 0}%` }}
                                  />
                                </div>
                                <div class="ld-apple-eco-bar-track">
                                  <div
                                    class="ld-apple-eco-bar-fill is-expense"
                                    style={{ width: `${exp > 0 ? Math.max(4, expPct) : 0}%` }}
                                  />
                                </div>
                              </div>
                              <span class="ld-apple-eco-chart-nums ld-apple-num">
                                <span style={{ color: 'var(--ld-green)' }}>+{fmtMoney(inc)}</span>
                                {' / '}
                                <span style={{ color: 'var(--ld-danger)' }}>-{fmtMoney(exp)}</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* LDC Transfer Card */}
                  <div class="ld-apple-eco-card">
                    <div class="ld-apple-eco-section-head">
                      <strong>LDC 快捷转账</strong>
                      <span class="ld-apple-eco-sub">实时校验收款人 UID · 直接调用官方转账接口</span>
                    </div>

                    {!credit.user.is_pay_key && (
                      <div class="ld-apple-eco-warn">
                        当前尚未设置支付密码，请先前往{' '}
                        <a
                          href="https://credit.linux.do/settings"
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: 'var(--ld-accent)', textDecoration: 'underline' }}
                        >
                          credit.linux.do 设置 6 位支付密码
                        </a>
                        。
                      </div>
                    )}

                    <div class="ld-apple-eco-form">
                      <div class="ld-apple-eco-field">
                        <label>收款人用户名</label>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <input
                            class="ld-apple-input"
                            style={{ flex: 1 }}
                            placeholder="输入对方用户名（如 neo）"
                            value={recipientInput}
                            onInput={(e) => {
                              setRecipientInput((e.target as HTMLInputElement).value);
                              setRecipientErr('');
                            }}
                            onBlur={() => void resolveRecipientUser(recipientInput)}
                          />
                          <button
                            type="button"
                            class="ld-apple-btn ld-apple-btn-secondary"
                            disabled={resolvingUser || !recipientInput.trim()}
                            onClick={() => void resolveRecipientUser(recipientInput)}
                          >
                            {resolvingUser ? '校验中…' : '校验'}
                          </button>
                        </div>

                        {resolvedRecipient && (
                          <div class="ld-apple-eco-recipient-pill">
                            <img
                              class="ld-apple-avatar"
                              src={resolveAvatarUrl(resolvedRecipient.avatar_template, 64)}
                              alt=""
                              width={22}
                              height={22}
                            />
                            <strong>{resolvedRecipient.name || resolvedRecipient.username}</strong>
                            <span>@{resolvedRecipient.username}</span>
                            <span class="ld-apple-num" style={{ marginLeft: 'auto', opacity: 0.75 }}>
                              UID {resolvedRecipient.id}
                            </span>
                          </div>
                        )}
                        {recipientErr && (
                          <div style={{ fontSize: '12px', color: 'var(--ld-danger)' }}>
                            {recipientErr}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div class="ld-apple-eco-field">
                          <label>转账金额 (LDC)</label>
                          <input
                            class="ld-apple-input ld-apple-num"
                            type="number"
                            min="0.01"
                            step="0.01"
                            placeholder="例如 10.00"
                            value={amount}
                            onInput={(e) => setAmount((e.target as HTMLInputElement).value)}
                          />
                        </div>

                        <div class="ld-apple-eco-field">
                          <label>支付密码 (6 位)</label>
                          <input
                            class="ld-apple-input"
                            type="password"
                            maxLength={6}
                            placeholder="输入 6 位支付密码"
                            value={payKey}
                            onInput={(e) => setPayKey((e.target as HTMLInputElement).value)}
                          />
                        </div>
                      </div>

                      <div class="ld-apple-eco-field">
                        <label>转账备注（可选）</label>
                        <input
                          class="ld-apple-input"
                          maxLength={100}
                          placeholder="例如：感谢大佬分享"
                          value={remark}
                          onInput={(e) => setRemark((e.target as HTMLInputElement).value)}
                        />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                        <button
                          type="button"
                          class="ld-apple-btn ld-apple-btn-primary"
                          disabled={transferring || !credit.user.is_pay_key}
                          onClick={() => void handleTransfer()}
                        >
                          <IconSend size={14} />
                          {transferring ? '正在转账…' : '确认转账'}
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* ── TAB 2: CONNECT TRUST LEVEL ─────────────────────────────── */}
          {tab === 'connect' && (
            <div class="ld-apple-eco-stack">
              {connectLoading && !connect ? (
                <>
                  <div class="ld-apple-skel" style={{ height: '90px', borderRadius: '16px' }} />
                  <div class="ld-apple-skel" style={{ height: '140px', borderRadius: '16px' }} />
                  <div class="ld-apple-skel" style={{ height: '200px', borderRadius: '16px' }} />
                </>
              ) : connect && !connect.loggedIn ? (
                <div class="ld-apple-eco-card ld-apple-empty" style={{ padding: '32px 20px' }}>
                  <IconAward size={28} />
                  <strong style={{ fontSize: '15px', color: 'var(--ld-text-primary)' }}>
                    尚未登录 LINUX DO Connect
                  </strong>
                  <div style={{ fontSize: '13px', maxWidth: '380px', lineHeight: 1.6 }}>
                    请先在新标签页访问 connect.linux.do 完成登录授权，再返回点击刷新即可查看实时升级进度。
                  </div>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                    <a
                      class="ld-apple-btn ld-apple-btn-primary"
                      href="https://connect.linux.do/"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      前往 Connect
                      <IconExternal size={13} />
                    </a>
                    <button
                      type="button"
                      class="ld-apple-btn ld-apple-btn-secondary"
                      disabled={connectLoading}
                      onClick={() => void loadConnect(true, true)}
                    >
                      {connectLoading ? '正在刷新…' : '刷新进度'}
                    </button>
                  </div>
                </div>
              ) : connect ? (
                <>
                  {/* Status Banner */}
                  <div class="ld-apple-eco-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                      <div>
                        <strong style={{ fontSize: '17px', display: 'block' }}>{connect.title}</strong>
                        <span class="ld-apple-eco-sub">{connect.subtitle}</span>
                      </div>
                      <span
                        class={`ld-apple-tl-badge ${connect.achieved ? 'is-high' : 'is-leader'}`}
                        style={{ height: '24px', padding: '0 10px', fontSize: '12px' }}
                      >
                        {connect.badgeText}
                      </span>
                    </div>
                  </div>

                  {/* Activity Rings */}
                  {connect.activityRings.length > 0 && (
                    <div class="ld-apple-eco-card">
                      <div class="ld-apple-eco-section-head">
                        <strong>活跃程度</strong>
                        <span class="ld-apple-eco-sub">核心阅读与访问指标</span>
                      </div>
                      <div class="ld-apple-ring-grid">
                        {connect.activityRings.map((item) => {
                          const ratio = item.target > 0 ? Math.min(1, item.current / item.target) : 1;
                          const r = 34;
                          const c = 2 * Math.PI * r;
                          const offset = c * (1 - ratio);
                          return (
                            <div key={item.label} class="ld-apple-ring-item">
                              <div class="ld-apple-ring-svg-wrap">
                                <svg width="84" height="84" viewBox="0 0 84 84">
                                  <circle
                                    cx="42"
                                    cy="42"
                                    r={r}
                                    fill="none"
                                    stroke="var(--ld-bg-seg-track)"
                                    stroke-width="6.5"
                                  />
                                  <circle
                                    cx="42"
                                    cy="42"
                                    r={r}
                                    fill="none"
                                    stroke={item.met ? 'var(--ld-green)' : 'var(--ld-accent)'}
                                    stroke-width="6.5"
                                    stroke-linecap="round"
                                    stroke-dasharray={c}
                                    stroke-dashoffset={offset}
                                    transform="rotate(-90 42 42)"
                                  />
                                </svg>
                                <div class="ld-apple-ring-center ld-apple-num">
                                  <strong>{item.currentText}</strong>
                                  <span>/ {item.targetText}</span>
                                </div>
                              </div>
                              <div class="ld-apple-ring-label">{item.label}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Engagement Progress Bars */}
                  {connect.engagementBars.length > 0 && (
                    <div class="ld-apple-eco-card">
                      <div class="ld-apple-eco-section-head">
                        <strong>互动参与</strong>
                        <span class="ld-apple-eco-sub">社区回复与点赞互动</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {connect.engagementBars.map((bar) => {
                          const pct =
                            bar.target > 0 ? Math.min(100, Math.round((bar.current / bar.target) * 100)) : 100;
                          return (
                            <div key={bar.label}>
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  fontSize: '13px',
                                  marginBottom: '5px',
                                }}
                              >
                                <span style={{ fontWeight: 500 }}>{bar.label}</span>
                                <span
                                  class="ld-apple-num"
                                  style={{
                                    fontWeight: 600,
                                    color: bar.met ? 'var(--ld-green)' : 'var(--ld-amber)',
                                  }}
                                >
                                  {bar.currentText} / {bar.targetText}
                                </span>
                              </div>
                              <div class="ld-apple-eco-bar-track" style={{ height: '7px' }}>
                                <div
                                  class={`ld-apple-eco-bar-fill ${bar.met ? 'is-income' : 'is-pending'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Compliance Quotas & Vetos */}
                  {(connect.complianceQuotas.length > 0 || connect.complianceVetos.length > 0) && (
                    <div class="ld-apple-eco-card">
                      <div class="ld-apple-eco-section-head">
                        <strong>合规记录</strong>
                        <span class="ld-apple-eco-sub">举报、禁言与封禁红线</span>
                      </div>
                      <div class="ld-apple-compliance-grid">
                        {connect.complianceQuotas.map((q) => (
                          <div key={q.label} class={`ld-apple-compliance-item ${q.met ? 'is-ok' : 'is-bad'}`}>
                            <div>
                              <div style={{ fontSize: '13px', fontWeight: 600 }}>{q.label}</div>
                              <div class="ld-apple-eco-sub">上限 {q.targetText}</div>
                            </div>
                            <strong class="ld-apple-num">{q.currentText} / {q.targetText}</strong>
                          </div>
                        ))}
                        {connect.complianceVetos.map((v) => (
                          <div key={v.label} class={`ld-apple-compliance-item ${v.met ? 'is-ok' : 'is-bad'}`}>
                            <div>
                              <div style={{ fontSize: '13px', fontWeight: 600 }}>{v.label}</div>
                              <div class="ld-apple-eco-sub">{v.desc}</div>
                            </div>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 650 }}>
                              {v.met && <IconCheck size={14} />}
                              <span class="ld-apple-num">{v.value}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {connect.summaryNote && (
                    <div
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--ld-text-tertiary)',
                        textAlign: 'center',
                        padding: '4px 8px',
                      }}
                    >
                      {connect.summaryNote}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
