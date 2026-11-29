import type { ToastMessage } from '@ld-shared/types/discourse';
import { getThemeRuntime } from '@ld-shared/theme/runtime';

export function ToastStack({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;
  const prefix = getThemeRuntime().classPrefix;
  return (
    <div class={`${prefix}-toasts`} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} class={`${prefix}-toast${t.tone ? ` is-${t.tone}` : ''}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
