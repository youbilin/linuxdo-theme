import type { LdFeedKind } from '@ld-shared/types/discourse';
import { formatSubcategoryLabel, type CategoryHierarchy } from '@ld-shared/utils/categories';
import { langExt, sanitizeSlug, type CodeLang } from '../codeDisguise';

interface WorkspaceTreeProps {
  feedKind: LdFeedKind;
  activeCategoryId: number | null;
  activeTopicId: number | null;
  lang: CodeLang;
  categoryHierarchy: CategoryHierarchy;
  unreadTotal: number;
  onSelectFeed: (kind: LdFeedKind) => void;
  onSelectCategory: (categoryId: number) => void;
  onOpenInbox: () => void;
}

const FEED_FILES: Array<{ kind: LdFeedKind; base: string }> = [
  { kind: 'latest', base: 'latest' },
  { kind: 'new', base: 'new_queue' },
  { kind: 'unread', base: 'unread_diff' },
  { kind: 'top', base: 'top_hotpath' },
  { kind: 'bookmarks', base: 'pinned_refs' },
];

export function WorkspaceTree({
  feedKind,
  activeCategoryId,
  activeTopicId,
  lang,
  categoryHierarchy,
  unreadTotal,
  onSelectFeed,
  onSelectCategory,
  onOpenInbox,
}: WorkspaceTreeProps) {
  const ext = langExt(lang);

  return (
    <aside class="ld-term-explorer" aria-label="Workspace Explorer">
      <div class="ld-term-exp-head">
        <span>EXPLORER</span>
        <span class="ld-term-exp-branch">main*</span>
      </div>

      <div class="ld-term-exp-scroll">
        <div class="ld-term-exp-dir">▾ src/feeds/</div>
        {FEED_FILES.map((item) => {
          const active = !activeCategoryId && feedKind === item.kind && !activeTopicId;
          return (
            <button
              key={item.kind}
              type="button"
              class={`ld-term-exp-item${active ? ' is-active' : ''}`}
              onClick={() => onSelectFeed(item.kind)}
            >
              <span class="ld-term-exp-glyph">{active ? '●' : '○'}</span>
              <span class="ld-term-exp-name">
                {item.base}.{ext}
              </span>
            </button>
          );
        })}

        {activeTopicId && (
          <>
            <div class="ld-term-exp-dir" style={{ marginTop: '10px' }}>
              ▾ buffers/
            </div>
            <div class="ld-term-exp-item is-active">
              <span class="ld-term-exp-glyph">M</span>
              <span class="ld-term-exp-name">
                session_{activeTopicId}.{ext}
              </span>
            </div>
          </>
        )}

        <div class="ld-term-exp-dir" style={{ marginTop: '10px' }}>
          ▾ src/modules/
        </div>
        {categoryHierarchy.parents.slice(0, 16).map((parent) => {
          const children = categoryHierarchy.childrenByParent.get(parent.id) || [];
          const isParentActive = activeCategoryId === parent.id;
          const isChildActive = children.some((c) => c.id === activeCategoryId);
          const expanded = isParentActive || isChildActive;
          const slug = sanitizeSlug(parent.slug || parent.name, `mod_${parent.id}`);
          return (
            <div key={parent.id} class="ld-term-exp-group">
              <button
                type="button"
                class={`ld-term-exp-item${isParentActive ? ' is-active' : ''}`}
                title={parent.name}
                onClick={() => onSelectCategory(parent.id)}
              >
                <span class="ld-term-exp-glyph">{expanded ? '▾' : '▸'}</span>
                <span class="ld-term-exp-name">{slug}/</span>
                <span class="ld-term-exp-tag">{parent.name}</span>
              </button>
              {expanded && children.length > 0 && (
                <div class="ld-term-exp-children">
                  {children.map((sub) => {
                    const subActive = activeCategoryId === sub.id;
                    const label = formatSubcategoryLabel(sub, parent);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        class={`ld-term-exp-item ld-term-exp-sub${subActive ? ' is-active' : ''}`}
                        title={sub.name}
                        onClick={() => onSelectCategory(sub.id)}
                      >
                        <span class="ld-term-exp-glyph">├</span>
                        <span class="ld-term-exp-name">
                          {sanitizeSlug(sub.slug || label, `sub_${sub.id}`)}.{ext}
                        </span>
                        <span class="ld-term-exp-tag">{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div class="ld-term-exp-foot">
        <div class="ld-term-exp-git-head">GIT STATUS</div>
        <div class="ld-term-exp-git-row">
          <span class="ld-term-git-m">M</span>
          <span>runtime/dispatch.{ext}</span>
        </div>
        <button
          type="button"
          class={`ld-term-exp-git-btn${unreadTotal > 0 ? ' is-hot' : ''}`}
          onClick={onOpenInbox}
        >
          <span class="ld-term-git-a">{unreadTotal > 0 ? '!' : '✓'}</span>
          <span>
            inbox/events.log{unreadTotal > 0 ? ` (+${unreadTotal})` : ''}
          </span>
        </button>
      </div>
    </aside>
  );
}
