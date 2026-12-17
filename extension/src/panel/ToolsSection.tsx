import type { RefObject } from 'preact';
import type {
  ExtensionConfig,
  ExtensionThemeMeta,
  HostTabStatus,
  ReadLaterItem,
  SyncStatus,
} from '../types';
import { SectionHeader, ToggleSwitch, type SessionProbeState } from './components';

interface ToolsSectionProps {
  config: ExtensionConfig;
  activeMeta?: ExtensionThemeMeta;
  tabCtx: HostTabStatus;
  sessionProbe: SessionProbeState;
  readLater: ReadLaterItem[];
  syncStatus: SyncStatus;
  busy: boolean;
  importRef: RefObject<HTMLInputElement>;
  onProbeSession: () => void;
  onOpenCfVerify: () => void;
  onTriggerAutoRead: () => void;
  onOpenReadLaterInHost: (item: ReadLaterItem) => void;
  onOpenReadLaterInTab: (item: ReadLaterItem) => void;
  onRemoveReadLater: (topicId: number) => void;
  onToggleSync: (enabled: boolean) => void;
  onPushSync: () => void;
  onPullSync: () => void;
  onExport: () => void;
  onImport: (file: File | undefined) => void;
  onReset: () => void;
}

function formatShortDate(ts: number | null): string {
  if (!ts) return '未同步';
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
  } catch {
    return '已同步';
  }
}

export function ToolsSection({
  config,
  activeMeta,
  tabCtx,
  sessionProbe,
  readLater,
  syncStatus,
  busy,
  importRef,
  onProbeSession,
  onOpenCfVerify,
  onTriggerAutoRead,
  onOpenReadLaterInHost,
  onOpenReadLaterInTab,
  onRemoveReadLater,
  onToggleSync,
  onPushSync,
  onPullSync,
  onExport,
  onImport,
  onReset,
}: ToolsSectionProps) {
  return (
    <>
      <div class="ext-stat-grid">
        <div class="ext-stat-tile">
          <span class="ext-stat-label">激活外观</span>
          <span class="ext-stat-val">{activeMeta?.name || config.activeTheme}</span>
          <span class="ext-stat-sub">rev {config.revision}</span>
        </div>
        <div class="ext-stat-tile">
          <span class="ext-stat-label">稍后阅读</span>
          <span class="ext-stat-val">{readLater.length} 篇</span>
          <span class="ext-stat-sub">本地无痕存储</span>
        </div>
        <div class="ext-stat-tile">
          <span class="ext-stat-label">云端同步</span>
          <span class={`ext-stat-val${syncStatus.enabled ? ' is-accent' : ''}`}>
            {syncStatus.enabled ? '已开启' : '仅本地'}
          </span>
          <span class="ext-stat-sub">{formatShortDate(syncStatus.lastSyncedAt)}</span>
        </div>
      </div>

      <SectionHeader title="会话连接与过盾诊断" />
      <div class="ext-group">
        <div class="ext-row-stack">
          <div class="ext-quick-bar">
            <button
              type="button"
              class="ext-quick-btn is-accent"
              title="在当前标签页展开或打开「自动浏览」面板 (Alt+Shift+A)"
              onClick={onTriggerAutoRead}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.5v13l11-6.5-11-6.5Z" />
              </svg>
              <span>自动浏览</span>
            </button>
            <button
              type="button"
              class="ext-quick-btn"
              disabled={sessionProbe.checking}
              onClick={onProbeSession}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                class={sessionProbe.checking ? 'ext-spin' : undefined}
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
              <span>{sessionProbe.checking ? '检测中…' : '检测登录/盾'}</span>
            </button>
            <button
              type="button"
              class={`ext-quick-btn${sessionProbe.cf ? ' is-warn' : ''}`}
              title="在新标签页打开纯净原站验证页，通过后自动恢复"
              onClick={onOpenCfVerify}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z" />
              </svg>
              <span>过盾验证页</span>
            </button>
          </div>
          {sessionProbe.text && (
            <div
              class={`ext-session-bar${
                sessionProbe.tone === 'ok'
                  ? ' is-ok'
                  : sessionProbe.tone === 'warn'
                    ? ' is-warn'
                    : ''
              }`}
            >
              <span class="ext-session-dot" aria-hidden="true" />
              <span class="ext-session-text">{sessionProbe.text}</span>
            </div>
          )}
        </div>
      </div>

      <SectionHeader
        title="本地稍后阅读（不留书签痕迹）"
        badge={readLater.length > 0 ? `${readLater.length} 篇` : undefined}
      />
      <div class="ext-group">
        {readLater.length === 0 ? (
          <div class="ext-empty-box">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1Z" />
            </svg>
            <div class="ext-empty-copy">
              <span class="ext-row-title">暂无稍后阅读话题</span>
              <span class="ext-row-hint">在真实办公站点穿插阅读时点击「稍后阅读」即可收藏</span>
            </div>
          </div>
        ) : (
          readLater.map((item) => (
            <div class="ext-rl-item" key={item.id}>
              <div class="ext-rl-copy">
                <span class="ext-rl-title" title={item.title}>
                  {item.title}
                </span>
                <span class="ext-rl-sub">
                  #{item.id}
                  {item.postsCount ? ` · ${item.postsCount} 楼` : ''} · {formatShortDate(item.savedAt)}
                </span>
              </div>
              <div class="ext-rl-acts">
                {tabCtx.kind === 'host' && (
                  <button
                    type="button"
                    class="ext-btn ext-btn-primary ext-btn-sm"
                    onClick={() => onOpenReadLaterInHost(item)}
                  >
                    穿插看
                  </button>
                )}
                <button
                  type="button"
                  class="ext-btn ext-btn-sm"
                  onClick={() => onOpenReadLaterInTab(item)}
                >
                  打开
                </button>
                <button
                  type="button"
                  class="ext-chip-x"
                  aria-label={`移除稍后阅读 ${item.title}`}
                  onClick={() => onRemoveReadLater(item.id)}
                >
                  ×
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <SectionHeader title="跨设备云同步（chrome.storage.sync）" />
      <div class="ext-group">
        <div class="ext-row">
          <div class="ext-row-label">
            <span class="ext-row-title">开启跨设备自动云同步</span>
            <span class="ext-row-hint">
              {syncStatus.lastError
                ? `同步异常：${syncStatus.lastError}`
                : `上次同步：${formatShortDate(syncStatus.lastSyncedAt)}（仅同步配置与名单）`}
            </span>
          </div>
          <ToggleSwitch
            checked={syncStatus.enabled}
            label="开启跨设备自动云同步"
            disabled={busy}
            onToggle={() => onToggleSync(!syncStatus.enabled)}
          />
        </div>
        <div class="ext-row">
          <div class="ext-row-label">
            <span class="ext-row-title">手动同步操作</span>
            <span class="ext-row-hint">自动分片 ≤6KB，阅读接力仅留本地</span>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button type="button" class="ext-btn ext-btn-sm" disabled={busy} onClick={onPushSync}>
              上传云端
            </button>
            <button type="button" class="ext-btn ext-btn-sm" disabled={busy} onClick={onPullSync}>
              从云拉取
            </button>
          </div>
        </div>
      </div>

      <SectionHeader title="本地配置备份与恢复" />
      <div class="ext-btn-row">
        <button type="button" class="ext-btn ext-btn-primary" style={{ flex: 1 }} onClick={onExport}>
          导出 JSON
        </button>
        <button
          type="button"
          class="ext-btn"
          style={{ flex: 1 }}
          onClick={() => importRef.current?.click()}
        >
          导入 JSON
        </button>
      </div>
      <button type="button" class="ext-btn ext-btn-full ext-btn-danger" onClick={onReset}>
        恢复默认设置（保留黑名单、备注与关注词）
      </button>
      <input
        ref={importRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          onImport(f);
          (e.target as HTMLInputElement).value = '';
        }}
      />
    </>
  );
}
