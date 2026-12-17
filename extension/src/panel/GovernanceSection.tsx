import { useState } from 'preact/hooks';
import type { KeywordFilterRule, LdSettings, LdUserMarkTag } from '../../../shared/types/discourse';
import { validateKeywordPattern } from '../../../shared/services/filters';
import { RangeRow, SectionHeader } from './components';

interface GovernanceSectionProps {
  settings: LdSettings;
  disabled: boolean;
  onPatch: (patch: Partial<LdSettings>) => Promise<void>;
  onStatus: (msg: string) => void;
  renderToggle: (label: string, hint: string, key: keyof LdSettings) => preact.JSX.Element;
}

const MARK_COLORS = ['#0071e3', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#5856d6'];

export function GovernanceSection({
  settings,
  disabled,
  onPatch,
  onStatus,
  renderToggle,
}: GovernanceSectionProps) {
  const [watchDraft, setWatchDraft] = useState('');
  const [muteDraft, setMuteDraft] = useState('');
  const [banDraft, setBanDraft] = useState('');
  const [markUser, setMarkUser] = useState('');
  const [markText, setMarkText] = useState('');
  const [markColor, setMarkColor] = useState(MARK_COLORS[0]);

  const addWatchWord = () => {
    const clean = watchDraft.trim();
    if (!clean) return;
    void onPatch({
      watchHighlightEnabled: true,
      watchKeywords: [...new Set([...settings.watchKeywords, clean])],
    });
    setWatchDraft('');
  };

  const removeWatchWord = (kw: string) => {
    void onPatch({
      watchKeywords: settings.watchKeywords.filter((x) => x !== kw),
    });
  };

  const addMuteRule = () => {
    const raw = muteDraft.trim();
    if (!raw) return;
    const isRegex = raw.length >= 2 && raw.startsWith('/') && raw.endsWith('/');
    const pattern = isRegex ? raw.slice(1, -1) : raw;
    const err = validateKeywordPattern(pattern, isRegex);
    if (err) {
      onStatus(err);
      return;
    }
    const rule: KeywordFilterRule = {
      id: `kw_${Date.now().toString(36)}`,
      pattern,
      isRegex,
      target: 'both',
      enabled: true,
    };
    void onPatch({ keywordFilters: [...settings.keywordFilters, rule] });
    setMuteDraft('');
  };

  const removeMuteRule = (id: string) => {
    void onPatch({
      keywordFilters: settings.keywordFilters.filter((r) => r.id !== id),
    });
  };

  const addBlockedUser = () => {
    const clean = banDraft.trim().replace(/^@+/, '').toLowerCase();
    if (!clean) return;
    const existing = settings.blockedUsersLocal.map((u) => u.toLowerCase());
    if (existing.includes(clean)) {
      setBanDraft('');
      return;
    }
    void onPatch({
      blockedUsersLocal: [...settings.blockedUsersLocal, clean],
    });
    setBanDraft('');
  };

  const removeBlockedUser = (username: string) => {
    void onPatch({
      blockedUsersLocal: settings.blockedUsersLocal.filter(
        (u) => u.toLowerCase() !== username.toLowerCase()
      ),
    });
  };

  const addUserMark = () => {
    const u = markUser.trim().replace(/^@+/, '');
    const t = markText.trim();
    if (!u || !t) return;
    const prevList = settings.userMarks[u] || [];
    const nextTag: LdUserMarkTag = { text: t.slice(0, 24), color: markColor };
    void onPatch({
      userMarks: {
        ...settings.userMarks,
        [u]: [...prevList, nextTag],
      },
    });
    setMarkUser('');
    setMarkText('');
  };

  const removeUserMark = (username: string, idx: number) => {
    const list = (settings.userMarks[username] || []).filter((_, i) => i !== idx);
    const next = { ...settings.userMarks };
    if (list.length === 0) delete next[username];
    else next[username] = list;
    void onPatch({ userMarks: next });
  };

  const markEntries = Object.entries(settings.userMarks || {});
  const markCount = markEntries.reduce((sum, [, tags]) => sum + tags.length, 0);

  return (
    <>
      <SectionHeader title="阅读与降噪" />
      <div class="ext-group">
        {renderToggle('高亮楼主', '标记 OP 后续回复', 'highlightOP')}
        {renderToggle('只看楼主', '快捷键 R', 'onlyOP')}
        {renderToggle('水贴自动折叠', '折叠短水回复并支持点击展开', 'spamFilterEnabled')}
        {settings.spamFilterEnabled && (
          <RangeRow
            title="水贴短句阈值"
            hint="命中短水词且字数不超过此阈值将折叠"
            valueLabel={`${settings.spamMaxLength} 字`}
            min={6}
            max={40}
            step={2}
            value={settings.spamMaxLength}
            defaultValue={14}
            onChange={(v) => void onPatch({ spamMaxLength: v })}
          />
        )}
      </div>

      <SectionHeader
        title="关注词与屏蔽词"
        badge={`${settings.watchKeywords.length + settings.keywordFilters.length} 条`}
      />
      <div class="ext-group">
        {renderToggle('关注词高亮', '标题微指示条 + 正文高亮', 'watchHighlightEnabled')}
        <div class="ext-row-stack">
          <div class="ext-inline-form">
            <input
              class="ext-input"
              placeholder="添加关注词（回车确认）"
              value={watchDraft}
              onInput={(e) => setWatchDraft((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addWatchWord();
              }}
            />
            <button
              type="button"
              class="ext-btn ext-btn-primary ext-btn-sm"
              disabled={disabled || !watchDraft.trim()}
              onClick={addWatchWord}
            >
              添加
            </button>
          </div>
          {settings.watchKeywords.length > 0 ? (
            <div class="ext-chips">
              {settings.watchKeywords.map((kw) => (
                <span class="ext-chip" key={kw}>
                  <span>{kw}</span>
                  <button
                    type="button"
                    class="ext-chip-x"
                    aria-label={`删除关注词 ${kw}`}
                    onClick={() => removeWatchWord(kw)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <span class="ext-empty-hint">暂无关注词，添加后会在列表标题和正文中自动高亮</span>
          )}
        </div>

        <div class="ext-row-stack">
          <div class="ext-row-label">
            <span class="ext-row-title">屏蔽词规则（支持 /正则/）</span>
            <span class="ext-row-hint">自动过滤标题、正文与作者命中项</span>
          </div>
          <div class="ext-inline-form">
            <input
              class="ext-input"
              placeholder="输入屏蔽词或 /regex/"
              value={muteDraft}
              onInput={(e) => setMuteDraft((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addMuteRule();
              }}
            />
            <button
              type="button"
              class="ext-btn ext-btn-sm"
              disabled={disabled || !muteDraft.trim()}
              onClick={addMuteRule}
            >
              屏蔽
            </button>
          </div>
          {settings.keywordFilters.length > 0 ? (
            <div class="ext-chips">
              {settings.keywordFilters.map((r) => (
                <span class="ext-chip" key={r.id}>
                  <span>{r.isRegex ? `/${r.pattern}/` : r.pattern}</span>
                  <button
                    type="button"
                    class="ext-chip-x"
                    aria-label={`删除屏蔽词 ${r.pattern}`}
                    onClick={() => removeMuteRule(r.id)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <span class="ext-empty-hint">暂无屏蔽词规则</span>
          )}
        </div>
      </div>

      <SectionHeader
        title="黑名单与用户备注"
        badge={`${settings.blockedUsersLocal.length} 屏蔽 · ${markCount} 备注`}
      />
      <div class="ext-group">
        <div class="ext-row">
          <div class="ext-row-label">
            <span class="ext-row-title">黑名单处理方式</span>
            <span class="ext-row-hint">折叠显示占位条，或直接彻底隐藏</span>
          </div>
          <select
            class="ext-select"
            value={settings.banMode}
            onChange={(e) =>
              void onPatch({
                banMode: (e.target as HTMLSelectElement).value === 'remove' ? 'remove' : 'hide',
              })
            }
          >
            <option value="hide">折叠占位</option>
            <option value="remove">彻底移除</option>
          </select>
        </div>
        <div class="ext-row-stack">
          <div class="ext-inline-form">
            <input
              class="ext-input"
              placeholder="拉黑用户名（无需 @）"
              value={banDraft}
              onInput={(e) => setBanDraft((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addBlockedUser();
              }}
            />
            <button
              type="button"
              class="ext-btn ext-btn-sm"
              disabled={disabled || !banDraft.trim()}
              onClick={addBlockedUser}
            >
              拉黑
            </button>
          </div>
          {settings.blockedUsersLocal.length > 0 ? (
            <div class="ext-chips">
              {settings.blockedUsersLocal.map((u) => (
                <span class="ext-chip" key={u}>
                  <span>@{u}</span>
                  <button
                    type="button"
                    class="ext-chip-x"
                    aria-label={`移出黑名单 ${u}`}
                    onClick={() => removeBlockedUser(u)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <span class="ext-empty-hint">黑名单为空</span>
          )}
        </div>

        <div class="ext-row-stack">
          <div class="ext-mark-head">
            <div class="ext-row-label">
              <span class="ext-row-title">用户彩色备注</span>
              <span class="ext-row-hint">在列表和楼层用户名旁显示标签</span>
            </div>
            <div class="ext-color-dots" role="radiogroup" aria-label="备注标签颜色">
              {MARK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={markColor === c}
                  aria-label={`选择颜色 ${c}`}
                  class={`ext-color-dot${markColor === c ? ' is-active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setMarkColor(c)}
                />
              ))}
            </div>
          </div>
          <div class="ext-inline-form">
            <input
              class="ext-input"
              placeholder="用户名"
              style={{ maxWidth: '104px' }}
              value={markUser}
              onInput={(e) => setMarkUser((e.target as HTMLInputElement).value)}
            />
            <input
              class="ext-input"
              placeholder="备注标签"
              value={markText}
              onInput={(e) => setMarkText((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addUserMark();
              }}
            />
            <button
              type="button"
              class="ext-btn ext-btn-sm"
              disabled={disabled || !markUser.trim() || !markText.trim()}
              onClick={addUserMark}
            >
              备注
            </button>
          </div>
          {markEntries.length > 0 ? (
            <div class="ext-chips">
              {markEntries.map(([uname, tags]) =>
                tags.map((tag, idx) => (
                  <span class="ext-chip" key={`${uname}_${idx}`}>
                    <span class="ext-chip-dot" style={{ background: tag.color }} />
                    <span>
                      @{uname}: {tag.text}
                    </span>
                    <button
                      type="button"
                      class="ext-chip-x"
                      aria-label={`删除 ${uname} 备注 ${tag.text}`}
                      onClick={() => removeUserMark(uname, idx)}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          ) : (
            <span class="ext-empty-hint">暂无用户备注</span>
          )}
        </div>
      </div>

      <SectionHeader title="交互与防窥水印" />
      <div class="ext-group">
        {renderToggle('新标签打开话题', '绕过 SPA 路由劫持', 'openTopicInNewTab')}
        {renderToggle('增强图片预览灯箱', '缩放 / 拖拽 / 旋转 / 切图', 'enhancedImageViewer')}
        {renderToggle('引用跳转与返回栈', '点击引用块跳源楼并可返回', 'quoteJumpEnabled')}
        {renderToggle('防窥屏幕水印', '平铺斜排防窥文字', 'watermarkEnabled')}
        {settings.watermarkEnabled && (
          <div class="ext-row">
            <div class="ext-row-label">
              <span class="ext-row-title">水印文字</span>
              <span class="ext-row-hint">失焦自动保存</span>
            </div>
            <input
              class="ext-input"
              style={{ width: '156px' }}
              value={settings.watermarkText}
              placeholder="内部资料 请勿外传"
              onBlur={(e) =>
                void onPatch({ watermarkText: (e.target as HTMLInputElement).value.trim() || '内部文档' })
              }
            />
          </div>
        )}
        {renderToggle('悬浮快捷钮 (FAB)', '仅对原生与非伪装主题生效', 'showFabTools')}
        {renderToggle('启用全局快捷键', 'Q/W/E/R/S/H 动态键位', 'dynamicShortcutsEnabled')}
      </div>
    </>
  );
}
