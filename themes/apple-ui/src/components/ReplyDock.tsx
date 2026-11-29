import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdPostItem } from '@ld-shared/types/discourse';
import { apiCreateReply, apiUploadImage } from '@ld-shared/services/discourse-api';
import { flushDraft, loadDraft, saveDraftDebounced } from '@ld-shared/services/storage';
import { IconClose, IconImage, IconSend } from './Icons';

export interface ReplyTarget {
  postNumber: number;
  username: string;
}

interface ReplyDockProps {
  topicId: number;
  replyTarget: ReplyTarget | null;
  focusSeq: number;
  onClearTarget: () => void;
  onReplied: (created: LdPostItem) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function ReplyDock({
  topicId,
  replyTarget,
  focusSeq,
  onClearTarget,
  onReplied,
  onToast,
}: ReplyDockProps) {
  const [replyText, setReplyText] = useState(() => loadDraft(`reply:${topicId}`));
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const latestRef = useRef(replyText);
  latestRef.current = replyText;

  // Load saved draft whenever topicId changes & flush previous topic draft
  useEffect(() => {
    const key = `reply:${topicId}`;
    setReplyText(loadDraft(key));
    return () => {
      flushDraft(key, latestRef.current);
    };
  }, [topicId]);

  // Focus textarea when user clicks "回复" on a floor
  useEffect(() => {
    if (focusSeq > 0) {
      textareaRef.current?.focus();
    }
  }, [focusSeq]);

  // Smooth auto-resize textarea without triggering parent re-renders
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextH = Math.min(200, Math.max(44, el.scrollHeight));
    el.style.height = `${nextH}px`;
  }, [replyText]);

  const uploadImageFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      const next = replyText ? `${replyText}\n${res.markdown}\n` : `${res.markdown}\n`;
      setReplyText(next);
      saveDraftDebounced(`reply:${topicId}`, next);
      onToast('图片已上传并插入 Markdown', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    const content = replyText.trim();
    if (!content || submitting) return;
    setSubmitting(true);
    try {
      const created = await apiCreateReply({
        topicId,
        raw: content,
        replyToPostNumber: replyTarget?.postNumber || null,
      });
      setReplyText('');
      flushDraft(`reply:${topicId}`, '');
      onClearTarget();
      onReplied(created);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '回复发送失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="ld-composer-dock">
      {replyTarget && (
        <div class="ld-composer-reply-bar">
          <span>
            正在回复 #{replyTarget.postNumber} @{replyTarget.username}
          </span>
          <button type="button" onClick={onClearTarget} aria-label="取消指定楼层回复">
            <IconClose size={14} />
          </button>
        </div>
      )}

      <div class="ld-composer-box">
        <textarea
          ref={textareaRef}
          class="ld-composer-textarea"
          rows={2}
          placeholder="写下你的想法…支持 Markdown、Ctrl+V 粘贴图片、Ctrl+Enter 发送"
          value={replyText}
          onInput={(e) => {
            const val = (e.target as HTMLTextAreaElement).value;
            setReplyText(val);
            saveDraftDebounced(`reply:${topicId}`, val);
          }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData?.files || []).filter((f) =>
              f.type.startsWith('image/')
            );
            if (files.length > 0) {
              e.preventDefault();
              void uploadImageFile(files[0]);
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = (e.target as HTMLInputElement).files?.[0];
                if (file) void uploadImageFile(file);
                (e.target as HTMLInputElement).value = '';
              }}
            />
            <button
              type="button"
              class="ld-btn ld-btn-ghost ld-btn-sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <IconImage size={14} />
              {uploading ? '上传中…' : '上传图片'}
            </button>
          </div>

          <button
            type="button"
            class="ld-btn ld-btn-primary ld-btn-sm"
            disabled={submitting || !replyText.trim()}
            onClick={() => void handleSubmit()}
          >
            <IconSend size={13} />
            {submitting ? '发送中…' : '发布回复'}
          </button>
        </div>
      </div>
    </div>
  );
}
