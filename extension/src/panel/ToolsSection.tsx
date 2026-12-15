import type { RefObject } from 'preact';
import type {
  ExtensionConfig,
  ExtensionThemeMeta,
  HostTabStatus,
  ReadLaterItem,
  SyncStatus,
} from '../types';

interface ToolsSectionProps {
  config: ExtensionConfig;
  activeMeta?: ExtensionThemeMeta;
  tabCtx: HostTabStatus;
  readLater: ReadLaterItem[];
  syncStatus: SyncStatus;
  busy: boolean;
  importRef: RefObject<HTMLInputElement>;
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
  if (!ts) return '尚未同步';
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
  readLater,
  syncStatus,
  busy,
  importRef,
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
      <div class="ext-section-title">本地稍后阅读（不留浏览器书签痕迹 · {readLater.length}）</div>
      <div class="ext-group">
        {readLater.length === 0 ? (
          <div class="ext-row">
            <div class="ext-row-label">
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

      <div class="ext-section-title">跨设备云同步（chrome.storage.sync）</div>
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
          <button
            type="button"
            role="switch"
            aria-checked={syncStatus.enabled}
            aria-label="开启跨设备自动云同步"
            class={`ext-switch${syncStatus.enabled ? ' is-on' : ''}`}
            disabled={busy}
            onClick={() => onToggleSync(!syncStatus.enabled)}
          />
        </div>
        <div class="ext-row">
          <div class="ext-row-label">
            <span class="ext-row-title">手动同步操作</span>
            <span class="ext-row-hint">自动分片 ≤6KB，阅读接力与历史仅留本地</span>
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

      <div class="ext-section-title">运行状态与本地备份</div>
      <div class="ext-group">
        <div class="ext-row">
          <div class="ext-row-label">
            <span class="ext-row-title">当前激活外观</span>
            <span class="ext-row-hint">{activeMeta?.name || config.activeTheme}</span>
          </div>
          <span class="ext-card-badge">rev {config.revision}</span>
        </div>
      </div>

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
      <button type="button" class="ext-btn ext-btn-full" onClick={onReset}>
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
