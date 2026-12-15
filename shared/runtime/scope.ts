/* ==========================================================================
   Deterministic Resource Scope
   - Every listener, timer, MutationObserver, injected <style>, and DOM node
     owned by a theme or feature module registers here.
   - `dispose()` tears everything down in strict LIFO reverse order, guaranteeing
     zero memory/timer/CSS leaks when toggling features or switching themes.
   - Visibility-aware intervals automatically pause when the tab is hidden.
   ========================================================================== */

export interface IntervalOptions {
  /** Pause firing while `document.hidden === true` (default: true). */
  pauseWhenHidden?: boolean;
}

export class Scope {
  private cleanups: Array<() => void> = [];
  private children = new Set<Scope>();
  private _disposed = false;

  get disposed(): boolean {
    return this._disposed;
  }

  /** Registers an arbitrary teardown callback. Runs immediately if already disposed. */
  add(cleanup: () => void): () => void {
    if (this._disposed) {
      try {
        cleanup();
      } catch {
        /* ignore */
      }
      return () => {};
    }
    let active = true;
    const wrapped = () => {
      if (!active) return;
      active = false;
      cleanup();
    };
    this.cleanups.push(wrapped);
    return () => {
      if (!active) return;
      active = false;
      const idx = this.cleanups.indexOf(wrapped);
      if (idx !== -1) this.cleanups.splice(idx, 1);
      try {
        cleanup();
      } catch {
        /* ignore */
      }
    };
  }

  /** Creates a nested scope disposed automatically when this parent disposes. */
  child(): Scope {
    const sub = new Scope();
    if (this._disposed) {
      sub.dispose();
      return sub;
    }
    this.children.add(sub);
    sub.add(() => {
      this.children.delete(sub);
    });
    return sub;
  }

  /** Registers an event listener removed automatically on dispose. */
  on<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    listener: (ev: WindowEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): () => void;
  on<K extends keyof DocumentEventMap>(
    target: Document,
    type: K,
    listener: (ev: DocumentEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): () => void;
  on<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    listener: (ev: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions
  ): () => void;
  on(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): () => void;
  on(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): () => void {
    if (this._disposed) return () => {};
    target.addEventListener(type, listener, options);
    return this.add(() => target.removeEventListener(type, listener, options));
  }

  /**
   * Registers a timer that clears on dispose and (by default) does not fire
   * while `document.hidden === true`, preventing background tab wakeups.
   */
  interval(fn: () => void, ms: number, options: IntervalOptions = {}): () => void {
    if (this._disposed) return () => {};
    const pauseWhenHidden = options.pauseWhenHidden !== false;
    const id = globalThis.setInterval(() => {
      if (this._disposed) return;
      if (pauseWhenHidden && typeof document !== 'undefined' && document.hidden) return;
      fn();
    }, ms);
    return this.add(() => globalThis.clearInterval(id));
  }

  /** Registers a one-shot timeout cleared automatically on dispose. */
  timeout(fn: () => void, ms: number): () => void {
    if (this._disposed) return () => {};
    let done = false;
    const id = globalThis.setTimeout(() => {
      done = true;
      if (!this._disposed) fn();
    }, ms);
    return this.add(() => {
      if (!done) {
        done = true;
        globalThis.clearTimeout(id);
      }
    });
  }

  /** Registers a MutationObserver disconnected automatically on dispose. */
  observe(
    target: Node,
    callback: MutationCallback,
    options: MutationObserverInit
  ): MutationObserver | null {
    if (this._disposed || typeof MutationObserver === 'undefined') return null;
    const observer = new MutationObserver(callback);
    observer.observe(target, options);
    this.add(() => observer.disconnect());
    return observer;
  }

  /**
   * Injects or updates a scoped `<style>` tag identified by `id` and removes it
   * cleanly when this scope (or the returned handle) is disposed.
   */
  style(id: string, css: string): () => void {
    if (this._disposed || typeof document === 'undefined') return () => {};
    const attr = `data-ld-scope-style`;
    let el = document.querySelector<HTMLStyleElement>(`style[${attr}="${id}"]`);
    if (!el) {
      el = document.createElement('style');
      el.setAttribute(attr, id);
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = css;
    const node = el;
    return this.add(() => {
      if (node.parentNode) node.remove();
    });
  }

  /** Appends an element to `parent` and removes it cleanly on dispose. */
  mountNode<T extends Node>(parent: Node, node: T): T {
    if (this._disposed) return node;
    parent.appendChild(node);
    this.add(() => {
      if (node.parentNode) node.parentNode.removeChild(node);
    });
    return node;
  }

  /** Disposes all child scopes and cleanups in reverse registration order. */
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;

    const kids = [...this.children];
    this.children.clear();
    for (let i = kids.length - 1; i >= 0; i -= 1) {
      try {
        kids[i].dispose();
      } catch {
        /* ignore */
      }
    }

    const list = this.cleanups.splice(0, this.cleanups.length);
    for (let i = list.length - 1; i >= 0; i -= 1) {
      try {
        list[i]();
      } catch {
        /* ignore */
      }
    }
  }
}
