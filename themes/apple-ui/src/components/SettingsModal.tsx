import { useMemo, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type {
  ExportMdMode,
  KeywordFilterRule,
  LdCategory,
  LdSettings,
  ThemeMode,
} from '@ld-shared/types/discourse';
import { validateKeywordPattern } from '@ld-shared/services/filters';
import { IconClose, IconPlus, IconTrash } from './Icons';

interface SettingsModalProps {
  settings: LdSettings;
  categories: LdCategory[];
  onUpdate: (patch: Partial<LdSettings>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
  onClose: () => void;
  onDisableTheme: () => void;
}

function Toggle({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      class={`ld-switch ${on ? 'is-on' : ''}`}
      onClick={() => onChange(!on)}
    />
  );
}

export function SettingsModal({
  settings,
  categories,
  onUpdate,
  onToast,
  onClose,
  onDisableTheme,
}: SettingsModalProps) {
  const [newPattern, setNewPattern] = useState('');
  const [newTarget, setNewTarget] = useState<KeywordFilterRule['target']>('both');
  const [newIsRegex, setNewIsRegex] = useState(false);
  const [newUser, setNewUser] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const parentCategories = useMemo(
    () =>
      categories
        .filter((c) => c.parent_category_id === null)
        .sort((a, b) => b.topic_count - a.topic_count),
    [categories]
  );

  const togglePinnedCat = (catId: number) => {
    const exists = settings.pinnedCategoryIds.includes(catId);
    const next = exists
      ? settings.pinnedCategoryIds.filter((id) => id !== catId)
      : [...settings.pinnedCategoryIds, catId];
    onUpdate({ pinnedCategoryIds: next });
  };

  const toggleMutedCat = (catId: number) => {
    const exists = settings.mutedCategoryIds.includes(catId);
    const next = exists
      ? settings.mutedCategoryIds.filter((id) => id !== catId)
      : [...settings.mutedCategoryIds, catId];
    onUpdate({ mutedCategoryIds: next });
  };

  const addFilterRule = () => {
    const pattern = newPattern.trim();
    const invalid = validateKeywordPattern(pattern, newIsRegex);
    if (invalid) {
      setRuleError(invalid);
      onToast(invalid, 'error');
      return;
    }
    const rule: KeywordFilterRule = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pattern,
      target: newTarget,
      isRegex: newIsRegex,
      enabled: true,
    };
    onUpdate({ keywordFilters: [...settings.keywordFilters, rule] });
    setNewPattern('');
    setRuleError(null);
  };

  const addBlockedUser = () => {
    const u = newUser.replace(/^@/, '').trim();
    if (!u || settings.blockedUsersLocal.includes(u)) return;
    onUpdate({ blockedUsersLocal: [...settings.blockedUsersLocal, u] });
    setNewUser('');
  };

  const cardRef = useFocusTrap<HTMLDivElement>(true);

  return (
    <div class="ld-modal-layer" onClick={onClose}>
      <div ref={cardRef} class="ld-modal-card is-wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div class="ld-sheet-header">
          <strong style={{ fontSize: '15px' }}>LINUX DO Apple UI 偏好设置</strong>
          <button type="button" class="ld-icon-btn" onClick={onClose} aria-label="关闭设置">
            <IconClose size={17} />
          </button>
        </div>

        <div class="ld-settings-body">
          {/* Appearance */}
          <section>
            <div class="ld-settings-title">外观与显示</div>
            <div class="ld-settings-group">
              <div class="ld-setting-row">
                <div>
                  <div class="ld-setting-label">主题模式</div>
                  <div class="ld-setting-desc">在 Ceramic Light 与 Obsidian Dark 之间切换</div>
                </div>
                <div class="ld-seg-inline">
                  {(
                    [
                      { id: 'auto', label: '跟随系统' },
                      { id: 'light', label: '浅色' },
                      { id: 'dark', label: '深色' },
                    ] as Array<{ id: ThemeMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      class={`ld-seg-inline-btn ${settings.theme === m.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ theme: m.id })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div class="ld-setting-row">
                <div>
                  <div class="ld-setting-label">顶栏显示信任等级徽章（TL0–TL4）</div>
                  <div class="ld-setting-desc">在右上角头像旁显示当前账号的 Discourse 信任等级</div>
                </div>
                <Toggle
                  on={settings.showTopBarTrustLevel}
                  onChange={(v) => onUpdate({ showTopBarTrustLevel: v })}
                />
              </div>

              <div class="ld-setting-row">
                <div>
                  <div class="ld-setting-label">省内存模式</div>
                  <div class="ld-setting-desc">关闭悬停预取与高频毛玻璃滤镜，缩小内存缓存上限</div>
                </div>
                <Toggle
                  on={settings.lowMemoryMode}
                  onChange={(v) => onUpdate({ lowMemoryMode: v })}
                />
              </div>
            </div>
          </section>

          {/* Pinned TopBar Categories */}
          <section>
            <div class="ld-settings-title">
              顶部快捷版块（已固定 {settings.pinnedCategoryIds.length} 个）
            </div>
            <div class="ld-settings-group" style={{ padding: '12px 14px' }}>
              <div class="ld-chip-row">
                {parentCategories.map((cat) => {
                  const active = settings.pinnedCategoryIds.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      class={`ld-chip-btn ${active ? 'is-active' : ''}`}
                      onClick={() => togglePinnedCat(cat.id)}
                    >
                      <span class="ld-cat-dot" style={{ backgroundColor: `#${cat.color}` }} />
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Reading & Discourse Sync */}
          <section>
            <div class="ld-settings-title">阅读与 Discourse 同步</div>
            <div class="ld-settings-group">
              <div class="ld-setting-row">
                <div>
                  <div class="ld-setting-label">同步 Discourse 阅读时长与已读进度</div>
                  <div class="ld-setting-desc">
                    阅读话题时自动上报 /topics/timings，保持官方已读计数与 TL3 活跃统计准确
                  </div>
                </div>
                <Toggle
                  on={settings.syncReadTimings}
                  onChange={(v) => onUpdate({ syncReadTimings: v })}
                />
              </div>

              <div class="ld-setting-row">
                <div>
                  <div class="ld-setting-label">自动折叠超长代码块</div>
                  <div class="ld-setting-desc">超过 18 行的代码块默认折叠，点击可一键展开</div>
                </div>
                <Toggle
                  on={settings.autoFoldLongCode}
                  onChange={(v) => onUpdate({ autoFoldLongCode: v })}
                />
              </div>

              <div class="ld-setting-row">
                <div>
                  <div class="ld-setting-label">默认导出 Markdown 范围</div>
                  <div class="ld-setting-desc">按 S 键或点击下载图标时包含的楼层范围</div>
                </div>
                <div class="ld-seg-inline">
                  {(
                    [
                      { id: 'op', label: '仅主楼' },
                      { id: 'op-replies', label: '主楼+楼主' },
                      { id: 'all', label: '全部已加载' },
                    ] as Array<{ id: ExportMdMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      class={`ld-seg-inline-btn ${settings.defaultMdExportMode === m.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ defaultMdExportMode: m.id })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Local Filters */}
          <section>
            <div class="ld-settings-title">本地屏蔽与静默版块</div>
            <div class="ld-settings-group" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <input
                  class="ld-input"
                  style={{ flex: 1, minWidth: '160px' }}
                  placeholder="输入屏蔽关键词或正则表达式…"
                  value={newPattern}
                  onInput={(e) => {
                    setNewPattern((e.target as HTMLInputElement).value);
                    if (ruleError) setRuleError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addFilterRule();
                  }}
                />
                <select
                  class="ld-select"
                  value={newTarget}
                  onChange={(e) =>
                    setNewTarget((e.target as HTMLSelectElement).value as KeywordFilterRule['target'])
                  }
                >
                  <option value="both">标题/作者/标签</option>
                  <option value="title">仅标题</option>
                  <option value="tag">仅标签</option>
                  <option value="author">仅作者</option>
                </select>
                <button
                  type="button"
                  class={`ld-chip-btn ${newIsRegex ? 'is-active' : ''}`}
                  style={{ height: '34px' }}
                  onClick={() => setNewIsRegex((v) => !v)}
                >
                  正则
                </button>
                <button type="button" class="ld-btn ld-btn-primary" onClick={addFilterRule}>
                  <IconPlus size={14} />
                  添加
                </button>
              </div>

              {ruleError && (
                <div style={{ color: 'var(--ld-danger, #ff3b30)', fontSize: '12px' }}>{ruleError}</div>
              )}

              {settings.keywordFilters.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {settings.keywordFilters.map((r) => (
                    <span key={r.id} class="ld-chip-btn">
                      <span>{r.isRegex ? `/${r.pattern}/` : r.pattern}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate({
                            keywordFilters: settings.keywordFilters.filter((x) => x.id !== r.id),
                          })
                        }
                      >
                        <IconTrash size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  class="ld-input"
                  style={{ flex: 1 }}
                  placeholder="本地屏蔽用户名（如 someuser）…"
                  value={newUser}
                  onInput={(e) => setNewUser((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addBlockedUser();
                  }}
                />
                <button type="button" class="ld-btn ld-btn-secondary" onClick={addBlockedUser}>
                  屏蔽用户
                </button>
              </div>

              {settings.blockedUsersLocal.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {settings.blockedUsersLocal.map((u) => (
                    <span key={u} class="ld-chip-btn">
                      @{u}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate({
                            blockedUsersLocal: settings.blockedUsersLocal.filter((x) => x !== u),
                          })
                        }
                      >
                        <IconClose size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div>
                <div style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)', marginBottom: '6px' }}>
                  在「最新/热门」信息流中隐藏以下版块的话题：
                </div>
                <div class="ld-chip-row">
                  {parentCategories.map((cat) => {
                    const muted = settings.mutedCategoryIds.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        class={`ld-chip-btn ${muted ? 'is-active' : ''}`}
                        onClick={() => toggleMutedCat(cat.id)}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Shortcuts & Fallback */}
          <section>
            <div class="ld-settings-title">快捷键一览</div>
            <div class="ld-settings-group" style={{ padding: '12px 14px', fontSize: '12.5px', color: 'var(--ld-text-secondary)', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '8px' }}>
              <div><span class="ld-kbd">⌘K</span> / <span class="ld-kbd">/</span> 全局 Spotlight 搜索</div>
              <div><span class="ld-kbd">J</span> / <span class="ld-kbd">K</span> / <span class="ld-kbd">Enter</span> 选帖并打开</div>
              <div><span class="ld-kbd">[</span> / <span class="ld-kbd">]</span> 浮层内切换上下篇</div>
              <div><span class="ld-kbd">W</span> 切换阅读浮层宽幅</div>
              <div><span class="ld-kbd">F</span> 帖内搜索 / #楼层跳转</div>
              <div><span class="ld-kbd">S</span> 一键导出 Markdown</div>
              <div><span class="ld-kbd">R</span> 刷新当前信息流</div>
              <div><span class="ld-kbd">Alt+Shift+O</span> 切回原版 Discourse</div>
            </div>
          </section>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" class="ld-btn ld-btn-secondary" onClick={onDisableTheme}>
              暂时停用 Apple UI 并切回原版
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
