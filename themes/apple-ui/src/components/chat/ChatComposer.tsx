import type { RefObject } from 'preact';
import type { LdChatMessage } from '@ld-shared/types/discourse';
import { getThemeRuntime, siteUrl } from '@ld-shared/theme/runtime';
import { EmojiBar } from '@ld-shared/ui/EmojiBar';
import { stripHtml } from '@ld-shared/utils/format';
import { absolutizePreviewUrl } from '@ld-shared/utils/markdown-preview';
import { IconClose, IconImage, IconSend, IconSmile } from '../Icons';

export interface PendingChatUpload {
  id: number;
  url: string;
}

interface ChatComposerProps {
  activeTitle: string;
  draft: string;
  sending: boolean;
  uploading: boolean;
  emojiOpen: boolean;
  replyTo: LdChatMessage | null;
  pendingUploads: PendingChatUpload[];
  textareaRef: RefObject<HTMLTextAreaElement>;
  fileInputRef: RefObject<HTMLInputElement>;
  onChangeDraft: (next: string) => void;
  onToggleEmoji: () => void;
  onCloseEmoji: () => void;
  onClearReply: () => void;
  onRemoveUpload: (id: number) => void;
  onUploadFile: (file: File) => void;
  onSend: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function ChatComposer({
  activeTitle,
  draft,
  sending,
  uploading,
  emojiOpen,
  replyTo,
  pendingUploads,
  textareaRef,
  fileInputRef,
  onChangeDraft,
  onToggleEmoji,
  onCloseEmoji,
  onClearReply,
  onRemoveUpload,
  onUploadFile,
  onSend,
  onToast,
}: ChatComposerProps) {
  return (
    <div class="ld-apple-composer-dock" style={{ padding: '10px 16px 12px' }}>
      {replyTo && (
        <div class="ld-apple-composer-reply-bar">
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            回复 @{replyTo.user.username}：{stripHtml(replyTo.cooked || replyTo.message).slice(0, 50)}
          </span>
          <button type="button" onClick={onClearReply} aria-label="取消回复消息">
            <IconClose size={14} />
          </button>
        </div>
      )}

      {pendingUploads.length > 0 && (
        <div class="ld-apple-chat-pending-uploads">
          {pendingUploads.map((u) => (
            <div key={u.id} class="ld-apple-chat-pending-thumb">
              <img src={absolutizePreviewUrl(u.url, getThemeRuntime().siteOrigin) || siteUrl(u.url)} alt="" />
              <button
                type="button"
                aria-label="移除图片"
                onClick={() => onRemoveUpload(u.id)}
              >
                <IconClose size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div class="ld-apple-composer-box">
        <textarea
          ref={textareaRef}
          class="ld-apple-composer-textarea"
          rows={1}
          style={{ minHeight: '36px', maxHeight: '140px' }}
          placeholder={`发消息给 ${activeTitle}…（Enter 发送，Shift+Enter 换行，支持粘贴图片）`}
          value={draft}
          onInput={(e) => onChangeDraft((e.target as HTMLTextAreaElement).value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData?.files || []).filter((f) =>
              f.type.startsWith('image/')
            );
            if (files.length > 0) {
              e.preventDefault();
              onUploadFile(files[0]);
            }
          }}
          onKeyDown={(e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSend();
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
                const f = (e.target as HTMLInputElement).files?.[0];
                if (f) onUploadFile(f);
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
                onClick={onToggleEmoji}
              >
                <IconSmile size={14} />
                表情
              </button>
              {emojiOpen && (
                <EmojiBar
                  placement="above"
                  onSelect={(entry) => {
                    const el = textareaRef.current;
                    const start =
                      el && typeof el.selectionStart === 'number' ? el.selectionStart : draft.length;
                    const end =
                      el && typeof el.selectionEnd === 'number' ? el.selectionEnd : draft.length;
                    const before = draft.slice(0, start);
                    const after = draft.slice(end);
                    const sep = entry.kind === 'sticker' && before && !before.endsWith('\n') ? '\n' : '';
                    const insertion = `${sep}${entry.insertText}`;
                    onChangeDraft(`${before}${insertion}${after}`);
                    if (entry.kind === 'sticker') onCloseEmoji();
                    const nextPos = start + insertion.length;
                    window.requestAnimationFrame(() => {
                      const box = textareaRef.current;
                      if (!box) return;
                      box.focus();
                      try {
                        box.setSelectionRange(nextPos, nextPos);
                      } catch {
                        /* ignore */
                      }
                    });
                  }}
                  onClose={onCloseEmoji}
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
              {uploading ? '上传中…' : '图片'}
            </button>
          </div>

          <button
            type="button"
            class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
            disabled={sending || (!draft.trim() && pendingUploads.length === 0)}
            onClick={onSend}
          >
            <IconSend size={13} />
            {sending ? '发送中…' : '发送'}
          </button>
        </div>
      </div>
    </div>
  );
}
