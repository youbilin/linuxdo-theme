import { useEffect, useRef, useState } from 'preact/hooks';
import { apiPreviewMarkdown } from '@ld-shared/services/discourse-posts-api';
import { isAbortError } from '@ld-shared/services/http';
import {
  applyMarkdownLinePrefix,
  applyMarkdownLink,
  applyMarkdownWrap,
  type MarkdownEditResult,
  type MarkdownWrapSpec,
} from '@ld-shared/utils/markdown-edit';
import { renderMarkdownFallback } from '@ld-shared/utils/markdown-preview';
import { enhanceDiscourseProse } from '@ld-shared/utils/rich-render';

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

const WRAP: Record<string, MarkdownWrapSpec> = {
  bold: { before: '**', after: '**', placeholder: '粗体' },
  italic: { before: '*', after: '*', placeholder: '斜体' },
  strike: { before: '~~', after: '~~', placeholder: '删除线' },
  code: { before: '`', after: '`', placeholder: '代码' },
  fence: { before: '```\n', after: '\n```', placeholder: '代码块' },
};

type PreviewPhase = 'idle' | 'loading' | 'discourse' | 'local';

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
  const previewRef = useRef<HTMLDivElement>(null);
  const syncLock = useRef<'source' | 'preview' | null>(null);
  const [html, setHtml] = useState('');
  const [phase, setPhase] = useState<PreviewPhase>('idle');

  useEffect(() => {
    if (!value.trim()) {
      setHtml('');
      setPhase('idle');
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        setPhase('loading');
        try {
          const cooked = await apiPreviewMarkdown(value, topicId, ctrl.signal);
          if (ctrl.signal.aborted) return;
          if (cooked) {
            setHtml(cooked);
            setPhase('discourse');
            return;
          }
        } catch (err) {
          if (ctrl.signal.aborted || isAbortError(err)) return;
        }
        if (!ctrl.signal.aborted) {
          setHtml(renderMarkdownFallback(value));
          setPhase('local');
        }
      })();
    }, 280);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [value, topicId]);

  useEffect(() => {
    const el = previewRef.current;
    if (!el || !html) return;
    delete el.dataset.ldProseDone;
    enhanceDiscourseProse(el, { autoFoldLongCode: false, onToast });
  }, [html, onToast]);

  const apply = (edit: MarkdownEditResult) => {
    onChange(edit.value);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      try {
        el.setSelectionRange(edit.selectionStart, edit.selectionEnd);
      } catch {
        /* ignore */
      }
    });
  };

  const withSelection = (fn: (value: string, start: number, end: number) => MarkdownEditResult) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    apply(fn(value, start, end));
  };

  const syncScroll = (from: 'source' | 'preview') => {
    const source = textareaRef.current;
    const preview = previewRef.current;
    if (!source || !preview || syncLock.current === from) return;
    const origin = from === 'source' ? source : preview;
    const target = from === 'source' ? preview : source;
    const originMax = origin.scrollHeight - origin.clientHeight;
    const targetMax = target.scrollHeight - target.clientHeight;
    syncLock.current = from === 'source' ? 'preview' : 'source';
    target.scrollTop = originMax <= 0 || targetMax <= 0 ? 0 : (origin.scrollTop / originMax) * targetMax;
    window.requestAnimationFrame(() => {
      syncLock.current = null;
    });
  };

  const phaseLabel =
    phase === 'discourse' ? 'Discourse 对照' : phase === 'local' ? '本地对照' : phase === 'loading' ? '对照中…' : '对照预览';

  return (
    <div class="ld-apple-edit-shell">
      <div class="ld-apple-md-toolbar" role="toolbar" aria-label="Markdown 工具栏">
        <button type="button" class="ld-apple-md-tool" title="粗体" onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.bold))}>
          B
        </button>
        <button type="button" class="ld-apple-md-tool is-italic" title="斜体" onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.italic))}>
          I
        </button>
        <button type="button" class="ld-apple-md-tool is-strike" title="删除线" onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.strike))}>
          S
        </button>
        <button type="button" class="ld-apple-md-tool" title="标题" onClick={() => withSelection((v, s, e) => applyMarkdownLinePrefix(v, s, e, '## '))}>
          H
        </button>
        <button type="button" class="ld-apple-md-tool" title="引用" onClick={() => withSelection((v, s, e) => applyMarkdownLinePrefix(v, s, e, '> '))}>
          “
        </button>
        <button type="button" class="ld-apple-md-tool" title="行内代码" onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.code))}>
          {'</>'}
        </button>
        <button type="button" class="ld-apple-md-tool" title="代码块" onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.fence))}>
          代码块
        </button>
        <button type="button" class="ld-apple-md-tool" title="列表" onClick={() => withSelection((v, s, e) => applyMarkdownLinePrefix(v, s, e, '- '))}>
          列表
        </button>
        <button type="button" class="ld-apple-md-tool" title="链接" onClick={() => withSelection(applyMarkdownLink)}>
          链接
        </button>
      </div>

      <div class="ld-apple-edit-split">
        <label class="ld-apple-edit-pane">
          <span class="ld-apple-edit-pane-label">Markdown · #{postNumber}</span>
          <textarea
            ref={textareaRef}
            class="ld-apple-edit-textarea"
            value={value}
            spellcheck={false}
            onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)}
            onScroll={() => syncScroll('source')}
          />
        </label>
        <div class="ld-apple-edit-pane">
          <span class="ld-apple-edit-pane-label">{phaseLabel}</span>
          <div
            ref={previewRef}
            class="ld-apple-prose ld-apple-edit-preview"
            data-ld-part="prose"
            onScroll={() => syncScroll('preview')}
            dangerouslySetInnerHTML={{
              __html: html || '<p class="ld-apple-edit-empty">预览会跟左侧 Markdown 对照显示</p>',
            }}
          />
        </div>
      </div>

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
