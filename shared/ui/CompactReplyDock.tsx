import { useEffect, useRef, useState } from 'preact/hooks';
import { MarkdownComposer } from './MarkdownComposer';

export interface CompactReplyDockProps {
  topicId?: number;
  value: string;
  onChange: (value: string) => void;
  replying: boolean;
  onSubmit: () => unknown | Promise<unknown>;
  sourceLabel: string;
  placeholder: string;
  collapsedPlaceholder?: string;
  submitLabel?: string;
  submittingLabel?: string;
  expandSignal?: number;
  sticky?: boolean;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/**
 * Slim bottom-docked reply bar (42px collapsed) that expands into the full
 * MarkdownComposer on demand, keeping maximum vertical reading space while
 * always staying reachable regardless of post stream length.
 */
export function CompactReplyDock({
  topicId,
  value,
  onChange,
  replying,
  onSubmit,
  sourceLabel,
  placeholder,
  collapsedPlaceholder,
  submitLabel = '发送回复',
  submittingLabel = '发送中…',
  expandSignal = 0,
  sticky = false,
  onToast,
}: CompactReplyDockProps) {
  const [expanded, setExpanded] = useState(() => value.trim().length > 0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prevValueRef = useRef(value);
  const prevSignalRef = useRef(expandSignal);

  useEffect(() => {
    setExpanded(false);
  }, [topicId]);

  useEffect(() => {
    if (prevValueRef.current.trim().length > 0 && value === '') {
      setExpanded(false);
    }
    prevValueRef.current = value;
  }, [value]);

  useEffect(() => {
    if (expandSignal > prevSignalRef.current) {
      setExpanded(true);
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    }
    prevSignalRef.current = expandSignal;
  }, [expandSignal]);

  const openDock = () => {
    setExpanded(true);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  return (
    <div
      data-ld-reply-dock="1"
      data-ld-reply-sticky={sticky ? '1' : undefined}
      data-ld-reply-expanded={expanded ? '1' : '0'}
      data-ld-part="reply-dock"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded && !value.trim()) {
          e.stopPropagation();
          setExpanded(false);
        }
      }}
    >
      {!expanded ? (
        <div data-ld-reply-collapsed="1">
          <button
            type="button"
            data-ld-reply-trigger="1"
            onClick={openDock}
          >
            {value.trim() ? value.trim() : collapsedPlaceholder || placeholder}
          </button>
          <button
            type="button"
            data-ld-reply-open-btn="1"
            onClick={openDock}
          >
            {submitLabel}
          </button>
        </div>
      ) : (
        <div data-ld-reply-panel="1">
          <MarkdownComposer
            value={value}
            onChange={onChange}
            textareaRef={textareaRef}
            topicId={topicId}
            sourceLabel={sourceLabel}
            placeholder={placeholder}
            minHeight={56}
            layout="dock"
            onSubmitShortcut={() => void onSubmit()}
            onToast={onToast}
          />
          <div data-ld-reply-foot="1">
            <span data-ld-reply-hint="1">Ctrl+Enter 发送 · Esc 收起</span>
            <div data-ld-reply-actions="1">
              <button
                type="button"
                data-ld-reply-collapse="1"
                onClick={() => setExpanded(false)}
              >
                收起
              </button>
              <button
                type="button"
                data-ld-reply-submit="1"
                disabled={replying || !value.trim()}
                onClick={() => void onSubmit()}
              >
                {replying ? submittingLabel : submitLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
