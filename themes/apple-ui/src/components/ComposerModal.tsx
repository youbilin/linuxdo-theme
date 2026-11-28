import { useMemo, useRef, useState } from 'preact/hooks';
import type { LdCategory } from '@ld-shared/types/discourse';
import { apiCreateTopic, apiUploadImage } from '@ld-shared/services/discourse-api';
import { loadDraft, saveDraft } from '@ld-shared/services/storage';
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

  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<number>(defaultCategoryId || 4);
  const [tagsRaw, setTagsRaw] = useState('');
  const [recipient, setRecipient] = useState(targetRecipient || '');
  const [body, setBody] = useState(() => loadDraft(draftKey));
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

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

  const uploadFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      const next = body ? `${body}\n${res.markdown}\n` : `${res.markdown}\n`;
      setBody(next);
      saveDraft(draftKey, next);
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
    setSubmitting(true);
    try {
      const tags = tagsRaw
        .split(/[\s,，]+/)
        .map((s) => s.replace(/^#/, '').trim())
        .filter(Boolean);
      const res = await apiCreateTopic({
        title: title.trim(),
        raw: body.trim(),
        categoryId,
        tags,
        targetRecipients: isPm ? recipient.trim() : undefined,
      });
      saveDraft(draftKey, '');
      onToast(isPm ? '私信已发送' : '话题发布成功', 'success');
      onCreated(res.topicId);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '发布失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="ld-modal-layer" onClick={onClose}>
      <div class="ld-modal-card is-wide" onClick={(e) => e.stopPropagation()}>
        <div class="ld-sheet-header">
          <strong style={{ fontSize: '15px' }}>{isPm ? `发送私信给 @${recipient}` : '发布新话题'}</strong>
          <button type="button" class="ld-icon-btn" onClick={onClose} aria-label="关闭">
            <IconClose size={17} />
          </button>
        </div>

        <div class="ld-settings-body" style={{ gap: '12px' }}>
          <input
            class="ld-input"
            style={{ height: '40px', fontSize: '15px', fontWeight: 600 }}
            placeholder={isPm ? '私信标题…' : '输入清晰简洁的话题标题…'}
            value={title}
            onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            autoFocus
          />

          {isPm ? (
            <input
              class="ld-input"
              placeholder="收件人用户名（多个用英文逗号分隔）"
              value={recipient}
              onInput={(e) => setRecipient((e.target as HTMLInputElement).value)}
            />
          ) : (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <select
                class="ld-select"
                style={{ minWidth: '210px', flex: '0 0 auto' }}
                value={categoryId}
                onChange={(e) => setCategoryId(Number((e.target as HTMLSelectElement).value))}
              >
                {groupedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                class="ld-input"
                style={{ flex: 1, minWidth: '180px' }}
                placeholder="标签（可选，空格或逗号分隔，如 claude codex）"
                value={tagsRaw}
                onInput={(e) => setTagsRaw((e.target as HTMLInputElement).value)}
              />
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
                saveDraft(draftKey, v);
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
