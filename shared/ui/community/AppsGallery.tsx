import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdCurrentUser, LdMiniApp } from '../../types/discourse';
import { fetchMiniApps, type MiniAppSort } from '../../services/community-api';
import { isAbortError } from '../../services/http';
import { getThemeRuntime, siteUrl } from '../../theme/runtime';
import { formatCompactCount } from '../../utils/format';

const APP_SORTS: ReadonlyArray<{ id: MiniAppSort; label: string }> = [
  { id: 'latest', label: '最新上线' },
  { id: 'hot', label: '热门使用' },
  { id: 'rating', label: '最高评分' },
];

export function AppsGallery({ user }: { user: LdCurrentUser | null }) {
  const prefix = getThemeRuntime().classPrefix;
  const c = (name: string) => `${prefix}-cp-${name}`;

  const [apps, setApps] = useState<LdMiniApp[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<MiniAppSort>('latest');
  const [query, setQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [tag, setTag] = useState('');
  const queryEpochRef = useRef(0);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    queryEpochRef.current += 1;
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setLoadingMore(false);
    const ctrl = new AbortController();
    const delay = query.trim() ? 240 : 0;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      void fetchMiniApps({ sort, q: query, page: 0, favorite: favOnly, tag, signal: ctrl.signal })
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setApps(res.apps);
          setTotal(res.total);
          setPage(res.page);
          setHasMore(res.apps.length < res.total && res.apps.length >= res.per_page);
        })
        .catch((err) => {
          if (!ctrl.signal.aborted && !isAbortError(err)) {
            setError(err instanceof Error ? err.message : '加载应用广场失败');
          }
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [sort, query, favOnly, tag]);

  useEffect(() => () => loadMoreAbortRef.current?.abort(), []);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    const epoch = queryEpochRef.current;
    loadMoreAbortRef.current?.abort();
    const ctrl = new AbortController();
    loadMoreAbortRef.current = ctrl;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await fetchMiniApps({
        sort,
        q: query,
        page: nextPage,
        favorite: favOnly,
        tag,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted || queryEpochRef.current !== epoch) return;
      setApps((prev) => {
        const seen = new Set(prev.map((a) => a.app_id));
        const merged = [...prev, ...res.apps.filter((a) => !seen.has(a.app_id))];
        setHasMore(merged.length < res.total && res.apps.length > 0);
        return merged;
      });
      setPage(nextPage);
    } catch (err) {
      if (!ctrl.signal.aborted && !isAbortError(err) && queryEpochRef.current === epoch) {
        setError(err instanceof Error ? err.message : '加载更多失败');
      }
    } finally {
      if (queryEpochRef.current === epoch) setLoadingMore(false);
    }
  };

  return (
    <>
      <div class={c('head')}>
        <div>
          <h1 class={c('h1')}>应用广场</h1>
          <p class={c('sub')}>
            发现 LINUX DO 社区创作的微应用与小游戏
            {total > 0 ? ` · 共 ${total} 个` : ''}
          </p>
        </div>
        {user && (
          <a class={c('pill')} href={siteUrl(`/u/${encodeURIComponent(user.username)}/apps`)}>
            我的微应用 ↗
          </a>
        )}
      </div>

      <div class={c('bar')}>
        <input
          type="search"
          class={c('in')}
          placeholder="搜索微应用名称、描述或标签…"
          aria-label="搜索微应用"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
        <div class={c('seg')}>
          {APP_SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              class={`${c('sbtn')}${sort === s.id ? ' is-active' : ''}`}
              onClick={() => setSort(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {user && (
          <button
            type="button"
            class={`${c('pill')}${favOnly ? ' is-active' : ''}`}
            aria-pressed={favOnly}
            onClick={() => setFavOnly((v) => !v)}
          >
            ★ 已收藏
          </button>
        )}
        {tag && (
          <button type="button" class={`${c('pill')} is-active`} onClick={() => setTag('')}>
            #{tag} ×
          </button>
        )}
      </div>

      {error && (
        <div class={c('state')} role="alert">
          <p>{error}</p>
        </div>
      )}

      {loading && apps.length === 0 ? (
        <div class={c('state')}>正在加载微应用广场…</div>
      ) : apps.length === 0 ? (
        <div class={c('state')}>没有找到符合条件的微应用</div>
      ) : (
        <>
          <div class={c('grid2')}>
            {apps.map((app) => (
              <article key={app.app_id} class={c('card')}>
                <div class={c('crow')}>
                  {app.icon_url ? (
                    <img
                      class={c('aico')}
                      src={app.icon_url}
                      alt=""
                      width={48}
                      height={48}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div class={c('aico')}>🧩</div>
                  )}
                  <div class={c('cmain')}>
                    <div class={c('ctitle')}>
                      <span>{app.name}</span>
                      {app.version && <span class={c('ver')}>v{app.version}</span>}
                    </div>
                    <div class={c('cmeta')}>
                      {app.author?.username && <span>@{app.author.username}</span>}
                      <span>· {formatCompactCount(app.usage_count)} 次使用</span>
                      {app.rating_average != null && app.rating_count > 0 && (
                        <span>
                          · ★ {app.rating_average.toFixed(1)} ({app.rating_count})
                        </span>
                      )}
                    </div>
                  </div>
                  <a
                    class={c('launch')}
                    href={siteUrl(`/apps/${encodeURIComponent(app.app_id)}`)}
                  >
                    启动 ↗
                  </a>
                </div>
                {app.description && <p class={c('cdesc')}>{app.description}</p>}
                {app.tags.length > 0 && (
                  <div class={c('trow')}>
                    {app.tags.slice(0, 5).map((t) => (
                      <button
                        key={t}
                        type="button"
                        class={`${c('tag')}${tag === t ? ' is-active' : ''}`}
                        onClick={() => setTag(tag === t ? '' : t)}
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
          {hasMore && (
            <div class={c('more')}>
              <button
                type="button"
                class={c('pill')}
                disabled={loadingMore}
                onClick={() => void loadMore()}
              >
                {loadingMore ? '加载中…' : `加载更多（已显示 ${apps.length}/${total}）`}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
