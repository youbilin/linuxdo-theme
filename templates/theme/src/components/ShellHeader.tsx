import { memo } from 'preact/compat';
import type { LdCategory, LdCurrentUser, LdFeedKind, LdTopPeriod } from '@ld-shared/types/discourse';
import { getThemeRuntime } from '@ld-shared/theme/runtime';

interface ShellHeaderProps {
  user: LdCurrentUser | null;
  categories: LdCategory[];
  feedKind: LdFeedKind;
  activeCategoryId: number | null;
  activeTagSlug?: string;
  topPeriod: LdTopPeriod;
  unreadTotal: number;
  resolvedTheme: 'light' | 'dark';
  onSelectFeed: (kind: LdFeedKind, categoryId?: number | null, tagSlug?: string, period?: LdTopPeriod) => void;
  onToggleTheme: () => void;
  onSettings: () => void;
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
 * Deliberately plain: this is the seam where a new theme puts its own brand
 * treatment. Only the data flow (session, unread badge, feed tabs) is fixed.
 */
export const ShellHeader = memo(function ShellHeader({
  user,
  categories,
  feedKind,
  activeCategoryId,
  activeTagSlug,
  topPeriod,
  unreadTotal,
  resolvedTheme,
  onSelectFeed,
  onToggleTheme,
  onSettings,
}: ShellHeaderProps) {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const pinned = categories
    .filter((c) => c.parent_category_id === null && c.topic_count > 0)
    .slice(0, 4);

  return (
    <header class={`${prefix}-header`}>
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
            class={`${prefix}-tab ${feedKind === tab.kind ? 'is-active' : ''}`}
            aria-current={feedKind === tab.kind ? 'page' : undefined}
            onClick={() => onSelectFeed(tab.kind, null)}
          >
            {tab.label}
          </button>
        ))}
        {pinned.map((cat) => (
          <button
            key={cat.id}
            type="button"
            class={`${prefix}-tab ${activeCategoryId === cat.id ? 'is-active' : ''}`}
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
              class={`${prefix}-period ${topPeriod === item.value ? 'is-active' : ''}`}
              aria-pressed={topPeriod === item.value}
              onClick={() => onSelectFeed('top', null, undefined, item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div class={`${prefix}-actions`}>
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
        <button type="button" class={`${prefix}-icon-btn`} onClick={onSettings} aria-label="设置">
          ⚙
        </button>
        {user ? (
          <span class={`${prefix}-user`}>{user.username}</span>
        ) : (
          <a class={`${prefix}-login`} href="/login">
            登录
          </a>
        )}
      </div>
    </header>
  );
});
