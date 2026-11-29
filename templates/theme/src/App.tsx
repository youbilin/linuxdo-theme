import { getThemeRuntime } from '@ld-shared/theme/runtime';

/**
 * Minimal, working shell. Replace the markup with your own feed / topic views;
 * shared services (`@ld-shared/services/discourse-api`) already give you
 * session, feed, topic and mutation APIs with caching, CSRF retry and
 * concurrency limits.
 */
export function App() {
  const runtime = getThemeRuntime();
  return (
    <div class={`${runtime.classPrefix}-shell`}>
      <header class={`${runtime.classPrefix}-hero`}>
        <p class={`${runtime.classPrefix}-eyebrow`}>{runtime.brand.name}</p>
        <h1>{runtime.displayName}</h1>
        <p class={`${runtime.classPrefix}-subtitle`}>
          主题骨架已就绪。编辑 <code>src/App.tsx</code> 开始实现你的界面。
        </p>
      </header>
    </div>
  );
}
