import { memo } from '@ld-shared/utils/memo';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdPostItem } from '@ld-shared/types/discourse';
import {
  apiCreateReply,
  apiDeleteServerDraft,
  apiSaveServerDraft,
  apiUploadImage,
} from '@ld-shared/services/discourse-api';
import { flushDraft, loadDraft, saveDraftDebounced } from '@ld-shared/services/storage';
import { EmojiBar } from '@ld-shared/ui/EmojiBar';
import { IconClose, IconImage, IconSend, IconSmile } from './Icons';

export interface ReplyTarget {
  postNumber: number;
  username: string;
}

interface ReplyDockProps {
  topicId: number;
  archetype?: string;
  minPostLength?: number;
  replyTarget: ReplyTarget | null;
  focusSeq: number;
  quoteInsert?: { seq: number; markdown: string } | null;
  onClearTarget: () => void;
  onReplied: (created: LdPostItem) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export const ReplyDock = memo(function ReplyDock({
  topicId,
  archetype,
  minPostLength = 16,
  replyTarget,
  focusSeq,
  quoteInsert,
  onClearTarget,
  onReplied,
  onToast,
}: ReplyDockProps) {
  const [replyText, setReplyText] = useState(() => loadDraft(`reply:${topicId}`));
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const latestRef = useRef(replyText);
  latestRef.current = replyText;
  const submittingRef = useRef(false);
  const topicIdRef = useRef(topicId);
  topicIdRef.current = topicId;
  const openedAtRef = useRef(Date.now());
  const firstTypedAtRef = useRef<number | null>(null);
  const serverDraftSeqRef = useRef(0);
  const serverDraftTimerRef = useRef<number | null>(null);
  const appliedQuoteSeqRef = useRef(0);

  // Load saved draft whenever topicId changes & flush previous topic draft
  useEffect(() => {
    if (serverDraftTimerRef.current !== null) {
      window.clearTimeout(serverDraftTimerRef.current);
      serverDraftTimerRef.current = null;
    }
    serverDraftSeqRef.current = 0;
    const key = `reply:${topicId}`;
    const saved = loadDraft(key);
    latestRef.current = saved;
    setReplyText(saved);
    openedAtRef.current = Date.now();
    firstTypedAtRef.current = saved.trim() ? Date.now() : null;
    return () => {
      if (serverDraftTimerRef.current !== null) {
        window.clearTimeout(serverDraftTimerRef.current);
        serverDraftTimerRef.current = null;
      }
      flushDraft(key, latestRef.current);
    };
  }, [topicId]);

  const updateReplyText = (next: string) => {
    if (firstTypedAtRef.current === null && next.trim().length > 0) {
      firstTypedAtRef.current = Date.now();
    }
    latestRef.current = next;
    setReplyText(next);
    saveDraftDebounced(`reply:${topicIdRef.current}`, next);
    if (serverDraftTimerRef.current !== null) window.clearTimeout(serverDraftTimerRef.current);
    const tid = topicIdRef.current;
    serverDraftTimerRef.current = window.setTimeout(() => {
      serverDraftTimerRef.current = null;
      if (next.trim().length >= 6) {
        void apiSaveServerDraft({
          draftKey: `topic_${tid}`,
          reply: next,
          sequence: serverDraftSeqRef.current,
        }).then((seq) => {
          serverDraftSeqRef.current = seq;
        });
      }
    }, 3200);
  };

  useEffect(
    () => () => {
      if (serverDraftTimerRef.current !== null) window.clearTimeout(serverDraftTimerRef.current);
    },
    []
  );

  /** Inserts markdown/emoji at the current caret without clobbering concurrent typing. */
  const insertAtCursor = (snippet: string, wrapNewlines = false) => {
    const current = latestRef.current;
    const el = textareaRef.current;
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : current.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : current.length;
    const before = current.slice(0, start);
    const after = current.slice(end);
    const prefix = wrapNewlines && before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const suffix = wrapNewlines && after.length > 0 && !after.startsWith('\n') ? '\n' : wrapNewlines ? '\n' : '';
    const insertion = `${prefix}${snippet}${suffix}`;
    const next = `${before}${insertion}${after}`;
    updateReplyText(next);
    const nextPos = start + insertion.length;
    window.requestAnimationFrame(() => {
      const box = textareaRef.current;
      if (!box) return;
      box.focus();
      try {
        box.setSelectionRange(nextPos, nextPos);
      } catch {
        // ignore selection errors on hidden/unmounted inputs
      }
    });
  };

  // Focus textarea when user clicks "回复" on a floor
  useEffect(() => {
    if (focusSeq > 0) {
      textareaRef.current?.focus();
    }
  }, [focusSeq]);

  // Insert selection quote markdown from QuotePopover
  useEffect(() => {
    if (!quoteInsert || quoteInsert.seq === appliedQuoteSeqRef.current) return;
    appliedQuoteSeqRef.current = quoteInsert.seq;
    insertAtCursor(quoteInsert.markdown, true);
  }, [quoteInsert]);

  // Smooth auto-resize textarea without forced layout reads when empty
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!replyText) {
      el.style.height = '44px';
      return;
    }
    el.style.height = 'auto';
    const nextH = Math.min(200, Math.max(44, el.scrollHeight));
    el.style.height = `${nextH}px`;
  }, [replyText]);

  const uploadImageFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      insertAtCursor(res.markdown, true);
      onToast('图片已上传并插入 Markdown', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    const content = latestRef.current.trim();
    if (!content || submittingRef.current) return;
    const targetTopicId = topicIdRef.current;
    const now = Date.now();
    const typingDurationMs =
      firstTypedAtRef.current !== null ? Math.max(800, now - firstTypedAtRef.current) : 1500;
    const composerOpenMs = Math.max(typingDurationMs + 400, now - openedAtRef.current);

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await apiCreateReply({
        topicId: targetTopicId,
        raw: content,
        replyToPostNumber: replyTarget?.postNumber || null,
        archetype,
        typingDurationMs,
        composerOpenMs,
      });
      flushDraft(`reply:${targetTopicId}`, '');
      void apiDeleteServerDraft(`topic_${targetTopicId}`, serverDraftSeqRef.current);
      if (topicIdRef.current === targetTopicId) {
        latestRef.current = '';
        setReplyText('');
        firstTypedAtRef.current = null;
        openedAtRef.current = Date.now();
        onClearTarget();
      }
      if (result.enqueued) {
        onToast(result.message || '回复已提交审核，通过后将自动显示', 'warning');
      } else if (result.post) {
        onReplied(result.post);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '回复发送失败', 'error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const trimmedLen = replyText.trim().length;
  const showShortHint = minPostLength > 1 && trimmedLen > 0 && trimmedLen < minPostLength;

  return (
    <div class="ld-apple-composer-dock" data-ld-part="reply-dock">
      {replyTarget && (
        <div class="ld-apple-composer-reply-bar">
          <span>
            正在回复 #{replyTarget.postNumber} @{replyTarget.username}
          </span>
          <button type="button" onClick={onClearTarget} aria-label="取消指定楼层回复">
            <IconClose size={14} />
          </button>
        </div>
      )}

      <div class="ld-apple-composer-box">
        <textarea
          ref={textareaRef}
          class="ld-apple-composer-textarea"
          rows={2}
          placeholder="写下你的想法…支持 Markdown、Ctrl+V 粘贴图片、Ctrl+Enter 发送"
          value={replyText}
          onInput={(e) => {
            updateReplyText((e.target as HTMLTextAreaElement).value);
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
            if (e.isComposing || e.keyCode === 229) return;
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
        />

        <div class="ld-apple-composer-bar">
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
            <div class="ld-apple-emoji-anchor">
              <button
                type="button"
                class={`ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm${emojiOpen ? ' is-active' : ''}`}
                data-ld-emoji-trigger=""
                aria-expanded={emojiOpen}
                aria-label="打开表情与贴纸栏"
                onClick={() => setEmojiOpen((v) => !v)}
              >
                <IconSmile size={14} />
                表情
              </button>
              {emojiOpen && (
                <EmojiBar
                  placement="above"
                  onSelect={(entry) => {
                    insertAtCursor(entry.insertText, entry.kind === 'sticker');
                    if (entry.kind === 'sticker') setEmojiOpen(false);
                  }}
                  onClose={() => setEmojiOpen(false)}
                  onToast={onToast}
                />
              )}
            </div>
            <button
              type="button"
              class="ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <IconImage size={14} />
              {uploading ? '上传中…' : '上传图片'}
            </button>
            {showShortHint && (
              <span
                class="ld-apple-num"
                style={{ fontSize: '11.5px', color: 'var(--ld-text-tertiary)' }}
                title={`站点最小回帖长度通常为 ${minPostLength} 字`}
              >
                {trimmedLen}/{minPostLength} 字
              </span>
            )}
          </div>

          <button
            type="button"
            class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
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
});
