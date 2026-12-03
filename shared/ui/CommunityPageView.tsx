import { useEffect, useMemo, useState } from 'preact/hooks';
import type {
  LdAboutResponse,
  LdBadgesResponse,
  LdCategory,
  LdCommunityPage,
  LdCurrentUser,
  LdGroupItem,
  LdLeaderboardResponse,
  LdTagDirectoryItem,
  LdTopPeriod,
} from '../types/discourse';
import {
  fetchAboutInfo,
  fetchAllTags,
  fetchBadges,
  fetchGroups,
  fetchLeaderboard,
} from '../services/community-api';
import { isAbortError } from '../services/http';
import { getThemeRuntime, siteUrl } from '../theme/runtime';
import { formatCompactCount, resolveAvatarUrl, stripHtml } from '../utils/format';
import { AppsGallery } from './community/AppsGallery';

export interface CommunityPageViewProps {
  page: LdCommunityPage;
  user: LdCurrentUser | null;
  categories: LdCategory[];
  onBackToFeed: () => void;
  onSelectCategory: (categoryId: number) => void;
  onSelectTag: (slug: string) => void;
  onOpenProfile?: (username: string) => void;
  onSwitchPage: (page: LdCommunityPage) => void;
}

const PAGE_TABS: ReadonlyArray<{ id: LdCommunityPage; label: string }> = [
  { id: 'apps', label: '应用广场' },
  { id: 'leaderboard', label: '排行榜' },
  { id: 'badges', label: '徽章' },
  { id: 'tags', label: '标签' },
  { id: 'categories', label: '版块' },
  { id: 'groups', label: '群组' },
  { id: 'about', label: '关于' },
];

const LB_PERIODS: ReadonlyArray<{ id: LdTopPeriod; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'yearly', label: '年度' },
  { id: 'quarterly', label: '季度' },
  { id: 'monthly', label: '本月' },
  { id: 'weekly', label: '本周' },
  { id: 'daily', label: '今日' },
];

const BADGE_TIERS: ReadonlyArray<{ id: number | 'all' | 'mine'; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 1, label: '金质' },
  { id: 2, label: '银质' },
  { id: 3, label: '铜质' },
  { id: 'mine', label: '已获得' },
];

const STAT_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['topics_count', '总话题'],
  ['posts_count', '总帖子'],
  ['users_count', '社区用户'],
  ['active_users_last_day', '今日活跃'],
  ['active_users_7_days', '7 日活跃'],
  ['active_users_30_days', '30 日活跃'],
  ['topics_last_day', '今日新帖'],
  ['posts_last_day', '今日回复'],
];

/**
 * Shared themed renderer for LINUX DO community pages:
 * `/apps`, `/leaderboard`, `/badges`, `/tags`, `/categories`, `/g`, `/about`.
 */
export function CommunityPageView({
  page,
  user,
  categories,
  onBackToFeed,
  onSelectCategory,
  onSelectTag,
  onOpenProfile,
  onSwitchPage,
}: CommunityPageViewProps) {
  const prefix = getThemeRuntime().classPrefix;
  const c = (name: string) => `${prefix}-cp-${name}`;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lbPeriod, setLbPeriod] = useState<LdTopPeriod>('all');
  const [lb, setLb] = useState<LdLeaderboardResponse | null>(null);
  const [badgesData, setBadgesData] = useState<LdBadgesResponse | null>(null);
  const [badgeTier, setBadgeTier] = useState<number | 'all' | 'mine'>('all');
  const [badgeQuery, setBadgeQuery] = useState('');
  const [tagsList, setTagsList] = useState<LdTagDirectoryItem[]>([]);
  const [tagQuery, setTagQuery] = useState('');
  const [groups, setGroups] = useState<LdGroupItem[]>([]);
  const [about, setAbout] = useState<LdAboutResponse | null>(null);

  useEffect(() => {
    if (page === 'apps' || page === 'categories') return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);

    const req =
      page === 'leaderboard'
        ? fetchLeaderboard({ period: lbPeriod, signal: ctrl.signal }).then((d) => setLb(d))
        : page === 'badges'
          ? fetchBadges(ctrl.signal).then((d) => setBadgesData(d))
          : page === 'tags'
            ? fetchAllTags(ctrl.signal).then((d) => setTagsList(d))
            : page === 'groups'
              ? fetchGroups(ctrl.signal).then((d) => setGroups(d))
              : fetchAboutInfo(ctrl.signal).then((d) => setAbout(d));

    void req
      .catch((err) => {
        if (!ctrl.signal.aborted && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : '页面加载失败');
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [page, lbPeriod]);

  const filteredBadges = useMemo(() => {
    if (!badgesData) return [];
    const q = badgeQuery.trim().toLowerCase();
    return badgesData.badges.filter((b) => {
      if (badgeTier === 'mine' && !b.has_badge) return false;
      if (typeof badgeTier === 'number' && b.badge_type_id !== badgeTier) return false;
      if (q && !`${b.name} ${b.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [badgesData, badgeTier, badgeQuery]);

  const badgeGroups = useMemo(() => {
    if (!badgesData) return [];
    const map = new Map<number, typeof filteredBadges>();
    for (const b of filteredBadges) {
      const arr = map.get(b.badge_grouping_id) || [];
      arr.push(b);
      map.set(b.badge_grouping_id, arr);
    }
    return badgesData.groupings
      .map((g) => ({ ...g, items: map.get(g.id) || [] }))
      .filter((g) => g.items.length > 0);
  }, [badgesData, filteredBadges]);

  const filteredTags = useMemo(() => {
    const q = tagQuery.trim().toLowerCase();
    const list = q ? tagsList.filter((t) => t.name.toLowerCase().includes(q)) : tagsList;
    return list.slice(0, 240);
  }, [tagsList, tagQuery]);

  const categoryTree = useMemo(() => {
    const parents = categories
      .filter((cat) => cat.parent_category_id === null)
      .sort((a, b) => b.topic_count - a.topic_count);
    const byParent = new Map<number, LdCategory[]>();
    for (const cat of categories) {
      if (cat.parent_category_id !== null) {
        const arr = byParent.get(cat.parent_category_id) || [];
        arr.push(cat);
        byParent.set(cat.parent_category_id, arr);
      }
    }
    return parents.map((p) => ({
      parent: p,
      children: (byParent.get(p.id) || []).sort((a, b) => b.topic_count - a.topic_count),
    }));
  }, [categories]);

  const nativeHref = page === 'groups' ? siteUrl('/g') : siteUrl(`/${page}`);

  return (
    <div class={c('wrap')} data-ld-part="community-page">
      <div class={c('top')}>
        <button type="button" class={c('back')} onClick={onBackToFeed}>
          ← 返回话题流
        </button>
        <div class={c('tbar')} role="tablist" aria-label="社区功能页">
          {PAGE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={page === t.id}
              class={`${c('tab')}${page === t.id ? ' is-active' : ''}`}
              onClick={() => onSwitchPage(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <a class={c('ext')} href={nativeHref} target="_blank" rel="noopener noreferrer">
          原站打开 ↗
        </a>
      </div>

      {page !== 'apps' && error && (
        <div class={c('state')} role="alert">
          <p>{error}</p>
        </div>
      )}

      {page === 'apps' && <AppsGallery user={user} />}

      {page === 'leaderboard' && (
        <>
          <div class={c('head')}>
            <div>
              <h1 class={c('h1')}>{lb?.name || '社区声望排行榜'}</h1>
              <p class={c('sub')}>基于社区贡献与互动计算的 Gamification 积分榜单</p>
            </div>
            <div class={c('seg')}>
              {LB_PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  class={`${c('sbtn')}${lbPeriod === p.id ? ' is-active' : ''}`}
                  onClick={() => setLbPeriod(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {lb?.personal && (
            <div class={c('me')}>
              <span class={c('rank')}>#{lb.personal.position}</span>
              <img
                class={c('ava')}
                src={resolveAvatarUrl(lb.personal.user.avatar_template, 72)}
                alt=""
                width={34}
                height={34}
              />
              <div class={c('cmain')}>
                <strong>我的排名 · @{lb.personal.user.username}</strong>
                <span class={c('cmeta')}>当前周期积分</span>
              </div>
              <strong class={c('score')}>
                {lb.personal.user.total_score.toLocaleString('en-US')}
              </strong>
            </div>
          )}

          {loading && !lb ? (
            <div class={c('state')}>正在加载排行榜…</div>
          ) : (
            <div class={c('list')}>
              {(lb?.users || []).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  class={c('lrow')}
                  onClick={() => onOpenProfile?.(u.username)}
                >
                  <span class={c('rank')}>
                    {u.position === 1
                      ? '🥇'
                      : u.position === 2
                        ? '🥈'
                        : u.position === 3
                          ? '🥉'
                          : `#${u.position}`}
                  </span>
                  <img
                    class={c('ava')}
                    src={resolveAvatarUrl(u.avatar_template, 72)}
                    alt=""
                    width={32}
                    height={32}
                    loading="lazy"
                    decoding="async"
                  />
                  <div class={c('cmain')}>
                    <span class={c('ctitle')}>
                      {u.name ? `${u.name} ` : ''}
                      <span class={c('cmeta')}>@{u.username}</span>
                    </span>
                  </div>
                  <strong class={c('score')}>{u.total_score.toLocaleString('en-US')}</strong>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {page === 'badges' && (
        <>
          <div class={c('head')}>
            <div>
              <h1 class={c('h1')}>社区徽章</h1>
              <p class={c('sub')}>
                记录社区里程碑与荣誉成就
                {badgesData ? ` · 共 ${badgesData.badges.length} 枚` : ''}
              </p>
            </div>
          </div>

          <div class={c('bar')}>
            <input
              type="search"
              class={c('in')}
              placeholder="搜索徽章名称或获取条件…"
              aria-label="搜索徽章"
              value={badgeQuery}
              onInput={(e) => setBadgeQuery((e.target as HTMLInputElement).value)}
            />
            <div class={c('seg')}>
              {BADGE_TIERS.map((t) => (
                <button
                  key={String(t.id)}
                  type="button"
                  class={`${c('sbtn')}${badgeTier === t.id ? ' is-active' : ''}`}
                  onClick={() => setBadgeTier(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {loading && !badgesData ? (
            <div class={c('state')}>正在加载社区徽章…</div>
          ) : badgeGroups.length === 0 ? (
            <div class={c('state')}>没有匹配的徽章</div>
          ) : (
            badgeGroups.map((grp) => (
              <section key={grp.id} class={c('sec')}>
                <h2 class={c('h2')}>{grp.name}</h2>
                <div class={c('grid3')}>
                  {grp.items.map((b) => (
                    <a
                      key={b.id}
                      class={`${c('card')}${b.has_badge ? ' is-owned' : ''}`}
                      href={siteUrl(`/badges/${b.id}/${encodeURIComponent(b.slug || 'badge')}`)}
                    >
                      <div class={c('crow')}>
                        {b.image_url ? (
                          <img
                            class={c('bico')}
                            src={siteUrl(b.image_url)}
                            alt=""
                            width={32}
                            height={32}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <span class={c('bdot')}>
                            {b.badge_type_id === 1 ? '🥇' : b.badge_type_id === 2 ? '🥈' : '🥉'}
                          </span>
                        )}
                        <div class={c('cmain')}>
                          <div class={c('ctitle')}>
                            <span>{b.name}</span>
                            {b.has_badge && <span class={c('ver')}>✓ 已获得</span>}
                          </div>
                          <div class={c('cmeta')}>{formatCompactCount(b.grant_count)} 人已获得</div>
                        </div>
                      </div>
                      {b.description && <p class={c('cdesc')}>{stripHtml(b.description)}</p>}
                    </a>
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}

      {page === 'tags' && (
        <>
          <div class={c('head')}>
            <div>
              <h1 class={c('h1')}>全部标签</h1>
              <p class={c('sub')}>
                点击任意标签直接浏览对应话题流
                {tagsList.length > 0 ? ` · 共 ${tagsList.length} 个标签` : ''}
              </p>
            </div>
            <input
              type="search"
              class={c('in')}
              style={{ maxWidth: '280px' }}
              placeholder="筛选标签…"
              aria-label="筛选标签"
              value={tagQuery}
              onInput={(e) => setTagQuery((e.target as HTMLInputElement).value)}
            />
          </div>

          {loading && tagsList.length === 0 ? (
            <div class={c('state')}>正在加载标签列表…</div>
          ) : (
            <div class={c('cloud')}>
              {filteredTags.map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  class={c('tchip')}
                  onClick={() => onSelectTag(t.slug)}
                  title={t.description || `#${t.name}`}
                >
                  <span>#{t.name}</span>
                  <span class={c('cmeta')}>{formatCompactCount(t.count)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {page === 'categories' && (
        <>
          <div class={c('head')}>
            <div>
              <h1 class={c('h1')}>全部版块</h1>
              <p class={c('sub')}>LINUX DO 社区 {categories.length} 个版块与子分类总览</p>
            </div>
          </div>
          <div class={c('grid2')}>
            {categoryTree.map(({ parent, children }) => (
              <div key={parent.id} class={c('card')}>
                <button
                  type="button"
                  class={c('crow')}
                  style={{ width: '100%', textAlign: 'left', border: 0, background: 'none', cursor: 'pointer', padding: 0 }}
                  onClick={() => onSelectCategory(parent.id)}
                >
                  <span class={c('cdot')} style={{ backgroundColor: `#${parent.color}` }} />
                  <div class={c('cmain')}>
                    <div class={c('ctitle')}>{parent.name}</div>
                    <div class={c('cmeta')}>{formatCompactCount(parent.topic_count)} 话题</div>
                  </div>
                </button>
                {parent.description_text && <p class={c('cdesc')}>{parent.description_text}</p>}
                {children.length > 0 && (
                  <div class={c('trow')}>
                    {children.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        class={c('tag')}
                        onClick={() => onSelectCategory(sub.id)}
                      >
                        {sub.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {page === 'groups' && (
        <>
          <div class={c('head')}>
            <div>
              <h1 class={c('h1')}>社区群组</h1>
              <p class={c('sub')}>公开群组与兴趣小组</p>
            </div>
          </div>
          {loading && groups.length === 0 ? (
            <div class={c('state')}>正在加载群组…</div>
          ) : (
            <div class={c('grid2')}>
              {groups.map((g) => (
                <a
                  key={g.id}
                  class={c('card')}
                  href={siteUrl(`/g/${encodeURIComponent(g.name)}`)}
                >
                  <div class={c('crow')}>
                    <div class={c('cmain')}>
                      <div class={c('ctitle')}>
                        <span>{g.full_name || g.name}</span>
                        {g.is_group_user && <span class={c('ver')}>已加入</span>}
                      </div>
                      <div class={c('cmeta')}>
                        @{g.name} · {formatCompactCount(g.user_count)} 成员
                      </div>
                    </div>
                    <span class={c('launch')}>详情 ↗</span>
                  </div>
                  {g.bio_excerpt && <p class={c('cdesc')}>{stripHtml(g.bio_excerpt)}</p>}
                </a>
              ))}
            </div>
          )}
        </>
      )}

      {page === 'about' && (
        <>
          <div class={c('head')}>
            <div>
              <h1 class={c('h1')}>{about?.title || '关于 LINUX DO'}</h1>
              <p class={c('sub')}>{about?.description || '新的理想型社区'}</p>
            </div>
          </div>
          {loading && !about ? (
            <div class={c('state')}>正在加载社区概况…</div>
          ) : about ? (
            <>
              <div class={c('kgrid')}>
                {STAT_LABELS.filter(([k]) => typeof about.stats[k] === 'number').map(([k, label]) => (
                  <div key={k} class={c('kpi')}>
                    <strong>{formatCompactCount(about.stats[k])}</strong>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              {about.staff.length > 0 && (
                <section class={c('sec')}>
                  <h2 class={c('h2')}>社区管理团队</h2>
                  <div class={c('grid3')}>
                    {about.staff.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        class={c('card')}
                        style={{ textAlign: 'left', cursor: 'pointer' }}
                        onClick={() => onOpenProfile?.(u.username)}
                      >
                        <div class={c('crow')}>
                          <img
                            class={c('ava')}
                            src={resolveAvatarUrl(u.avatar_template, 72)}
                            alt=""
                            width={36}
                            height={36}
                            loading="lazy"
                            decoding="async"
                          />
                          <div class={c('cmain')}>
                            <div class={c('ctitle')}>{u.name || u.username}</div>
                            <div class={c('cmeta')}>
                              @{u.username}
                              {u.title ? ` · ${u.title}` : ''}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
