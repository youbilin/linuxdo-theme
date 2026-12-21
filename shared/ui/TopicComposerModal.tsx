/* ==========================================================================
   TopicComposerModal — Prefix-Agnostic Shared Topic & PM Composer
   - Reused across all disguise themes (Lark / Word / Excel / WeCom / Terminal)
     and embedded workplace hosts (GitHub / Feishu).
   - Styled solely with `[data-ld-composer-*]` attributes so it stays 100%
     theme-prefix-agnostic and respects light/dark mode seamlessly.
   ========================================================================== */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LdCategory, LdTagSuggestion, ToastMessage } from '../types/discourse';
import { apiCreateTopic, apiUploadImage, isAbortError, searchTags } from '../services/discourse-api';
import { flushDraft, loadDraft, saveDraftDebounced } from '../services/storage';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { insertTextAtCursor } from '../theme/dom';
import { formatCompactCount } from '../utils/format';
import { MarkdownComposer } from './MarkdownComposer';
import { EmojiBar } from './EmojiBar';

const COMPOSER_CSS = `
[data-ld-composer-layer='1']{position:fixed;inset:0;z-index:1080;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.44);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);animation:ldComposerFade .14s ease}
@keyframes ldComposerFade{from{opacity:0}to{opacity:1}}
[data-ld-composer-card='1']{width:min(740px,100%);max-height:min(740px,calc(100vh - 40px));display:flex;flex-direction:column;border-radius:12px;background:var(--ld-ui-canvas,#fff);color:var(--ld-ui-text,#1d1d1f);border:1px solid var(--ld-ui-border,rgba(0,0,0,.12));box-shadow:0 24px 64px rgba(0,0,0,.32);font-family:inherit;font-size:13px;overflow:visible}
[data-ld-theme-root][data-theme='dark'] [data-ld-composer-card='1']{background:#18191d;color:#f3f4f6;border-color:rgba(255,255,255,.14)}
[data-ld-composer-card='1'][data-fullscreen='1']{width:min(1040px,calc(100vw - 24px));max-height:calc(100vh - 24px)}
[data-ld-composer-head='1']{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--ld-ui-border,rgba(0,0,0,.09))}
[data-ld-composer-title='1']{font-size:15px;font-weight:600;margin-right:auto}
[data-ld-composer-body='1']{display:flex;flex-direction:column;gap:10px;padding:14px 16px;overflow-y:auto;min-height:0}
[data-ld-composer-input='1'],[data-ld-composer-select='1']{height:38px;padding:0 11px;border-radius:8px;border:1px solid var(--ld-ui-border,rgba(0,0,0,.16));background:var(--ld-ui-surface,#fff);color:inherit;font:inherit;box-sizing:border-box}
[data-ld-theme-root][data-theme='dark'] [data-ld-composer-input='1'],[data-ld-theme-root][data-theme='dark'] [data-ld-composer-select='1']{background:#22242a;border-color:rgba(255,255,255,.14);color:#f3f4f6}
[data-ld-composer-input='1']:focus,[data-ld-composer-select='1']:focus{outline:2px solid var(--ld-ui-accent,#0071e3);outline-offset:-1px}
[data-ld-composer-meta='1']{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-start}
[data-ld-composer-tagbox='1']{position:relative;flex:1 1 240px;min-width:200px}
[data-ld-composer-tagfield='1']{display:flex;flex-wrap:wrap;align-items:center;gap:5px;min-height:38px;padding:4px 8px;border-radius:8px;border:1px solid var(--ld-ui-border,rgba(0,0,0,.16));background:var(--ld-ui-surface,#fff);cursor:text}
[data-ld-theme-root][data-theme='dark'] [data-ld-composer-tagfield='1']{background:#22242a;border-color:rgba(255,255,255,.14)}
[data-ld-composer-tagpill='1']{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:5px;background:var(--ld-ui-accent-soft,rgba(0,113,227,.12));color:var(--ld-ui-accent,#0071e3);font-size:12px;font-weight:500}
[data-ld-composer-tagpill='1'] button{border:0;background:none;color:inherit;cursor:pointer;padding:0;display:inline-flex;align-items:center}
[data-ld-composer-taginput='1']{flex:1 1 110px;min-width:80px;height:24px;border:0;background:transparent;color:inherit;font:inherit;font-size:12.5px;outline:none}
[data-ld-composer-dropdown='1']{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;max-height:210px;overflow-y:auto;padding:4px;border-radius:8px;border:1px solid var(--ld-ui-border,rgba(0,0,0,.14));background:var(--ld-ui-surface,#fff);box-shadow:0 12px 32px rgba(0,0,0,.18)}
[data-ld-theme-root][data-theme='dark'] [data-ld-composer-dropdown='1']{background:#23252c;border-color:rgba(255,255,255,.14)}
[data-ld-composer-tagopt='1']{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer;text-align:left}
[data-ld-composer-tagopt='1'][data-active='1'],[data-ld-composer-tagopt='1']:hover{background:var(--ld-ui-accent-soft,rgba(0,113,227,.14));color:var(--ld-ui-accent,#0071e3)}
[data-ld-composer-foot='1']{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:4px}
[data-ld-composer-tools='1']{display:flex;align-items:center;gap:6px;position:relative}
[data-ld-composer-actions='1']{display:flex;align-items:center;gap:8px;margin-left:auto}
[data-ld-composer-btn='1']{height:30px;padding:0 12px;border-radius:7px;border:1px solid var(--ld-ui-border,rgba(0,0,0,.16));background:transparent;color:inherit;font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
[data-ld-composer-btn='1']:hover:not(:disabled){background:rgba(128,128,128,.12)}
[data-ld-composer-btn='1']:disabled{opacity:.5;cursor:not-allowed}
[data-ld-composer-btn='1'][data-primary='1']{border-color:transparent;background:var(--ld-ui-accent,#0071e3);color:#fff}
[data-ld-composer-btn='1'][data-primary='1']:hover:not(:disabled){filter:brightness(1.06)}
`;

export interface TopicComposerModalProps {
  open: boolean;
  categories: LdCategory[];
  defaultCategoryId?: number | null;
  targetRecipient?: string | null;
  dialogTitle?: string;
  titlePlaceholder?: string;
  submitLabel?: string;
  onClose: () => void;
  onCreated: (topicId: number) => void;
  onToast: (text: string, tone?: ToastMessage['tone']) => void;
}

export function TopicComposerModal({
  open,
  categories,
  defaultCategoryId,
  targetRecipient,
  dialogTitle,
  titlePlaceholder,
  submitLabel,
  onClose,
  onCreated,
  onToast,
}: TopicComposerModalProps) {
  if (!open) return null;

  return (
    <TopicComposerInner
      categories={categories}
      defaultCategoryId={defaultCategoryId}
      targetRecipient={targetRecipient}
      dialogTitle={dialogTitle}
      titlePlaceholder={titlePlaceholder}
      submitLabel={submitLabel}
      onClose={onClose}
      onCreated={onCreated}
      onToast={onToast}
    />
  );
}

function TopicComposerInner({
  categories,
  defaultCategoryId,
  targetRecipient,
  dialogTitle,
  titlePlaceholder,
  submitLabel,
  onClose,
  onCreated,
  onToast,
}: Omit<TopicComposerModalProps, 'open'>) {
  const isPm = Boolean(targetRecipient);
  const draftKey = isPm ? `pm:${targetRecipient}` : 'new-topic';
  const titleDraftKey = `${draftKey}:title`;

  const preferredCategoryId = () => {
    if (defaultCategoryId && categories.some((c) => c.id === defaultCategoryId)) {
      return defaultCategoryId;
    }
    return (
      categories.find((c) => c.id === 4)?.id ||
      categories.find((c) => c.parent_category_id === null)?.id ||
      0
    );
  };

  const [title, setTitle] = useState(() => loadDraft(titleDraftKey));
  const [categoryId, setCategoryId] = useState<number>(preferredCategoryId);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagQuery, setTagQuery] = useState('');
  const [tagSuggestions, setTagSuggestions] = useState<LdTagSuggestion[]>([]);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [tagLoading, setTagLoading] = useState(false);
  const [tagActiveIdx, setTagActiveIdx] = useState(0);
  const [recipient, setRecipient] = useState(targetRecipient || '');
  const [body, setBody] = useState(() => loadDraft(draftKey));
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const cardRef = useFocusTrap<HTMLDivElement>(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const tagBoxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const bodyRef = useRef(body);
  bodyRef.current = body;
  const submittingRef = useRef(false);
  const openedAtRef = useRef(Date.now());
  const firstTypedAtRef = useRef<number | null>(body.trim() ? Date.now() : null);
  const backdropPressed = useRef(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (document.querySelector('style[data-ld-composer-style="1"]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-ld-composer-style', '1');
    style.textContent = COMPOSER_CSS;
    (document.head || document.documentElement).appendChild(style);
  }, []);

  useEffect(() => {
    return () => {
      flushDraft(draftKey, bodyRef.current);
      flushDraft(titleDraftKey, titleRef.current);
    };
  }, [draftKey, titleDraftKey]);

  useEffect(() => {
    if (isPm || categories.length === 0) return;
    if (categories.some((c) => c.id === categoryId)) return;
    const next = preferredCategoryId();
    if (next > 0) setCategoryId(next);
  }, [categories, categoryId, isPm]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (tagMenuOpen) setTagMenuOpen(false);
      else if (emojiOpen) setEmojiOpen(false);
      else onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tagMenuOpen, emojiOpen, onClose]);

  const groupedCategories = useMemo(() => {
    const parents = categories.filter((c) => c.parent_category_id === null);
    const out: Array<{ id: number; label: string }> = [];
    for (const p of parents) {
      out.push({ id: p.id, label: p.name });
      for (const s of categories.filter((c) => c.parent_category_id === p.id)) {
        out.push({ id: s.id, label: `　└ ${s.name}` });
      }
    }
    return out;
  }, [categories]);

  useEffect(() => {
    if (isPm || !tagMenuOpen) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setTagLoading(true);
      void searchTags(tagQuery, { categoryId, limit: 8, selectedTags, signal: ctrl.signal })
        .then((list) => {
          const picked = new Set(selectedTags.map((s) => s.toLowerCase()));
          setTagSuggestions(
            list.filter((t) => !picked.has((t.targetTagName || t.name).toLowerCase()))
          );
          setTagActiveIdx(0);
        })
        .catch((err) => {
          if (!isAbortError(err)) setTagSuggestions([]);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setTagLoading(false);
        });
    }, 160);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [isPm, tagMenuOpen, tagQuery, categoryId, selectedTags]);

  useEffect(() => {
    if (!tagMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (tagBoxRef.current && !tagBoxRef.current.contains(e.target as Node)) {
        setTagMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [tagMenuOpen]);

  const addTag = (rawName: string) => {
    const clean = rawName.replace(/^#/, '').trim();
    if (!clean) return;
    if (selectedTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagQuery('');
      return;
    }
    if (selectedTags.length >= 5) {
      onToast('最多可添加 5 个标签', 'warning');
      return;
    }
    setSelectedTags((prev) => [...prev, clean]);
    setTagQuery('');
    setTagActiveIdx(0);
  };

  const updateBody = (next: string) => {
    if (firstTypedAtRef.current === null && next.trim().length > 0) {
      firstTypedAtRef.current = Date.now();
    }
    bodyRef.current = next;
    setBody(next);
    saveDraftDebounced(draftKey, next);
  };

  const insertBodyAtCursor = (snippet: string, wrapNewlines = false) => {
    updateBody(insertTextAtCursor(textareaRef.current, bodyRef.current, snippet, wrapNewlines));
  };

  const uploadFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      insertBodyAtCursor(res.markdown, true);
      onToast('图片已上传并插入', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    const trimmedBody = bodyRef.current.trim();
    if (!title.trim() || !trimmedBody || submittingRef.current) return;
    if (isPm && !recipient.trim()) {
      onToast('请填写收件人用户名', 'warning');
      return;
    }
    if (!isPm && categoryId <= 0) {
      onToast('请选择发布版块', 'warning');
      return;
    }
    const now = Date.now();
    const typingDurationMs =
      firstTypedAtRef.current !== null ? Math.max(1000, now - firstTypedAtRef.current) : 2000;
    const composerOpenMs = Math.max(typingDurationMs + 500, now - openedAtRef.current);

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const finalTags = [...selectedTags];
      const leftover = tagQuery.replace(/^#/, '').trim();
      if (leftover && !finalTags.includes(leftover)) finalTags.push(leftover);

      const res = await apiCreateTopic({
        title: title.trim(),
        raw: trimmedBody,
        categoryId,
        tags: finalTags,
        targetRecipients: isPm ? recipient.trim() : undefined,
        typingDurationMs,
        composerOpenMs,
      });
      bodyRef.current = '';
      titleRef.current = '';
      flushDraft(draftKey, '');
      flushDraft(titleDraftKey, '');
      if (res.enqueued) {
        onToast(res.message || '内容已提交审核，通过后将自动发布', 'warning');
        onClose();
        return;
      }
      onToast(isPm ? '消息已发送' : '发布成功', 'success');
      onCreated(res.topicId);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '发布失败', 'error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const heading = dialogTitle || (isPm ? `发送私信给 @${recipient}` : '发布新话题');

  return (
    <div
      data-ld-composer-layer="1"
      onMouseDown={(e) => {
        backdropPressed.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropPressed.current) onClose();
        backdropPressed.current = false;
      }}
    >
      <div
        ref={cardRef}
        data-ld-composer-card="1"
        data-fullscreen={fullscreen ? '1' : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        data-ld-part="dialog-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div data-ld-composer-head="1">
          <strong data-ld-composer-title="1">{heading}</strong>
          <button
            type="button"
            data-ld-composer-btn="1"
            onClick={() => setFullscreen((v) => !v)}
          >
            {fullscreen ? '退出全屏' : '全屏'}
          </button>
          <button
            type="button"
            data-ld-composer-btn="1"
            aria-label="关闭"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div data-ld-composer-body="1">
          <input
            data-ld-composer-input="1"
            style={{ width: '100%', fontSize: '14.5px', fontWeight: 600 }}
            placeholder={titlePlaceholder || (isPm ? '私信标题…' : '输入标题…')}
            value={title}
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              setTitle(v);
              saveDraftDebounced(titleDraftKey, v);
            }}
            autoFocus
          />

          {isPm ? (
            <input
              data-ld-composer-input="1"
              style={{ width: '100%' }}
              placeholder="收件人用户名（多个用英文逗号分隔）"
              value={recipient}
              onInput={(e) => setRecipient((e.target as HTMLInputElement).value)}
            />
          ) : (
            <div data-ld-composer-meta="1">
              <select
                data-ld-composer-select="1"
                style={{ minWidth: '180px' }}
                aria-label="选择版块"
                value={categoryId}
                onChange={(e) => setCategoryId(Number((e.target as HTMLSelectElement).value))}
              >
                {groupedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>

              <div ref={tagBoxRef} data-ld-composer-tagbox="1">
                <div data-ld-composer-tagfield="1" onClick={() => setTagMenuOpen(true)}>
                  {selectedTags.map((tag) => (
                    <span key={tag} data-ld-composer-tagpill="1">
                      #{tag}
                      <button
                        type="button"
                        aria-label={`移除标签 ${tag}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedTags((prev) => prev.filter((t) => t !== tag));
                        }}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                  <input
                    data-ld-composer-taginput="1"
                    placeholder={selectedTags.length === 0 ? '添加标签（如 人工智能、开源）…' : '继续添加…'}
                    value={tagQuery}
                    onFocus={() => setTagMenuOpen(true)}
                    onInput={(e) => {
                      setTagQuery((e.target as HTMLInputElement).value);
                      setTagMenuOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setTagActiveIdx((i) => Math.min(tagSuggestions.length - 1, i + 1));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setTagActiveIdx((i) => Math.max(0, i - 1));
                      } else if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        const pick = tagSuggestions[tagActiveIdx];
                        if (pick) addTag(pick.targetTagName || pick.name);
                        else if (tagQuery.trim()) addTag(tagQuery);
                      } else if (e.key === 'Backspace' && !tagQuery && selectedTags.length > 0) {
                        setSelectedTags((prev) => prev.slice(0, -1));
                      }
                    }}
                  />
                </div>

                {tagMenuOpen && (
                  <div data-ld-composer-dropdown="1" role="listbox" aria-label="匹配标签">
                    {tagLoading && tagSuggestions.length === 0 ? (
                      <div style={{ padding: '8px 10px', opacity: 0.65 }}>搜索中…</div>
                    ) : tagSuggestions.length === 0 ? (
                      <div style={{ padding: '8px 10px', opacity: 0.65 }}>
                        {tagQuery.trim() ? '无匹配标签' : '暂无推荐标签'}
                      </div>
                    ) : (
                      tagSuggestions.map((item, idx) => {
                        const target = item.targetTagName || item.name;
                        return (
                          <button
                            key={`${item.slug}-${item.name}`}
                            type="button"
                            role="option"
                            aria-selected={idx === tagActiveIdx}
                            data-ld-composer-tagopt="1"
                            data-active={idx === tagActiveIdx ? '1' : undefined}
                            onMouseEnter={() => setTagActiveIdx(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              addTag(target);
                            }}
                          >
                            <span>
                              <strong>#{item.name}</strong>
                              {item.targetTagName && item.targetTagName !== item.name && ` → ${item.targetTagName}`}
                            </span>
                            <span style={{ opacity: 0.6, fontSize: '11.5px' }}>
                              {formatCompactCount(item.count)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <MarkdownComposer
            value={body}
            onChange={updateBody}
            textareaRef={textareaRef}
            sourceLabel="Markdown"
            placeholder="支持完整 Markdown 语法，可直接 Ctrl+V 粘贴截图上传…"
            minHeight={fullscreen ? 420 : 250}
            onPasteImage={(file) => void uploadFile(file)}
            onSubmitShortcut={() => void handleSubmit()}
            onToast={onToast}
          />

          <div data-ld-composer-foot="1">
            <div data-ld-composer-tools="1">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = (e.target as HTMLInputElement).files?.[0];
                  if (f) void uploadFile(f);
                  (e.target as HTMLInputElement).value = '';
                }}
              />
              <button
                type="button"
                data-ld-composer-btn="1"
                data-ld-emoji-trigger=""
                aria-expanded={emojiOpen}
                onClick={() => setEmojiOpen((v) => !v)}
              >
                表情
              </button>
              {emojiOpen && (
                <EmojiBar
                  placement="above"
                  onSelect={(entry) => {
                    insertBodyAtCursor(entry.insertText, entry.kind === 'sticker');
                    if (entry.kind === 'sticker') setEmojiOpen(false);
                  }}
                  onClose={() => setEmojiOpen(false)}
                  onToast={onToast}
                />
              )}
              <button
                type="button"
                data-ld-composer-btn="1"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {uploading ? '上传中…' : '插入图片'}
              </button>
              <span style={{ fontSize: '11.5px', opacity: 0.65 }}>Ctrl+Enter 发布</span>
            </div>

            <div data-ld-composer-actions="1">
              <button type="button" data-ld-composer-btn="1" onClick={onClose}>
                取消
              </button>
              <button
                type="button"
                data-ld-composer-btn="1"
                data-primary="1"
                disabled={submitting || !title.trim() || !body.trim()}
                onClick={() => void handleSubmit()}
              >
                {submitting ? '提交中…' : submitLabel || (isPm ? '发送私信' : '发布')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
