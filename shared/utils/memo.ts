import { Component, createElement, type FunctionComponent } from 'preact';

function shallowDiffers(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  for (const key in a) {
    if (key !== '__source' && !(key in b)) return true;
  }
  for (const key in b) {
    if (key !== '__source' && a[key] !== b[key]) return true;
  }
  return false;
}

/**
 * Lightweight zero-overhead `memo` for pure Preact components.
 *
 * Importing `memo` from `preact/compat` drags in ~6 KB of React compatibility
 * shims and installs global `options.vnode` / `options.event` hooks that clone
 * every VNode's props object on every render. This pure-Preact wrapper uses
 * standard `Component.shouldComponentUpdate` with zero per-VNode side effects.
 */
export function memo<P extends object>(
  Comp: FunctionComponent<P>,
  comparer?: (prev: Readonly<P>, next: Readonly<P>) => boolean
): FunctionComponent<P> {
  class Memoed extends Component<P> {
    static displayName = `Memo(${Comp.displayName || Comp.name || 'Component'})`;

    shouldComponentUpdate(nextProps: Readonly<P>): boolean {
      return comparer
        ? !comparer(this.props, nextProps)
        : shallowDiffers(
            this.props as Record<string, unknown>,
            nextProps as Record<string, unknown>
          );
    }

    render(props: Readonly<P>) {
      return createElement(Comp, props as P);
    }
  }
  return Memoed as unknown as FunctionComponent<P>;
}
