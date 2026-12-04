import { useEffect, useRef } from 'preact/hooks';
import type { LdTopicListItem } from '../types/discourse';
import { themeRootElement, themeScrollElement } from '../theme/dom';

/**
 * Owns the document title and the "scrolled under the glass bar" flag.
 *
 * Both are classic sources of jank: the title was being written from three
 * places (topic load, close, popstate) and each one raced the others, while a
 * scroll listener that called setState on every frame would re-render the
 * whole shell. Here the title is derived and the scroll flag flips only on
 * threshold crossings.
 *
 * The root and scroller are resolved through `themeRootElement()` /
 * `themeScrollElement()`, so this hook works for any theme without knowing its
 * class prefix.
 */
export function useDocumentChrome(opts: {
  title: { current: string };
  brandName: string;
  activeTopic: { id: number } | null;
  topics: LdTopicListItem[];
}): void {
  const { title, brandName, activeTopic, topics } = opts;
  const activeTopicId = activeTopic?.id ?? null;
  const scrolledRef = useRef(false);

  useEffect(() => {
    if (activeTopicId === null) {
      document.title = title.current;
      return;
    }
    const hit = topics.find((t) => t.id === activeTopicId);
    if (hit?.title) document.title = `${hit.title} - ${brandName}`;
  }, [activeTopicId, topics, brandName, title]);

  useEffect(() => {
    const root = themeRootElement();
    const scroller = themeScrollElement();
    if (!root || !scroller) return;

    let frame = 0;
    const apply = () => {
      frame = 0;
      const next = scroller.scrollTop > 4;
      if (next === scrolledRef.current) return;
      scrolledRef.current = next;
      root.setAttribute('data-scrolled', String(next));
    };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(apply);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    apply();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      scroller.removeEventListener('scroll', onScroll);
      root.removeAttribute('data-scrolled');
    };
  }, []);
}
