/* ==========================================================================
   Discourse MessageBus Bridge
   Piggybacks on LINUX DO's live `window.MessageBus` (connected to
   `https://ping.ldstatic.com/`) so themes receive instant real-time pushes
   for `/latest`, `/notification/{userId}`, and `/chat/{channelId}` with ZERO
   extra long-poll connections or Cloudflare rate-limit overhead.
   ========================================================================== */

import type {} from '../types/gm';

interface DiscourseMessageBus {
  subscribe: (channel: string, callback: (data: unknown, lastId?: number) => void, lastId?: number) => void;
  unsubscribe: (channel: string, callback?: (data: unknown) => void) => void;
}

function getNativeMessageBus(): DiscourseMessageBus | null {
  try {
    const win = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window) as unknown as {
      MessageBus?: DiscourseMessageBus;
    };
    const mb = win?.MessageBus;
    if (mb && typeof mb.subscribe === 'function' && typeof mb.unsubscribe === 'function') {
      return mb;
    }
  } catch {
    /* cross-realm access not available */
  }
  return null;
}

export function hasNativeMessageBus(): boolean {
  return getNativeMessageBus() !== null;
}

/**
 * Subscribes to a Discourse MessageBus channel and returns an idempotent
 * disposer. Safe no-op when MessageBus is unavailable (e.g. offline/tests).
 */
export function subscribeMessageBus(
  channel: string,
  handler: (data: unknown) => void
): () => void {
  const mb = getNativeMessageBus();
  if (!mb || !channel) return () => {};

  const wrapped = (data: unknown) => {
    try {
      handler(data);
    } catch {
      /* never break Discourse's native MessageBus dispatch loop */
    }
  };

  try {
    mb.subscribe(channel, wrapped);
  } catch {
    return () => {};
  }

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    try {
      mb.unsubscribe(channel, wrapped);
    } catch {
      /* ignore teardown errors */
    }
  };
}
