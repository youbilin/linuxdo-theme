import type { ToastMessage } from '@ld-shared/types/discourse';

export function ToastStack({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;
  return (
    <div class="ld-toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} class={`ld-toast${t.tone ? ` is-${t.tone}` : ''}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
