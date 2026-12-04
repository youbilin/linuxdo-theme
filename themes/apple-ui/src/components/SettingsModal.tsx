import { useMemo, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type {
  ExportMdMode,
  KeywordFilterRule,
  LdAccentPreset,
  LdCategory,
  LdDensity,
  LdFontScale,
  LdMotionProfile,
  LdReaderMode,
  LdSettings,
  ThemeMode,
} from '@ld-shared/types/discourse';
import { ACCENT_PALETTES } from '@ld-shared/theme/dimensions';
import { validateKeywordPattern } from '@ld-shared/services/filters';
import { exportThemeConfigJson, importThemeConfigJson } from '@ld-shared/services/storage';
import { IconClose, IconPlus, IconTrash } from './Icons';

interface SettingsModalProps {
  settings: LdSettings;
  categories: LdCategory[];
  onUpdate: (patch: Partial<LdSettings>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
  onClose: () => void;
  onDisableTheme: () => void;
}

function Toggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      class={`ld-apple-switch ${on ? 'is-on' : ''}`}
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
  const importFileRef = useRef<HTMLInputElement>(null);

  const handleExportBackup = () => {
    const json = exportThemeConfigJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linuxdo-apple-ui-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    onToast('已导出全部主题配置与自定义子站备份', 'success');
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file) return;
    const res = importThemeConfigJson(await file.text());
    if (!res.ok) {
      onToast(res.error, 'error');
      return;
    }
    onUpdate(res.settings);
    onToast('配置备份已导入并生效', 'success');
  };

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
    <div class="ld-apple-modal-layer" onClick={onClose}>
      <div ref={cardRef} class="ld-apple-modal-card is-wide" role="dialog" aria-modal="true" aria-label="偏好设置" data-ld-part="dialog-card" onClick={(e) => e.stopPropagation()}>
        <div class="ld-apple-sheet-header">
          <strong style={{ fontSize: '15px' }}>LINUX DO Apple UI 偏好设置</strong>
          <button type="button" class="ld-apple-icon-btn" onClick={onClose} aria-label="关闭设置">
            <IconClose size={17} />
          </button>
        </div>

        <div class="ld-apple-settings-body">
          {/* Appearance */}
          <section>
            <div class="ld-apple-settings-title">外观与显示</div>
            <div class="ld-apple-settings-group">
              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">主题模式</div>
                  <div class="ld-apple-setting-desc">在 Ceramic Light 与 Obsidian Dark 之间切换</div>
                </div>
                <div class="ld-apple-seg-inline">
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
                      class={`ld-apple-seg-inline-btn ${settings.theme === m.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ theme: m.id })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">顶栏显示信任等级徽章（TL0–TL4）</div>
                  <div class="ld-apple-setting-desc">在右上角头像旁显示当前账号的 Discourse 信任等级</div>
                </div>
                <Toggle
                  on={settings.showTopBarTrustLevel}
                  label="顶栏显示信任等级徽章"
                  onChange={(v) => onUpdate({ showTopBarTrustLevel: v })}
                />
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">省内存模式</div>
                  <div class="ld-apple-setting-desc">关闭悬停预取与高频毛玻璃滤镜，缩小内存缓存上限</div>
                </div>
                <Toggle
                  on={settings.lowMemoryMode}
                  label="省内存模式"
                  onChange={(v) => onUpdate({ lowMemoryMode: v })}
                />
              </div>
            </div>
          </section>

          {/* Multi-Dimensional Experience */}
          <section>
            <div class="ld-apple-settings-title">多维体验与流畅度</div>
            <div class="ld-apple-settings-group">
              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">列表信息密度</div>
                  <div class="ld-apple-setting-desc">调整话题列表行高与视觉呼吸感</div>
                </div>
                <div class="ld-apple-seg-inline">
                  {(
                    [
                      { id: 'compact', label: '紧凑' },
                      { id: 'comfortable', label: '标准' },
                      { id: 'spacious', label: '舒展' },
                    ] as Array<{ id: LdDensity; label: string }>
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      class={`ld-apple-seg-inline-btn ${settings.density === d.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ density: d.id })}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">阅读视图形态</div>
                  <div class="ld-apple-setting-desc">选择右侧纸张浮层或居中聚焦阅读</div>
                </div>
                <div class="ld-apple-seg-inline">
                  {(
                    [
                      { id: 'sheet', label: '右侧浮层' },
                      { id: 'centered', label: '居中聚焦' },
                    ] as Array<{ id: LdReaderMode; label: string }>
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      class={`ld-apple-seg-inline-btn ${settings.readerMode === r.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ readerMode: r.id })}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">动效流畅档位</div>
                  <div class="ld-apple-setting-desc">在丝滑弹簧物理曲线与极致迅捷响应之间切换</div>
                </div>
                <div class="ld-apple-seg-inline">
                  {(
                    [
                      { id: 'silky', label: '丝滑' },
                      { id: 'snappy', label: '迅捷' },
                      { id: 'reduced', label: '极简' },
                    ] as Array<{ id: LdMotionProfile; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      class={`ld-apple-seg-inline-btn ${settings.motionProfile === m.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ motionProfile: m.id })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">正文字号缩放</div>
                  <div class="ld-apple-setting-desc">调整阅读浮层帖子正文大小与行距</div>
                </div>
                <div class="ld-apple-seg-inline">
                  {(
                    [
                      { id: 'sm', label: '精巧' },
                      { id: 'md', label: '标准' },
                      { id: 'lg', label: '舒适' },
                    ] as Array<{ id: LdFontScale; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      class={`ld-apple-seg-inline-btn ${settings.fontScale === f.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ fontScale: f.id })}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">主题强调色</div>
                  <div class="ld-apple-setting-desc">明暗双模均通过 WCAG AA 对比度校验</div>
                </div>
                <div class="ld-apple-chip-row">
                  <button
                    type="button"
                    class={`ld-apple-chip-btn ${settings.accentPreset === 'theme' ? 'is-active' : ''}`}
                    onClick={() => onUpdate({ accentPreset: 'theme' })}
                  >
                    默认
                  </button>
                  {ACCENT_PALETTES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      class={`ld-apple-chip-btn ${settings.accentPreset === p.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ accentPreset: p.id as LdAccentPreset })}
                    >
                      <span class="ld-apple-cat-dot" style={{ backgroundColor: p.swatch }} />
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Pinned TopBar Categories */}
          <section>
            <div class="ld-apple-settings-title">
              顶部快捷版块（已固定 {settings.pinnedCategoryIds.length} 个）
            </div>
            <div class="ld-apple-settings-group" style={{ padding: '12px 14px' }}>
              <div class="ld-apple-chip-row">
                {parentCategories.map((cat) => {
                  const active = settings.pinnedCategoryIds.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      class={`ld-apple-chip-btn ${active ? 'is-active' : ''}`}
                      onClick={() => togglePinnedCat(cat.id)}
                    >
                      <span class="ld-apple-cat-dot" style={{ backgroundColor: `#${cat.color}` }} />
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Reading & Discourse Sync */}
          <section>
            <div class="ld-apple-settings-title">阅读与 Discourse 同步</div>
            <div class="ld-apple-settings-group">
              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">同步 Discourse 阅读时长与已读进度</div>
                  <div class="ld-apple-setting-desc">
                    阅读话题时自动上报 /topics/timings，保持官方已读计数与 TL3 活跃统计准确
                  </div>
                </div>
                <Toggle
                  on={settings.syncReadTimings}
                  label="同步 Discourse 阅读时长与已读进度"
                  onChange={(v) => onUpdate({ syncReadTimings: v })}
                />
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">自动折叠超长代码块</div>
                  <div class="ld-apple-setting-desc">超过 18 行的代码块默认折叠，点击可一键展开</div>
                </div>
                <Toggle
                  on={settings.autoFoldLongCode}
                  label="自动折叠超长代码块"
                  onChange={(v) => onUpdate({ autoFoldLongCode: v })}
                />
              </div>

              <div class="ld-apple-setting-row">
                <div>
                  <div class="ld-apple-setting-label">默认导出 Markdown 范围</div>
                  <div class="ld-apple-setting-desc">按 S 键或点击下载图标时包含的楼层范围</div>
                </div>
                <div class="ld-apple-seg-inline">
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
                      class={`ld-apple-seg-inline-btn ${settings.defaultMdExportMode === m.id ? 'is-active' : ''}`}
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
            <div class="ld-apple-settings-title">本地屏蔽与静默版块</div>
            <div class="ld-apple-settings-group" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <input
                  class="ld-apple-input"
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
                  class="ld-apple-select"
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
                  class={`ld-apple-chip-btn ${newIsRegex ? 'is-active' : ''}`}
                  style={{ height: '34px' }}
                  onClick={() => setNewIsRegex((v) => !v)}
                >
                  正则
                </button>
                <button type="button" class="ld-apple-btn ld-apple-btn-primary" onClick={addFilterRule}>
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
                    <span key={r.id} class="ld-apple-chip-btn">
                      <span>{r.isRegex ? `/${r.pattern}/` : r.pattern}</span>
                      <button
                        type="button"
                        aria-label={`删除过滤规则 ${r.pattern}`}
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
                  class="ld-apple-input"
                  style={{ flex: 1 }}
                  placeholder="本地屏蔽用户名（如 someuser）…"
                  value={newUser}
                  onInput={(e) => setNewUser((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addBlockedUser();
                  }}
                />
                <button type="button" class="ld-apple-btn ld-apple-btn-secondary" onClick={addBlockedUser}>
                  屏蔽用户
                </button>
              </div>

              {settings.blockedUsersLocal.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {settings.blockedUsersLocal.map((u) => (
                    <span key={u} class="ld-apple-chip-btn">
                      @{u}
                      <button
                        type="button"
                        aria-label={`取消屏蔽用户 @${u}`}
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
                <div class="ld-apple-chip-row">
                  {parentCategories.map((cat) => {
                    const muted = settings.mutedCategoryIds.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        class={`ld-apple-chip-btn ${muted ? 'is-active' : ''}`}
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
            <div class="ld-apple-settings-title">快捷键一览</div>
            <div class="ld-apple-settings-group" style={{ padding: '12px 14px', fontSize: '12.5px', color: 'var(--ld-text-secondary)', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '8px' }}>
              <div><span class="ld-apple-kbd">⌘K</span> / <span class="ld-apple-kbd">/</span> 全局 Spotlight 搜索</div>
              <div><span class="ld-apple-kbd">J</span> / <span class="ld-apple-kbd">K</span> / <span class="ld-apple-kbd">Enter</span> 选帖并打开</div>
              <div><span class="ld-apple-kbd">[</span> / <span class="ld-apple-kbd">]</span> 浮层内切换上下篇</div>
              <div><span class="ld-apple-kbd">W</span> 切换阅读浮层宽幅</div>
              <div><span class="ld-apple-kbd">F</span> 帖内搜索 / #楼层跳转</div>
              <div><span class="ld-apple-kbd">S</span> 一键导出 Markdown</div>
              <div><span class="ld-apple-kbd">R</span> 刷新当前信息流</div>
              <div><span class="ld-apple-kbd">Alt+Shift+O</span> 切回原版 Discourse</div>
            </div>
          </section>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                ref={importFileRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = (e.target as HTMLInputElement).files?.[0];
                  void handleImportBackup(file);
                  (e.target as HTMLInputElement).value = '';
                }}
              />
              <button type="button" class="ld-apple-btn ld-apple-btn-secondary" onClick={handleExportBackup}>
                导出配置 JSON
              </button>
              <button
                type="button"
                class="ld-apple-btn ld-apple-btn-secondary"
                onClick={() => importFileRef.current?.click()}
              >
                导入配置 JSON
              </button>
            </div>
            <button type="button" class="ld-apple-btn ld-apple-btn-secondary" onClick={onDisableTheme}>
              暂时停用 Apple UI 并切回原版
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
