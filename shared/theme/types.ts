/* Shared type aliases used across services and theme helpers. */

/** Result of injecting a stylesheet: the marker id and the node carrying it. */
export interface StyleHandle {
  id: string;
  node: HTMLElement | null;
}

/** A disposable listener/observer collected so teardown is one call. */
export interface Disposable {
  dispose(): void;
}

/** Per-theme settings patch, used by the settings hook. */
export type SettingsPatch<T> = Partial<T>;
