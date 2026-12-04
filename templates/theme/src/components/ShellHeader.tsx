import { memo } from '@ld-shared/utils/memo';
import { useRef } from 'preact/hooks';
import type {
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdSettings,
  LdTopPeriod,
} from '@ld-shared/types/discourse';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { formatTrustLevel } from '@ld-shared/utils/format';

interface ShellHeaderProps {
  user: LdCurrentUser | null;
  categories: LdCategory[];
  settings: LdSettings;
  feedKind: LdFeedKind;
  activeCategoryId: number | null;
  activeTagSlug?: string;
  topPeriod: LdTopPeriod;
  unreadTotal: number;
  resolvedTheme: 'light' | 'dark';
  refreshing?: boolean;
  hasSites?: boolean;
  hasSearch?: boolean;
  onSelectFeed: (
    kind: LdFeedKind,
    categoryId?: number | null,
    tagSlug?: string,
    period?: LdTopPeriod
  ) => void;
  onOpenSearch?: () => void;
  onOpenSites?: (anchorRect?: DOMRect) => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

const PRIMARY_TABS: Array<{ kind: LdFeedKind; label: string }> = [
  { kind: 'latest', label: '最新' },
  { kind: 'top', label: '热门' },
  { kind: 'new', label: '新帖' },
  { kind: 'unread', label: '未读' },
];

const TOP_PERIODS: Array<{ value: LdTopPeriod; label: string }> = [
  { value: 'daily', label: '今日' },
  { value: 'weekly', label: '本周' },
  { value: 'monthly', label: '本月' },
  { value: 'all', label: '全部' },
];

/**
 * Modular shell header: brand, primary tabs, pinned categories, quick search,
 * LINUX DO sub-site & custom jump launcher, theme switch, and settings trigger.
 */
export const ShellHeader = memo(function ShellHeader({
  user,
  categories,
  settings,
  feedKind,
  activeCategoryId,
  activeTagSlug,
  topPeriod,
  unreadTotal,
  resolvedTheme,
  hasSites = true,
  hasSearch = true,
  onSelectFeed,
  onOpenSearch,
  onOpenSites,
  onToggleTheme,
  onOpenSettings,
}: ShellHeaderProps) {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const sitesBtnRef = useRef<HTMLButtonElement>(null);

  const pinnedIds = new Set(settings.pinnedCategoryIds);
  const pinned = categories
    .filter((c) => c.parent_category_id === null && pinnedIds.has(c.id))
    .slice(0, 6);
  const trust = user ? formatTrustLevel(user.trust_level) : null;

  return (
    <header class={`${prefix}-header`} data-ld-part="topbar">
      <button
        type="button"
        class={`${prefix}-brand`}
        onClick={() => onSelectFeed('latest', null)}
        title={`返回 ${runtime.brand.name} 最新话题`}
      >
        <img src={runtime.brand.logoSmall} alt="" width={24} height={24} />
        <span>{runtime.brand.name}</span>
      </button>

      <nav class={`${prefix}-tabs`} aria-label="主导航">
        {PRIMARY_TABS.map((tab) => (
          <button
            key={tab.kind}
            type="button"
            class={`${prefix}-tab${feedKind === tab.kind ? ' is-active' : ''}`}
            aria-current={feedKind === tab.kind ? 'page' : undefined}
            onClick={() => onSelectFeed(tab.kind, null)}
          >
            {tab.label}
          </button>
        ))}
        {settings.layoutMode !== 'sidebar' &&
          pinned.map((cat) => (
            <button
              key={cat.id}
              type="button"
              class={`${prefix}-tab${activeCategoryId === cat.id ? ' is-active' : ''}`}
              aria-current={activeCategoryId === cat.id ? 'page' : undefined}
              onClick={() => onSelectFeed('category', cat.id)}
            >
              {cat.name}
            </button>
          ))}
        {activeTagSlug && (
          <span class={`${prefix}-tab is-active`} aria-current="page">
            #{activeTagSlug}
          </span>
        )}
      </nav>

      {feedKind === 'top' && (
        <div class={`${prefix}-periods`} role="group" aria-label="热门时间范围">
          {TOP_PERIODS.map((item) => (
            <button
              key={item.value}
              type="button"
              class={`${prefix}-period${topPeriod === item.value ? ' is-active' : ''}`}
              aria-pressed={topPeriod === item.value}
              onClick={() => onSelectFeed('top', null, undefined, item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div class={`${prefix}-actions`}>
        {hasSearch && onOpenSearch && (
          <button
            type="button"
            class={`${prefix}-pill-btn`}
            data-ld-part="spotlight-trigger"
            onClick={onOpenSearch}
            title="全局搜索 (⌘K 或 /)"
            aria-label="全局搜索"
          >
            <span>搜索</span>
            <kbd class={`${prefix}-kbd`}>⌘K</kbd>
          </button>
        )}

        {hasSites && onOpenSites && (
          <button
            ref={sitesBtnRef}
            type="button"
            class={`${prefix}-pill-btn`}
            data-ld-part="site-launcher-trigger"
            onClick={() => onOpenSites(sitesBtnRef.current?.getBoundingClientRect())}
            title="LINUX DO 生态子站与自定义跳转"
            aria-label="生态子站与自定义跳转"
          >
            <span>子站</span>
          </button>
        )}

        {user && settings.showTopBarTrustLevel && trust && (
          <span class={`${prefix}-trust`} title={trust.label}>
            {trust.short}
          </span>
        )}
        <button
          type="button"
          class={`${prefix}-icon-btn`}
          onClick={onToggleTheme}
          aria-label={resolvedTheme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
          title="切换明暗主题 (T)"
        >
          {resolvedTheme === 'dark' ? '☀' : '☾'}
        </button>
        {user && unreadTotal > 0 && (
          <span class={`${prefix}-badge`} title={`${unreadTotal} 条未读通知`}>
            {unreadTotal > 99 ? '99+' : unreadTotal}
          </span>
        )}
        <button
          type="button"
          class={`${prefix}-icon-btn`}
          onClick={onOpenSettings}
          aria-label="偏好设置"
          title="偏好设置"
          data-ld-part="settings-trigger"
        >
          ⚙
        </button>
        {user ? (
          <span class={`${prefix}-user`} data-ld-part="account-button">
            {user.username}
          </span>
        ) : (
          <a class={`${prefix}-login`} href="/login">
            登录
          </a>
        )}
      </div>
    </header>
  );
});
