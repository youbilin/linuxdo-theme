import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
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

type AppleSettingsTab = 'appearance' | 'navigation' | 'reading' | 'stealth' | 'filters' | 'shortcuts';

const SETTINGS_TABS: ReadonlyArray<{ id: AppleSettingsTab; label: string; desc: string }> = [
  { id: 'appearance', label: '外观与体验', desc: '主题色调、列表密度、阅读形态、动效与强调色' },
  { id: 'navigation', label: '版块与导航', desc: '自定义顶栏固定版块与快捷入口' },
  { id: 'reading', label: '阅读与同步', desc: 'Discourse 已读上报、自动过盾、代码折叠与导出' },
  { id: 'stealth', label: '摸鱼隐身', desc: '一键隐藏头像、表情、图片与防窥水印' },
  { id: 'filters', label: '内容屏蔽', desc: '本地关键词/正则规则、黑名单与静默版块' },
  { id: 'shortcuts', label: '快捷键与备份', desc: '全局键位一览与配置导入/导出' },
];

function ToggleRow({
  label,
  desc,
  on,
  onChange,
}: {
  label: string;
  desc: string;
  on: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div class="ld-apple-setting-row">
      <div>
        <div class="ld-apple-setting-label">{label}</div>
        <div class="ld-apple-setting-desc">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        class={`ld-apple-switch ${on ? 'is-on' : ''}`}
        onClick={() => onChange(!on)}
      />
    </div>
  );
}

function SegRow<T extends string>({
  label,
  desc,
  value,
  options,
  onChange,
}: {
  label: string;
  desc: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <div class="ld-apple-setting-row">
      <div>
        <div class="ld-apple-setting-label">{label}</div>
        <div class="ld-apple-setting-desc">{desc}</div>
      </div>
      <div class="ld-apple-seg-inline">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            class={`ld-apple-seg-inline-btn ${value === opt.id ? 'is-active' : ''}`}
            onClick={() => onChange(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const THEME_OPTIONS: ReadonlyArray<{ id: ThemeMode; label: string }> = [
  { id: 'auto', label: '跟随系统' },
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' },
];
const DENSITY_OPTIONS: ReadonlyArray<{ id: LdDensity; label: string }> = [
  { id: 'compact', label: '紧凑' },
  { id: 'comfortable', label: '标准' },
  { id: 'spacious', label: '舒展' },
];
const READER_OPTIONS: ReadonlyArray<{ id: LdReaderMode; label: string }> = [
  { id: 'sheet', label: '右侧浮层' },
  { id: 'centered', label: '居中聚焦' },
];
const MOTION_OPTIONS: ReadonlyArray<{ id: LdMotionProfile; label: string }> = [
  { id: 'silky', label: '丝滑' },
  { id: 'snappy', label: '迅捷' },
  { id: 'reduced', label: '极简' },
];
const FONT_OPTIONS: ReadonlyArray<{ id: LdFontScale; label: string }> = [
  { id: 'sm', label: '精巧' },
  { id: 'md', label: '标准' },
  { id: 'lg', label: '舒适' },
];
const EXPORT_OPTIONS: ReadonlyArray<{ id: ExportMdMode; label: string }> = [
  { id: 'op', label: '仅主楼' },
  { id: 'op-replies', label: '主楼+楼主' },
  { id: 'all', label: '全部已加载' },
];
const SHORTCUT_ITEMS: ReadonlyArray<[string[], string]> = [
  [['⌘K', '/'], '全局 Spotlight 搜索'],
  [['J', 'K', 'Enter'], '选帖并打开'],
  [['[', ']'], '浮层内切换上下篇'],
  [['W'], '切换阅读浮层宽幅'],
  [['F'], '帖内搜索 / #楼层跳转'],
  [['S'], '一键导出 Markdown'],
  [['R'], '刷新当前信息流'],
  [['Alt+Shift+A'], '打开自动浏览面板'],
  [['Alt+Shift+O'], '切回原版 Discourse'],
];

export function SettingsModal({
  settings,
  categories,
  onUpdate,
  onToast,
  onClose,
  onDisableTheme,
}: SettingsModalProps) {
  const [tab, setTab] = useState<AppleSettingsTab>('appearance');
  const [newPattern, setNewPattern] = useState('');
  const [newTarget, setNewTarget] = useState<KeywordFilterRule['target']>('both');
  const [newIsRegex, setNewIsRegex] = useState(false);
  const [newUser, setNewUser] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (paneRef.current) paneRef.current.scrollTop = 0;
  }, [tab]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, []);

  const handleExportBackup = () => {
    const blob = new Blob([exportThemeConfigJson()], { type: 'application/json;charset=utf-8' });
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

  const toggleIdIn = (list: number[], id: number) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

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
  const activeTabMeta = SETTINGS_TABS.find((t) => t.id === tab) || SETTINGS_TABS[0];

  return (
    <div class="ld-apple-modal-layer" onClick={onClose}>
      <div
        ref={cardRef}
        class="ld-apple-modal-card is-settings-fixed"
        role="dialog"
        aria-modal="true"
        aria-label="偏好设置"
        data-ld-part="dialog-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="ld-apple-sheet-header">
          <strong style={{ fontSize: '15px' }}>LINUX DO Apple UI 偏好设置</strong>
          <button type="button" class="ld-apple-icon-btn" onClick={onClose} aria-label="关闭设置">
            <IconClose size={17} />
          </button>
        </div>

        <div class="ld-apple-settings-shell">
          <nav class="ld-apple-settings-sidebar" aria-label="偏好设置分组">
            {SETTINGS_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                class={`ld-apple-settings-nav-btn${tab === item.id ? ' is-active' : ''}`}
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={() => setTab(item.id)}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div ref={paneRef} class="ld-apple-settings-body">
            <div class="ld-apple-settings-pane-head">
              <h3>{activeTabMeta.label}</h3>
              <p>{activeTabMeta.desc}</p>
            </div>

            {tab === 'appearance' && (
              <>
                <div class="ld-apple-settings-group">
                  <SegRow
                    label="主题模式"
                    desc="在 Ceramic Light 与 Obsidian Dark 之间切换"
                    value={settings.theme}
                    options={THEME_OPTIONS}
                    onChange={(theme) => onUpdate({ theme })}
                  />
                  <ToggleRow
                    label="顶栏显示信任等级徽章（TL0–TL4）"
                    desc="在右上角头像旁显示当前账号的 Discourse 信任等级"
                    on={settings.showTopBarTrustLevel}
                    onChange={(showTopBarTrustLevel) => onUpdate({ showTopBarTrustLevel })}
                  />
                  <ToggleRow
                    label="省内存模式"
                    desc="关闭悬停预取与高频毛玻璃滤镜，缩小内存缓存上限"
                    on={settings.lowMemoryMode}
                    onChange={(lowMemoryMode) => onUpdate({ lowMemoryMode })}
                  />
                </div>

                <div class="ld-apple-settings-group">
                  <SegRow
                    label="列表信息密度"
                    desc="调整话题列表行高与视觉呼吸感"
                    value={settings.density}
                    options={DENSITY_OPTIONS}
                    onChange={(density) => onUpdate({ density })}
                  />
                  <SegRow
                    label="阅读视图形态"
                    desc="选择右侧纸张浮层或居中聚焦阅读"
                    value={settings.readerMode}
                    options={READER_OPTIONS}
                    onChange={(readerMode) => onUpdate({ readerMode })}
                  />
                  <SegRow
                    label="动效流畅档位"
                    desc="在丝滑弹簧物理曲线与极致迅捷响应之间切换"
                    value={settings.motionProfile}
                    options={MOTION_OPTIONS}
                    onChange={(motionProfile) => onUpdate({ motionProfile })}
                  />
                  <SegRow
                    label="正文字号缩放"
                    desc="调整阅读浮层帖子正文大小与行距"
                    value={settings.fontScale}
                    options={FONT_OPTIONS}
                    onChange={(fontScale) => onUpdate({ fontScale })}
                  />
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
              </>
            )}

            {tab === 'navigation' && (
              <section>
                <div class="ld-apple-settings-title">
                  顶部快捷版块（已固定 {settings.pinnedCategoryIds.length} 个）
                </div>
                <div class="ld-apple-settings-group" style={{ padding: '12px 14px' }}>
                  <div class="ld-apple-chip-row">
                    {parentCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        class={`ld-apple-chip-btn ${settings.pinnedCategoryIds.includes(cat.id) ? 'is-active' : ''}`}
                        onClick={() =>
                          onUpdate({ pinnedCategoryIds: toggleIdIn(settings.pinnedCategoryIds, cat.id) })
                        }
                      >
                        <span class="ld-apple-cat-dot" style={{ backgroundColor: `#${cat.color}` }} />
                        {cat.name}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {tab === 'reading' && (
              <div class="ld-apple-settings-group">
                <ToggleRow
                  label="同步 Discourse 阅读时长与已读进度"
                  desc="阅读话题时自动上报 /topics/timings，保持官方已读计数与 TL3 活跃统计准确"
                  on={settings.syncReadTimings}
                  onChange={(syncReadTimings) => onUpdate({ syncReadTimings })}
                />
                <ToggleRow
                  label="自动浏览遇盾时后台新开过盾验证页"
                  desc="触发 Cloudflare 盾时自动打开原站验证页，通过后自动关闭并续跑"
                  on={settings.autoOpenCfVerify}
                  onChange={(autoOpenCfVerify) => onUpdate({ autoOpenCfVerify })}
                />
                <ToggleRow
                  label="自动折叠超长代码块"
                  desc="超过 18 行的代码块默认折叠，点击可一键展开"
                  on={settings.autoFoldLongCode}
                  onChange={(autoFoldLongCode) => onUpdate({ autoFoldLongCode })}
                />
                <SegRow
                  label="默认导出 Markdown 范围"
                  desc="按 S 键或点击下载图标时包含的楼层范围"
                  value={settings.defaultMdExportMode}
                  options={EXPORT_OPTIONS}
                  onChange={(defaultMdExportMode) => onUpdate({ defaultMdExportMode })}
                />
              </div>
            )}

            {tab === 'stealth' && (
              <div class="ld-apple-settings-group">
                <ToggleRow
                  label="隐藏头像 (快捷键 Q)"
                  desc="隐藏话题列表与楼层中的所有用户头像"
                  on={settings.hideAvatars}
                  onChange={(hideAvatars) => onUpdate({ hideAvatars })}
                />
                <ToggleRow
                  label="隐藏表情 (快捷键 W)"
                  desc="将表情图片替换为 [alt] 文本"
                  on={settings.hideEmoji}
                  onChange={(hideEmoji) => onUpdate({ hideEmoji })}
                />
                <ToggleRow
                  label="隐藏楼内图片 (快捷键 E)"
                  desc="替换为 [图] 占位，点击可按需临时展开单张图片"
                  on={settings.hidePostImages}
                  onChange={(hidePostImages) => onUpdate({ hidePostImages })}
                />
                <ToggleRow
                  label="隐藏用户头衔与状态文案"
                  desc="减少楼层头部非核心视觉元素"
                  on={settings.hideUserTitles}
                  onChange={(hideUserTitles) => onUpdate({ hideUserTitles })}
                />
                <ToggleRow
                  label="防窥屏幕水印"
                  desc="在阅读界面叠加斜排半透明防窥水印"
                  on={settings.watermarkEnabled}
                  onChange={(watermarkEnabled) => onUpdate({ watermarkEnabled })}
                />
              </div>
            )}

            {tab === 'filters' && (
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
                    {parentCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        class={`ld-apple-chip-btn ${settings.mutedCategoryIds.includes(cat.id) ? 'is-active' : ''}`}
                        onClick={() =>
                          onUpdate({ mutedCategoryIds: toggleIdIn(settings.mutedCategoryIds, cat.id) })
                        }
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'shortcuts' && (
              <>
                <div
                  class="ld-apple-settings-group"
                  style={{
                    padding: '12px 14px',
                    fontSize: '12.5px',
                    color: 'var(--ld-text-secondary)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
                    gap: '9px',
                  }}
                >
                  {SHORTCUT_ITEMS.map(([keys, text]) => (
                    <div key={text}>
                      {keys.map((k, idx) => (
                        <span key={k}>
                          {idx > 0 ? ' / ' : ''}
                          <span class="ld-apple-kbd">{k}</span>
                        </span>
                      ))}{' '}
                      {text}
                    </div>
                  ))}
                </div>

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
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
