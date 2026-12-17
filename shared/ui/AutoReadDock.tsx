/* ==========================================================================
   AutoReadDock — Compact Floating HUD for Cloudflare-Safe Auto-Reading
   - Works identically across all 6 standalone themes + 5 workplace hosts.
   - Styled via `[data-ld-autoread-*]` attributes in `shared/ui/dimensions.css`.
   ========================================================================== */

import { useEffect } from 'preact/hooks';
import type { AutoReadMode, AutoReadSpeed, AutoReadState } from '../hooks/useAutoReader';

const AUTO_READ_DOCK_CSS = `
[data-ld-autoread-dock='1']{position:fixed;left:16px;bottom:16px;z-index:1060;display:flex;flex-direction:column;gap:8px;min-width:280px;max-width:min(360px,calc(100vw - 32px));padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.96);color:#1d1d1f;border:1px solid rgba(0,0,0,.12);box-shadow:0 14px 36px rgba(0,0,0,.18);backdrop-filter:saturate(180%) blur(16px);font-size:12.5px;line-height:1.4}
[data-ld-theme-root][data-theme='dark'] [data-ld-autoread-dock='1'],html[data-ld-theme='dark'] [data-ld-autoread-dock='1']{background:rgba(26,27,32,.95);color:#f3f4f6;border-color:rgba(255,255,255,.15);box-shadow:0 16px 40px rgba(0,0,0,.45)}
[data-ld-autoread-pill='1']{position:fixed;left:16px;bottom:16px;z-index:1060;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(0,0,0,.12);background:rgba(255,255,255,.95);color:#1d1d1f;box-shadow:0 8px 24px rgba(0,0,0,.16);backdrop-filter:saturate(180%) blur(14px);font-size:12px;font-weight:600;cursor:pointer}
[data-ld-theme-root][data-theme='dark'] [data-ld-autoread-pill='1'],html[data-ld-theme='dark'] [data-ld-autoread-pill='1']{background:rgba(26,27,32,.95);color:#f3f4f6;border-color:rgba(255,255,255,.16);box-shadow:0 10px 28px rgba(0,0,0,.42)}
[data-ld-autoread-head='1']{display:flex;align-items:center;justify-content:space-between;gap:8px}
[data-ld-autoread-title='1']{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:13px}
[data-ld-autoread-dot='1']{width:8px;height:8px;border-radius:999px;background:#8e8e93;flex-shrink:0}
[data-ld-autoread-dot='1'][data-state='running']{background:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,.25)}
[data-ld-autoread-dot='1'][data-state='waiting-cf']{background:#f59e0b;box-shadow:0 0 0 3px rgba(245,158,11,.28)}
[data-ld-autoread-row='1']{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
[data-ld-autoread-seg='1']{display:inline-flex;border-radius:8px;padding:2px;background:rgba(128,128,128,.12);gap:2px}
[data-ld-autoread-seg-btn='1']{height:24px;padding:0 9px;border:none;border-radius:6px;background:transparent;color:inherit;font:500 12px/1 inherit;cursor:pointer;opacity:.78}
[data-ld-autoread-seg-btn='1'][data-active='1']{background:#0088cc;color:#fff;opacity:1}
[data-ld-autoread-btn='1']{height:28px;padding:0 11px;border-radius:8px;border:1px solid rgba(128,128,128,.28);background:transparent;color:inherit;font:600 12px/1 inherit;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
[data-ld-autoread-btn='1'][data-primary='1']{border-color:transparent;background:#0088cc;color:#fff}
[data-ld-autoread-btn='1'][data-danger='1']{border-color:rgba(239,68,68,.35);color:#ef4444}
[data-ld-autoread-btn='1']:disabled{opacity:.5;cursor:not-allowed}
[data-ld-autoread-meta='1']{font-size:11.5px;opacity:.78;display:flex;flex-direction:column;gap:3px}
[data-ld-autoread-opt='1']{display:flex;align-items:center;gap:6px;font-size:11.5px;opacity:.88;cursor:pointer;user-select:none}
[data-ld-autoread-opt='1'] input{margin:0;accent-color:#0088cc;cursor:pointer}
[data-ld-autoread-bar='1']{height:4px;width:100%;border-radius:999px;background:rgba(128,128,128,.18);overflow:hidden}
[data-ld-autoread-fill='1']{height:100%;background:#0088cc;border-radius:999px;transition:width 220ms ease}
[data-ld-theme-root][data-theme='dark'] [data-ld-autoread-fill='1'],html[data-ld-theme='dark'] [data-ld-autoread-fill='1']{background:#38bdf8}
`;

export interface AutoReadControllerLike {
  state: AutoReadState;
  autoOpenCfVerify: boolean;
  setAutoOpenCfVerify: (next: boolean) => void;
  setPanelOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  setMode: (mode: AutoReadMode) => void;
  setSpeed: (speed: AutoReadSpeed) => void;
  start: (mode?: AutoReadMode) => void;
  stop: (reason?: string) => void;
  skipTopic: () => void;
  openVerifyPage: () => void;
  retryAfterCf: () => void;
}

export interface AutoReadDockProps {
  autoReader: AutoReadControllerLike;
  hasActiveTopic: boolean;
}

const SPEED_OPTIONS: Array<{ id: AutoReadSpeed; label: string }> = [
  { id: 'gentle', label: '舒缓' },
  { id: 'normal', label: '标准' },
  { id: 'fast', label: '快速' },
];

export function AutoReadDock({ autoReader, hasActiveTopic }: AutoReadDockProps) {
  const { state } = autoReader;
  const isRunning = state.status === 'running' || state.status === 'checking-cf';
  const isWaitingCf = state.status === 'waiting-cf';
  const showActivePill = !state.panelOpen && (isRunning || isWaitingCf);

  useEffect(() => {
    if ((!state.panelOpen && !showActivePill) || typeof document === 'undefined') return;
    if (document.querySelector('style[data-ld-autoread-style="1"]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-ld-autoread-style', '1');
    style.textContent = AUTO_READ_DOCK_CSS;
    (document.head || document.documentElement).appendChild(style);
  }, [state.panelOpen, showActivePill]);

  if (!state.panelOpen) {
    if (!showActivePill) return null;
    return (
      <button
        type="button"
        data-ld-autoread-pill="1"
        onClick={() => autoReader.setPanelOpen(true)}
        title="点击展开自动浏览控制面板 (Alt+Shift+A)"
      >
        <span
          data-ld-autoread-dot="1"
          data-state={isRunning ? 'running' : 'waiting-cf'}
          aria-hidden="true"
        />
        <span>
          {isWaitingCf
            ? '自动浏览 · 等待过盾'
            : `自动浏览中${state.currentFloor ? ` #${state.currentFloor}` : ''}`}
        </span>
      </button>
    );
  }

  const onClose = () => autoReader.setPanelOpen(false);
  const onChangeMode = autoReader.setMode;
  const onChangeSpeed = autoReader.setSpeed;
  const onStart = autoReader.start;
  const onStop = () => autoReader.stop();
  const onSkipTopic = autoReader.skipTopic;
  const onOpenVerify = autoReader.openVerifyPage;
  const onRetryAfterCf = autoReader.retryAfterCf;

  const pct =
    state.totalPostsInTopic > 0
      ? Math.min(100, Math.round((state.readPostsInTopic / state.totalPostsInTopic) * 100))
      : 0;

  return (
    <aside
      data-ld-autoread-dock="1"
      role="region"
      aria-label="自动浏览控制面板"
    >
      <div data-ld-autoread-head="1">
        <span data-ld-autoread-title="1">
          <span
            data-ld-autoread-dot="1"
            data-state={isRunning ? 'running' : isWaitingCf ? 'waiting-cf' : 'idle'}
            aria-hidden="true"
          />
          <span>自动浏览</span>
          {state.cfVerified && state.verifiedUser && (
            <span style={{ fontSize: '11px', fontWeight: 500, opacity: 0.72 }}>
              · 已过盾 @{state.verifiedUser}
            </span>
          )}
        </span>
        <button
          type="button"
          data-ld-autoread-btn="1"
          style={{ height: '24px', padding: '0 8px' }}
          aria-label="收起自动浏览面板"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      <div data-ld-autoread-row="1">
        <div data-ld-autoread-seg="1" role="group" aria-label="自动浏览模式">
          <button
            type="button"
            data-ld-autoread-seg-btn="1"
            data-active={state.mode === 'current' ? '1' : undefined}
            disabled={isRunning}
            onClick={() => onChangeMode('current')}
          >
            当前话题
          </button>
          <button
            type="button"
            data-ld-autoread-seg-btn="1"
            data-active={state.mode === 'random' ? '1' : undefined}
            disabled={isRunning}
            onClick={() => onChangeMode('random')}
          >
            随机话题
          </button>
        </div>

        <div data-ld-autoread-seg="1" role="group" aria-label="阅读节奏">
          {SPEED_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-ld-autoread-seg-btn="1"
              data-active={state.speed === opt.id ? '1' : undefined}
              onClick={() => onChangeSpeed(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div data-ld-autoread-meta="1">
        <div>{state.message}</div>
        {state.currentTopicTitle && (
          <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            话题：{state.currentTopicTitle}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
          <span>
            本帖已读：{state.readPostsInTopic} / {state.totalPostsInTopic || '-'}
          </span>
          <span>
            已完成：{state.completedTopics} 话题 · {state.totalReadPosts} 帖
          </span>
        </div>
        <label data-ld-autoread-opt="1" title="勾选后，触发 Cloudflare 盾时自动在后台新开原站验证页，通过后自动关闭并继续">
          <input
            type="checkbox"
            checked={autoReader.autoOpenCfVerify}
            onChange={(e) => autoReader.setAutoOpenCfVerify((e.target as HTMLInputElement).checked)}
          />
          <span>触发盾时自动新开标签页过盾（后台可挂机）</span>
        </label>
      </div>

      {state.totalPostsInTopic > 0 && (
        <div data-ld-autoread-bar="1" aria-hidden="true">
          <div data-ld-autoread-fill="1" style={{ width: `${pct}%` }} />
        </div>
      )}

      <div data-ld-autoread-row="1" style={{ justifyContent: 'flex-end' }}>
        {isWaitingCf ? (
          <>
            <button
              type="button"
              data-ld-autoread-btn="1"
              data-primary="1"
              onClick={onOpenVerify}
            >
              打开原站验证页
            </button>
            <button
              type="button"
              data-ld-autoread-btn="1"
              onClick={onRetryAfterCf}
            >
              已过盾，继续
            </button>
            <button
              type="button"
              data-ld-autoread-btn="1"
              data-danger="1"
              onClick={onStop}
            >
              停止
            </button>
          </>
        ) : isRunning ? (
          <>
            {state.mode === 'random' && (
              <button
                type="button"
                data-ld-autoread-btn="1"
                onClick={onSkipTopic}
              >
                换下一题
              </button>
            )}
            <button
              type="button"
              data-ld-autoread-btn="1"
              data-danger="1"
              onClick={onStop}
            >
              停止浏览
            </button>
          </>
        ) : (
          <>
            {state.mode === 'current' && !hasActiveTopic && (
              <button
                type="button"
                data-ld-autoread-btn="1"
                onClick={() => onStart('random')}
              >
                改用随机话题
              </button>
            )}
            <button
              type="button"
              data-ld-autoread-btn="1"
              data-primary="1"
              disabled={state.mode === 'current' && !hasActiveTopic}
              onClick={() => onStart()}
              title="快捷键 Alt+Shift+A"
            >
              开始自动浏览
            </button>
          </>
        )}
      </div>
    </aside>
  );
}
