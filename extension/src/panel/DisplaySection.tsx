import type { LdSettings } from '../../../shared/types/discourse';
import { RangeRow, SectionHeader, SettingRow, StealthToggleCard, ToggleSwitch } from './components';

interface DisplaySectionProps {
  settings: LdSettings;
  busy: boolean;
  onPatch: (patch: Partial<LdSettings>) => Promise<void>;
  onTriggerAutoRead: () => void;
}

const APPEARANCE_OPTIONS: Array<{ value: LdSettings['theme']; label: string }> = [
  { value: 'auto', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

export function DisplaySection({
  settings,
  busy,
  onPatch,
  onTriggerAutoRead,
}: DisplaySectionProps) {
  const stealthActiveCount = [
    settings.hideAvatars,
    settings.hideEmoji,
    settings.hidePostImages,
    settings.hideUserTitles,
  ].filter(Boolean).length;

  return (
    <>
      <SectionHeader title="外观色调" />
      <div class="ext-group">
        <div class="ext-row">
          <div class="ext-row-label">
            <span class="ext-row-title">色彩模式</span>
            <span class="ext-row-hint">同步作用于主题界面与扩展面板</span>
          </div>
          <div class="ext-mini-seg" role="radiogroup" aria-label="色彩模式">
            {APPEARANCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={settings.theme === opt.value}
                class={`ext-mini-seg-btn${settings.theme === opt.value ? ' is-active' : ''}`}
                disabled={busy}
                onClick={() => void onPatch({ theme: opt.value })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <SectionHeader
        title="快捷隐身（支持动态快捷键）"
        badge={stealthActiveCount > 0 ? `${stealthActiveCount}/4 已启用` : undefined}
      />
      <div class="ext-stealth-grid">
        <StealthToggleCard
          label="隐藏头像"
          hint="列表与楼层无头像"
          kbd="Q"
          checked={settings.hideAvatars}
          disabled={busy}
          onToggle={() => void onPatch({ hideAvatars: !settings.hideAvatars })}
        />
        <StealthToggleCard
          label="隐藏表情"
          hint="替换为 [alt] 文本"
          kbd="W"
          checked={settings.hideEmoji}
          disabled={busy}
          onToggle={() => void onPatch({ hideEmoji: !settings.hideEmoji })}
        />
        <StealthToggleCard
          label="隐藏楼内图片"
          hint="[图] 占位 · 点击展开"
          kbd="E"
          checked={settings.hidePostImages}
          disabled={busy}
          onToggle={() => void onPatch({ hidePostImages: !settings.hidePostImages })}
        />
        <StealthToggleCard
          label="隐藏用户头衔"
          hint="隐藏 flair / 状态文案"
          checked={settings.hideUserTitles}
          disabled={busy}
          onToggle={() => void onPatch({ hideUserTitles: !settings.hideUserTitles })}
        />
      </div>

      <SectionHeader title="自动浏览与过盾" />
      <div class="ext-group">
        <SettingRow
          title="自动浏览控制面板"
          hint="支持当前话题 / 随机未读后台挂机"
          kbd="Alt+Shift+A"
        >
          <button
            type="button"
            class="ext-btn ext-btn-primary ext-btn-sm"
            onClick={onTriggerAutoRead}
          >
            打开
          </button>
        </SettingRow>
        <SettingRow
          title="触发盾时自动新开标签页过盾"
          hint="自动浏览遇盾时后台新开原站验证页，通过后自动续跑"
        >
          <ToggleSwitch
            checked={settings.autoOpenCfVerify}
            label="触发盾时自动新开标签页过盾"
            disabled={busy}
            onToggle={() => void onPatch({ autoOpenCfVerify: !settings.autoOpenCfVerify })}
          />
        </SettingRow>
      </div>

      <SectionHeader title="布局与排版" />
      <div class="ext-group">
        <SettingRow title="隐藏侧边栏" hint="腾出阅读空间" kbd="H">
          <ToggleSwitch
            checked={settings.hideSidebar}
            label="隐藏侧边栏"
            disabled={busy}
            onToggle={() => void onPatch({ hideSidebar: !settings.hideSidebar })}
          />
        </SettingRow>
        <SettingRow title="隐藏话题地图" hint="隐藏 topic-map 统计块">
          <ToggleSwitch
            checked={settings.hideTopicMap}
            label="隐藏话题地图"
            disabled={busy}
            onToggle={() => void onPatch({ hideTopicMap: !settings.hideTopicMap })}
          />
        </SettingRow>
        <SettingRow title="紧凑模式" hint="压缩列表与楼层间距">
          <ToggleSwitch
            checked={settings.compactMode}
            label="紧凑模式"
            disabled={busy}
            onToggle={() => void onPatch({ compactMode: !settings.compactMode })}
          />
        </SettingRow>
        <SettingRow title="宽屏模式" hint="占满视口宽度">
          <ToggleSwitch
            checked={settings.wideMode}
            label="宽屏模式"
            disabled={busy}
            onToggle={() => void onPatch({ wideMode: !settings.wideMode })}
          />
        </SettingRow>
        <RangeRow
          title="正文字号偏移"
          hint="-4px ~ +4px 零重载实时生效"
          valueLabel={`${settings.fontSizeOffset > 0 ? '+' : ''}${settings.fontSizeOffset}px`}
          min={-4}
          max={4}
          step={0.5}
          value={settings.fontSizeOffset}
          defaultValue={0}
          onChange={(v) => void onPatch({ fontSizeOffset: v })}
        />
        <RangeRow
          title="楼内图片最大宽度"
          hint="0 表示不限制，点击数值可重置"
          valueLabel={settings.imageMaxWidth ? `${settings.imageMaxWidth}px` : '不限'}
          min={0}
          max={960}
          step={40}
          value={settings.imageMaxWidth}
          defaultValue={0}
          onChange={(v) => void onPatch({ imageMaxWidth: v })}
        />
      </div>
    </>
  );
}
