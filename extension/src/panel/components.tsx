import type { ComponentChildren } from 'preact';
import { DEFAULT_LOGO_SMALL } from '../../../shared/theme/runtime';
import type { ExtensionThemeId, HostTabStatus } from '../types';

export const LOCAL_LOGO = './icons/linuxdo-logo.png';

export interface SessionProbeState {
  checking: boolean;
  tone?: 'ok' | 'warn';
  text?: string;
  cf?: boolean;
  origin?: string;
}

export function ThemeSwatch({ id }: { id: ExtensionThemeId }) {
  switch (id) {
    case 'apple-ui':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(145deg, #2c2c2e 0%, #141416 100%)',
            color: '#ffffff',
          }}
          aria-hidden="true"
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
            <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
          </svg>
        </span>
      );
    case 'lark':
      return (
        <span class="ext-swatch" style={{ background: '#ffffff' }} aria-hidden="true">
          <svg width="23" height="23" viewBox="0 0 32 32" fill="none">
            <path d="M5.5 7.2 15.8 14.3 11.4 20.5 4.2 11.1c-.7-.9-.3-2.2.8-2.7l.5-1.2Z" fill="#00D6B9" />
            <path d="M5.5 7.2c1.2-.5 2.7-.2 3.8.6l16.9 11.5c1.1.8.8 2.5-.5 2.9l-9.9 3.2-4.4-4.9 4.4-6.2L5.5 7.2Z" fill="#3370FF" />
            <path d="M11.4 20.5 15.8 25.4l-7.2 1.8c-1.3.3-2.5-.8-2.2-2.1l1.1-4.6h3.9Z" fill="#133C9A" />
          </svg>
        </span>
      );
    case 'word':
      return (
        <span class="ext-swatch" style={{ background: '#ffffff' }} aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
            <rect x="9" y="4" width="18" height="6" rx="1.5" fill="#41A5EE" />
            <rect x="9" y="10" width="18" height="6" fill="#2B7CD3" />
            <rect x="9" y="16" width="18" height="6" fill="#185ABD" />
            <rect x="9" y="22" width="18" height="6" rx="1.5" fill="#103F91" />
            <rect x="4" y="8" width="14" height="16" rx="2.2" fill="#185ABD" />
            <path
              d="M7.2 12.2h1.9l1.2 5.3 1.4-5.3h1.6l1.4 5.3 1.2-5.3h1.9l-2 7.8h-1.9l-1.4-5.1-1.4 5.1H9.2l-2-7.8Z"
              fill="#ffffff"
            />
          </svg>
        </span>
      );
    case 'excel':
      return (
        <span class="ext-swatch" style={{ background: '#ffffff' }} aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
            <rect x="9" y="4" width="9" height="6" rx="1.5" fill="#33C481" />
            <rect x="18" y="4" width="9" height="6" rx="1.5" fill="#21A366" />
            <rect x="9" y="10" width="9" height="6" fill="#21A366" />
            <rect x="18" y="10" width="9" height="6" fill="#107C41" />
            <rect x="9" y="16" width="9" height="6" fill="#107C41" />
            <rect x="18" y="16" width="9" height="6" fill="#185C37" />
            <rect x="9" y="22" width="18" height="6" rx="1.5" fill="#185C37" />
            <rect x="4" y="8" width="14" height="16" rx="2.2" fill="#107C41" />
            <path
              d="M8.1 12.2h2.2l1.7 2.9 1.7-2.9h2.1l-2.7 3.9 2.8 4h-2.2l-1.7-3-1.8 3H8l2.9-4-2.8-3.9Z"
              fill="#ffffff"
            />
          </svg>
        </span>
      );
    case 'wecom':
      return (
        <span class="ext-swatch" style={{ background: '#ffffff' }} aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
            <path
              d="M16 4.5C9.6 4.5 4.5 9.1 4.5 14.8c0 3 1.4 5.7 3.7 7.6l-1.1 4.1 4.3-1.9c1.4.4 3 .7 4.6.7 6.4 0 11.5-4.6 11.5-10.5S22.4 4.5 16 4.5Z"
              fill="#2E7CF6"
            />
            <circle cx="12.2" cy="12.8" r="1.7" fill="#ffffff" />
            <circle cx="16.2" cy="12.8" r="1.7" fill="#ffffff" />
            <circle cx="20.2" cy="12.8" r="1.7" fill="#00D084" />
            <circle cx="12.2" cy="17" r="1.7" fill="#ffffff" />
            <circle cx="16.2" cy="17" r="1.7" fill="#00D084" />
            <circle cx="20.2" cy="17" r="1.7" fill="#FFC53D" />
          </svg>
        </span>
      );
    case 'terminal':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(145deg, #1e1d1b 0%, #101012 100%)',
          }}
          aria-hidden="true"
        >
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
            <circle cx="7.5" cy="7.5" r="1.7" fill="#ff5f56" />
            <circle cx="12.5" cy="7.5" r="1.7" fill="#ffbd2e" />
            <circle cx="17.5" cy="7.5" r="1.7" fill="#27c93f" />
            <path
              d="M7.5 14.5 13 19l-5.5 4.5"
              stroke="#d97757"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <path
              d="M15.5 23.5h9"
              stroke="#7aa2f7"
              stroke-width="2.4"
              stroke-linecap="round"
            />
          </svg>
        </span>
      );
    default:
      return (
        <span class="ext-swatch" style={{ background: '#ffffff' }} aria-hidden="true">
          <img
            src={LOCAL_LOGO}
            alt="LINUX DO"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== DEFAULT_LOGO_SMALL) img.src = DEFAULT_LOGO_SMALL;
            }}
          />
        </span>
      );
  }
}

export function SectionHeader({
  title,
  badge,
}: {
  title: string;
  badge?: string | number;
}) {
  return (
    <div class="ext-section-head">
      <span class="ext-section-title">{title}</span>
      {badge !== undefined && badge !== '' && <span class="ext-section-badge">{badge}</span>}
    </div>
  );
}

export function ToggleSwitch({
  checked,
  label,
  disabled,
  onToggle,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      class={`ext-switch${checked ? ' is-on' : ''}`}
      disabled={disabled}
      onClick={onToggle}
    />
  );
}

export function SettingRow({
  title,
  hint,
  kbd,
  children,
}: {
  title: string;
  hint?: string;
  kbd?: string;
  children: ComponentChildren;
}) {
  return (
    <div class="ext-row">
      <div class="ext-row-label">
        <span class="ext-row-title">
          {title}
          {kbd && <kbd class="ext-kbd">{kbd}</kbd>}
        </span>
        {hint && <span class="ext-row-hint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export function StealthToggleCard({
  label,
  hint,
  kbd,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  hint: string;
  kbd?: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      class={`ext-stealth-card${checked ? ' is-on' : ''}`}
      onClick={onToggle}
    >
      <div class="ext-stealth-top">
        <span class="ext-stealth-name">{label}</span>
        {kbd && <kbd class="ext-kbd">{kbd}</kbd>}
      </div>
      <div class="ext-stealth-bottom">
        <span class="ext-stealth-hint">{hint}</span>
        <span class={`ext-mini-dot${checked ? ' is-on' : ''}`} aria-hidden="true" />
      </div>
    </button>
  );
}

export function RangeRow({
  title,
  hint,
  valueLabel,
  min,
  max,
  step,
  value,
  defaultValue,
  onChange,
}: {
  title: string;
  hint: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  defaultValue?: number;
  onChange: (next: number) => void;
}) {
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  const canReset = defaultValue !== undefined && value !== defaultValue;
  return (
    <div class="ext-row ext-row-range">
      <div class="ext-range-head">
        <div class="ext-row-label">
          <span class="ext-row-title">{title}</span>
          <span class="ext-row-hint">{hint}</span>
        </div>
        <button
          type="button"
          class={`ext-value-pill${canReset ? ' is-clickable' : ''}`}
          title={canReset ? '点击恢复默认值' : undefined}
          onClick={() => {
            if (canReset && defaultValue !== undefined) onChange(defaultValue);
          }}
        >
          {valueLabel}
        </button>
      </div>
      <input
        class="ext-range ext-range-full"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--range-pct': `${pct}%` } as Record<string, string>}
        onInput={(e) => onChange(Number((e.target as HTMLInputElement).value))}
      />
    </div>
  );
}

export function LiveHostBanner({
  tabCtx,
  toggleShortcut,
  onToggleHost,
}: {
  tabCtx: HostTabStatus;
  toggleShortcut: string;
  onToggleHost: () => void;
}) {
  if (tabCtx.kind !== 'host') return null;
  return (
    <section class="ext-live-strip" data-context-kind="host">
      <div class="ext-live-strip-info">
        <span class={`ext-live-dot${tabCtx.mounted ? ' is-live' : ''}`} aria-hidden="true" />
        <div class="ext-live-strip-copy">
          <span class="ext-live-strip-title">{tabCtx.hostLabel || '真实办公站点'}</span>
          <span class="ext-live-strip-sub">
            {tabCtx.mounted ? '无壳穿插中 · Esc / Alt+B 瞬回' : `休眠中 · ${toggleShortcut} 穿插`}
          </span>
        </div>
      </div>
      <button
        type="button"
        class={`ext-btn ext-btn-sm${tabCtx.mounted ? '' : ' ext-btn-primary'}`}
        onClick={onToggleHost}
      >
        {tabCtx.mounted ? '退出穿插' : '开启穿插'}
      </button>
    </section>
  );
}

export function CfAlertBanner({
  sessionProbe,
  onOpenCfVerify,
}: {
  sessionProbe: SessionProbeState;
  onOpenCfVerify: () => void;
}) {
  if (!sessionProbe.cf) return null;
  return (
    <section class="ext-cf-strip">
      <span class="ext-session-dot" aria-hidden="true" />
      <span class="ext-cf-strip-text">{sessionProbe.text || '需完成 Cloudflare 验证'}</span>
      <button type="button" class="ext-btn ext-btn-sm ext-btn-primary" onClick={onOpenCfVerify}>
        去验证
      </button>
    </section>
  );
}
