/* ==========================================================================
   GM_* surface used by the shared SDK
   A userscript only gets these globals when a manager is installed, so they are
   declared once here instead of in every theme entry. Each is optional at
   runtime: the SDK probes `typeof GM_* === 'function'` and falls back to
   `localStorage` / `fetch` / a plain `<style>`.

   `declare global` is required because this file is a module (`export {}`), and
   ambient declarations inside a module do not leak to importers otherwise.
   ========================================================================== */

declare global {
  const unsafeWindow: Window & Record<string, unknown>;
  function GM_addStyle(css: string): HTMLStyleElement | void;
  function GM_getValue<T>(key: string, defaultValue: T): T;
  function GM_setValue<T>(key: string, value: T): void;
  function GM_deleteValue(key: string): void;
  function GM_listValues(): string[];
  function GM_registerMenuCommand(caption: string, onClick: () => void): void;
  function GM_unregisterMenuCommand(caption: string): void;
  function GM_xmlhttpRequest(details: {
    method?: string;
    url: string;
    headers?: Record<string, string>;
    data?: string;
    responseType?: string;
    timeout?: number;
    withCredentials?: boolean;
    anonymous?: boolean;
    nocache?: boolean;
    revalidate?: boolean;
    onload?: (response: {
      status: number;
      responseText: string;
      responseHeaders?: string;
      finalUrl?: string;
    }) => void;
    onerror?: (error?: unknown) => void;
    ontimeout?: () => void;
  }): { abort(): void } | void;
}

export {};
