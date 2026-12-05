import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, RefObject } from 'preact';
import { apiLookupUploadUrls, apiPreviewMarkdown, apiUploadImage } from '../services/discourse-posts-api';
import { isAbortError } from '../services/http';
import { insertTextAtCursor } from '../theme/dom';
import {
  applyMarkdownLinePrefix,
  applyMarkdownLink,
  applyMarkdownWrap,
  type MarkdownEditResult,
  type MarkdownWrapSpec,
} from '../utils/markdown-edit';
import {
  applyResolvedUploadUrls,
  collectPreviewShortUrls,
  hydratePreviewImages,
  renderMarkdownFallback,
} from '../utils/markdown-preview';
import { enhanceDiscourseProse } from '../utils/rich-render';
import { getThemeRuntime } from '../theme/runtime';

const WRAP: Record<string, MarkdownWrapSpec> = {
  bold: { before: '**', after: '**', placeholder: '粗体' },
  italic: { before: '*', after: '*', placeholder: '斜体' },
  strike: { before: '~~', after: '~~', placeholder: '删除线' },
  code: { before: '`', after: '`', placeholder: '代码' },
  fence: { before: '```\n', after: '\n```', placeholder: '代码块' },
};

type PreviewPhase = 'idle' | 'loading' | 'discourse' | 'local';

export interface MarkdownComposerProps {
  value: string;
  onChange: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  topicId?: number;
  sourceLabel: string;
  placeholder?: string;
  minHeight?: number;
  layout?: 'split' | 'dock';
  previewOpen?: boolean;
  onPreviewOpenChange?: (open: boolean) => void;
  onPasteImage?: (file: File) => void;
  onSubmitShortcut?: () => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
  toolbarExtra?: ComponentChildren;
}

export function MarkdownComposer({
  value,
  onChange,
  textareaRef,
  topicId,
  sourceLabel,
  placeholder,
  minHeight = 180,
  layout = 'split',
  previewOpen,
  onPreviewOpenChange,
  onPasteImage,
  onSubmitShortcut,
  onToast,
  toolbarExtra,
}: MarkdownComposerProps) {
  const prefix = getThemeRuntime().classPrefix;
  const previewRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef(value);
  const syncLock = useRef<'source' | 'preview' | null>(null);
  const seenUploads = useRef<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [html, setHtml] = useState('');
  const [phase, setPhase] = useState<PreviewPhase>('idle');
  const [fullscreen, setFullscreen] = useState(false);
  const [internalPreview, setInternalPreview] = useState(layout === 'split');
  valueRef.current = value;
  const showPreview = previewOpen ?? internalPreview;
  const setShowPreview = (open: boolean) => {
    onPreviewOpenChange?.(open);
    if (previewOpen === undefined) setInternalPreview(open);
  };
  const uploadCount = (value.match(/upload:\/\//g) || []).length;

  useEffect(() => {
    if (seenUploads.current === null) {
      seenUploads.current = uploadCount;
      if (uploadCount > 0) setShowPreview(true);
      return;
    }
    if (uploadCount > seenUploads.current) setShowPreview(true);
    seenUploads.current = uploadCount;
  }, [uploadCount]);

  useEffect(() => {
    if (!showPreview || !value.trim()) {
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
          setHtml(renderMarkdownFallback(value, getThemeRuntime().siteOrigin || location.origin));
          setPhase('local');
        }
      })();
    }, 280);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [value, topicId, showPreview]);

  useEffect(() => {
    const el = previewRef.current;
    if (!el || !html) return;
    const origin = getThemeRuntime().siteOrigin || location.origin;
    delete el.dataset.ldProseDone;
    hydratePreviewImages(el, origin);
    enhanceDiscourseProse(el, { autoFoldLongCode: false });
    const shorts = collectPreviewShortUrls(el);
    if (shorts.length === 0) return;
    const ctrl = new AbortController();
    void apiLookupUploadUrls(shorts, ctrl.signal)
      .then((resolved) => {
        if (ctrl.signal.aborted || !el.isConnected) return;
        applyResolvedUploadUrls(el, resolved);
      })
      .catch((err) => {
        if (ctrl.signal.aborted || isAbortError(err)) return;
      });
    return () => ctrl.abort();
  }, [html]);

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

  const uploadOwn = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      onChange(insertTextAtCursor(textareaRef.current, valueRef.current, res.markdown, true));
      setShowPreview(true);
      onToast?.('图片已上传并插入', 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleImageFile = (file: File) => {
    setShowPreview(true);
    if (onPasteImage) {
      onPasteImage(file);
      return;
    }
    void uploadOwn(file);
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
    phase === 'discourse' ? '实时预览' : phase === 'local' ? '本地预览' : phase === 'loading' ? '预览中…' : '实时预览';

  return (
    <div
      class={`${prefix}-md-composer${layout === 'dock' ? ' is-dock' : ''}${showPreview ? ' is-preview' : ''}${fullscreen ? ' is-fullscreen' : ''}`}
    >
      <div class={`${prefix}-md-tools`} role="toolbar" aria-label="Markdown 工具栏">
        <button type="button" class={`${prefix}-md-tool`} title="粗体" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.bold))}>B</button>
        <button type="button" class={`${prefix}-md-tool is-italic`} title="斜体" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.italic))}>I</button>
        <button type="button" class={`${prefix}-md-tool is-strike`} title="删除线" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.strike))}>S</button>
        <button type="button" class={`${prefix}-md-tool`} title="标题" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownLinePrefix(v, s, e, '## '))}>H</button>
        <button type="button" class={`${prefix}-md-tool`} title="引用" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownLinePrefix(v, s, e, '> '))}>“</button>
        <button type="button" class={`${prefix}-md-tool`} title="行内代码" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.code))}>{'</>'}</button>
        <button type="button" class={`${prefix}-md-tool`} title="代码块" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownWrap(v, s, e, WRAP.fence))}>代码块</button>
        <button type="button" class={`${prefix}-md-tool`} title="列表" onMouseDown={keepCaret} onClick={() => withSelection((v, s, e) => applyMarkdownLinePrefix(v, s, e, '- '))}>列表</button>
        <button type="button" class={`${prefix}-md-tool`} title="链接" onMouseDown={keepCaret} onClick={() => withSelection(applyMarkdownLink)}>链接</button>
        <button
          type="button"
          class={`${prefix}-md-tool`}
          title="上传图片"
          disabled={uploading}
          onMouseDown={keepCaret}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? '上传中…' : '图片'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const input = e.target as HTMLInputElement;
            const file = input.files?.[0];
            input.value = '';
            if (file) handleImageFile(file);
          }}
        />
        <button
          type="button"
          class={`${prefix}-md-tool${showPreview ? ' is-on' : ''}`}
          title={showPreview ? '关闭预览' : '打开预览'}
          aria-pressed={showPreview}
          onMouseDown={keepCaret}
          onClick={() => setShowPreview(!showPreview)}
        >
          {showPreview ? '关闭预览' : '预览'}
        </button>
        <button
          type="button"
          class={`${prefix}-md-tool${fullscreen ? ' is-on' : ''}`}
          title={fullscreen ? '退出全屏' : '全屏编辑'}
          aria-pressed={fullscreen}
          onMouseDown={keepCaret}
          onClick={() => setFullscreen((open) => !open)}
        >
          {fullscreen ? '退出全屏' : '全屏'}
        </button>
        {toolbarExtra}
      </div>

      <div class={`${prefix}-edit-split`}>
        <label class={`${prefix}-edit-pane`}>
          <span class={`${prefix}-edit-label`}>{sourceLabel}</span>
          <textarea
            ref={textareaRef}
            class={`${prefix}-edit-textarea`}
            style={{ minHeight: `${minHeight}px` }}
            placeholder={placeholder}
            value={value}
            spellcheck={false}
            onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)}
            onScroll={() => syncScroll('source')}
            onPaste={(e) => {
              const file = Array.from(e.clipboardData?.files || []).find((item) => item.type.startsWith('image/'));
              if (!file) return;
              e.preventDefault();
              handleImageFile(file);
            }}
            onKeyDown={(e) => {
              if (e.isComposing || e.keyCode === 229 || !onSubmitShortcut) return;
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                onSubmitShortcut();
              }
            }}
          />
        </label>
        {showPreview && (
          <div class={`${prefix}-edit-pane`}>
            <span class={`${prefix}-edit-label`}>{phaseLabel}</span>
            <div
              ref={previewRef}
              class={`${prefix}-prose ${prefix}-edit-preview`}
              data-ld-part="prose"
              data-ld-preview="1"
              onScroll={() => syncScroll('preview')}
              dangerouslySetInnerHTML={{
                __html: html || `<p class="${prefix}-edit-empty">输入 Markdown 后在这里实时对照</p>`,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function keepCaret(event: { preventDefault: () => void }): void {
  event.preventDefault();
}
