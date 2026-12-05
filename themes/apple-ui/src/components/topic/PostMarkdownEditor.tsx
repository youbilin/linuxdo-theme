import { useRef } from 'preact/hooks';
import { MarkdownComposer } from './MarkdownComposer';

interface PostMarkdownEditorProps {
  postNumber: number;
  topicId?: number;
  value: string;
  saving: boolean;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function PostMarkdownEditor({
  postNumber,
  topicId,
  value,
  saving,
  onChange,
  onCancel,
  onSave,
  onToast,
}: PostMarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  return (
    <div class="ld-apple-edit-shell">
      <MarkdownComposer
        value={value}
        onChange={onChange}
        textareaRef={textareaRef}
        topicId={topicId}
        sourceLabel={`Markdown · #${postNumber}`}
        minHeight={220}
        onToast={onToast}
      />

      <div class="ld-apple-composer-bar">
        <span class="ld-apple-edit-hint">左侧修改，右侧对照渲染结果</span>
        <div class="ld-apple-edit-actions">
          <button type="button" class="ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
            disabled={saving || !value.trim()}
            onClick={onSave}
          >
            {saving ? '保存中…' : '保存修改'}
          </button>
        </div>
      </div>
    </div>
  );
}
