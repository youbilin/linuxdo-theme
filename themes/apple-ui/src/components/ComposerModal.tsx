import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type { LdCategory, LdTagSuggestion } from '@ld-shared/types/discourse';
import {
  apiCreateTopic,
  apiUploadImage,
  isAbortError,
  searchTags,
} from '@ld-shared/services/discourse-api';
import { formatCompactCount } from '@ld-shared/utils/format';
import { flushDraft, loadDraft, saveDraftDebounced } from '@ld-shared/services/storage';
import { IconClose, IconImage, IconSend } from './Icons';

interface ComposerModalProps {
  categories: LdCategory[];
  defaultCategoryId?: number | null;
  targetRecipient?: string | null;
  onClose: () => void;
  onCreated: (topicId: number) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function ComposerModal({
  categories,
  defaultCategoryId,
  targetRecipient,
  onClose,
  onCreated,
  onToast,
}: ComposerModalProps) {
  const isPm = Boolean(targetRecipient);
  const draftKey = isPm ? `pm:${targetRecipient}` : 'new-topic';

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

  const [title, setTitle] = useState('');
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
  const fileRef = useRef<HTMLInputElement>(null);
  const tagBoxRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef(body);
  bodyRef.current = body;

  useEffect(() => {
    return () => {
      flushDraft(draftKey, bodyRef.current);
    };
  }, [draftKey]);

  // Categories arrive after mount; never keep a hardcoded id that the site no
  // longer exposes (posting would fail with a 404).
  useEffect(() => {
    if (isPm) return;
    if (categories.length === 0) return;
    if (categories.some((c) => c.id === categoryId)) return;
    const next = preferredCategoryId();
    if (next > 0) setCategoryId(next);
  }, [categories, categoryId, isPm]);

  const groupedCategories = useMemo(() => {
    const parents = categories.filter((c) => c.parent_category_id === null);
    const out: Array<{ id: number; label: string }> = [];
    for (const p of parents) {
      out.push({ id: p.id, label: p.name });
      const subs = categories.filter((c) => c.parent_category_id === p.id);
      for (const s of subs) {
        out.push({ id: s.id, label: `　└ ${s.name}` });
      }
    }
    return out;
  }, [categories]);

  // Fetch matching Discourse tags whenever tag picker is open or query/category changes
  useEffect(() => {
    if (isPm || !tagMenuOpen) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setTagLoading(true);
      void searchTags(tagQuery, {
        categoryId,
        limit: 8,
        selectedTags,
        signal: ctrl.signal,
      })
        .then((list) => {
          const picked = new Set(selectedTags.map((s) => s.toLowerCase()));
          const filtered = list.filter((t) => {
            const actual = (t.targetTagName || t.name).toLowerCase();
            return !picked.has(actual);
          });
          setTagSuggestions(filtered);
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

  // Close tag dropdown on outside click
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

  const removeTag = (tag: string) => {
    setSelectedTags((prev) => prev.filter((t) => t !== tag));
  };

  const uploadFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      const next = body ? `${body}\n${res.markdown}\n` : `${res.markdown}\n`;
      setBody(next);
      saveDraftDebounced(draftKey, next);
      onToast('图片已上传并插入', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!title.trim() || !body.trim() || submitting) return;
    if (isPm && !recipient.trim()) {
      onToast('请填写收件人用户名', 'warning');
      return;
    }
    if (!isPm && categoryId <= 0) {
      onToast('请选择发布版块', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const finalTags = [...selectedTags];
      const leftover = tagQuery.replace(/^#/, '').trim();
      if (leftover && !finalTags.includes(leftover)) finalTags.push(leftover);

      const res = await apiCreateTopic({
        title: title.trim(),
        raw: body.trim(),
        categoryId,
        tags: finalTags,
        targetRecipients: isPm ? recipient.trim() : undefined,
      });
      bodyRef.current = '';
      flushDraft(draftKey, '');
      onToast(isPm ? '私信已发送' : '话题发布成功', 'success');
      onCreated(res.topicId);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '发布失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const cardRef = useFocusTrap<HTMLDivElement>(true);

  return (
    <div class="ld-modal-layer" onClick={onClose}>
      <div ref={cardRef} class="ld-modal-card is-wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div class="ld-sheet-header">
          <strong style={{ fontSize: '15px' }}>{isPm ? `发送私信给 @${recipient}` : '发布新话题'}</strong>
          <button type="button" class="ld-icon-btn" onClick={onClose} aria-label="关闭">
            <IconClose size={17} />
          </button>
        </div>

        <div class="ld-settings-body" style={{ gap: '12px', overflow: 'visible' }}>
          <input
            class="ld-input"
            style={{ width: '100%', height: '42px', fontSize: '15px', fontWeight: 600 }}
            placeholder={isPm ? '私信标题…' : '输入清晰简洁的话题标题…'}
            value={title}
            onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            autoFocus
          />

          {isPm ? (
            <input
              class="ld-input"
              style={{ width: '100%' }}
              placeholder="收件人用户名（多个用英文逗号分隔）"
              value={recipient}
              onInput={(e) => setRecipient((e.target as HTMLInputElement).value)}
            />
          ) : (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <select
                class="ld-select"
                style={{ minWidth: '210px', height: '38px', flex: '0 0 auto' }}
                value={categoryId}
                onChange={(e) => setCategoryId(Number((e.target as HTMLSelectElement).value))}
              >
                {groupedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>

              {/* Real-time Discourse Tag Picker */}
              <div ref={tagBoxRef} class="ld-tag-picker">
                <div
                  class="ld-tag-picker-field"
                  onClick={() => setTagMenuOpen(true)}
                >
                  {selectedTags.map((tag) => (
                    <span key={tag} class="ld-tag-selected">
                      #{tag}
                      <button
                        type="button"
                        aria-label={`移除标签 ${tag}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeTag(tag);
                        }}
                      >
                        <IconClose size={11} />
                      </button>
                    </span>
                  ))}
                  <input
                    class="ld-tag-picker-input"
                    placeholder={selectedTags.length === 0 ? '搜索并选择标签（如 人工智能、开源）…' : '继续添加标签…'}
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
                        if (pick) {
                          addTag(pick.targetTagName || pick.name);
                        } else if (tagQuery.trim()) {
                          addTag(tagQuery);
                        }
                      } else if (e.key === 'Backspace' && !tagQuery && selectedTags.length > 0) {
                        removeTag(selectedTags[selectedTags.length - 1]);
                      } else if (e.key === 'Escape') {
                        setTagMenuOpen(false);
                      }
                    }}
                  />
                </div>

                {tagMenuOpen && (
                  <div class="ld-tag-dropdown" role="listbox" aria-label="匹配标签">
                    {tagLoading && tagSuggestions.length === 0 ? (
                      <div class="ld-tag-dropdown-empty">正在搜索匹配标签…</div>
                    ) : tagSuggestions.length === 0 ? (
                      <div class="ld-tag-dropdown-empty">
                        {tagQuery.trim() ? '未找到匹配的已有标签' : '暂无推荐标签'}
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
                            class={`ld-tag-option ${idx === tagActiveIdx ? 'is-active' : ''}`}
                            onMouseEnter={() => setTagActiveIdx(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              addTag(target);
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <strong>#{item.name}</strong>
                              {item.targetTagName && item.targetTagName !== item.name && (
                                <span style={{ fontSize: '11.5px', color: 'var(--ld-accent)' }}>
                                  → {item.targetTagName}
                                </span>
                              )}
                            </span>
                            <span class="ld-num" style={{ fontSize: '11.5px', color: 'var(--ld-text-tertiary)' }}>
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

          <div class="ld-composer-box">
            <textarea
              class="ld-composer-textarea"
              style={{ minHeight: '220px', maxHeight: '42vh' }}
              placeholder="支持完整 Discourse Markdown 语法，可直接 Ctrl+V 粘贴截图上传…"
              value={body}
              onInput={(e) => {
                const v = (e.target as HTMLTextAreaElement).value;
                setBody(v);
                saveDraftDebounced(draftKey, v);
              }}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData?.files || []).filter((f) =>
                  f.type.startsWith('image/')
                );
                if (files.length > 0) {
                  e.preventDefault();
                  void uploadFile(files[0]);
                }
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
            />

            <div class="ld-composer-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
                  class="ld-btn ld-btn-ghost ld-btn-sm"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  <IconImage size={14} />
                  {uploading ? '上传中…' : '插入图片'}
                </button>
                <span style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)' }}>
                  Ctrl + Enter 快速发布
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" class="ld-btn ld-btn-ghost" onClick={onClose}>
                  取消
                </button>
                <button
                  type="button"
                  class="ld-btn ld-btn-primary"
                  disabled={submitting || !title.trim() || !body.trim()}
                  onClick={() => void handleSubmit()}
                >
                  <IconSend size={14} />
                  {submitting ? '发布中…' : isPm ? '发送私信' : '发布话题'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
