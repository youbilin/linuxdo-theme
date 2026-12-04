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
 * disposer. Because userscripts mount early (before Discourse's Ember bundles
 * finish initializing `window.MessageBus`), this retries briefly on a bounded
 * schedule until MessageBus appears, and cancels cleanly if disposed early.
 */
export function subscribeMessageBus(
  channel: string,
  handler: (data: unknown) => void
): () => void {
  if (!channel) return () => {};

  const wrapped = (data: unknown) => {
    try {
      handler(data);
    } catch {
      /* never break Discourse's native MessageBus dispatch loop */
    }
  };

  let active = true;
  let attachedBus: DiscourseMessageBus | null = null;
  let retryTimer: number | null = null;
  let attempts = 0;

  const tryAttach = () => {
    if (!active || attachedBus) return;
    const mb = getNativeMessageBus();
    if (mb) {
      try {
        mb.subscribe(channel, wrapped);
        attachedBus = mb;
      } catch {
        /* ignore subscribe failure */
      }
      return;
    }
    if (typeof window === 'undefined' || attempts >= 12) return;
    attempts += 1;
    // Short ramp: 200ms → 300ms → … → 1000ms (~7.5s total window for Ember boot)
    const wait = Math.min(1000, 150 + attempts * 80);
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      tryAttach();
    }, wait);
  };

  tryAttach();

  return () => {
    if (!active) return;
    active = false;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (attachedBus) {
      try {
        attachedBus.unsubscribe(channel, wrapped);
      } catch {
        /* ignore teardown errors */
      }
      attachedBus = null;
    }
  };
}
