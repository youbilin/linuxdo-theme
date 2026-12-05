import { useCallback, useEffect, useRef } from 'preact/hooks';
import { prefetchTopic } from '../services/discourse-api';
import { isCfChallengeActive } from '../services/http';

export interface TopicPrefetchOptions {
  /** Skip prefetching (e.g. low-memory mode). */
  disabled?: boolean;
  /** Debounce for hover/focus intent in milliseconds (default 150ms). */
  delayMs?: number;
}

export interface TopicPrefetchHandlers {
  /** Debounced prefetch for mouseover / keyboard focus / J-K selection. */
  schedule: (topicId: number, postNumber?: number) => void;
  /** Immediate prefetch on pointerdown so click→open feels instantaneous. */
  eager: (topicId: number, postNumber?: number) => void;
  /** Cancel any pending debounced hover prefetch. */
  cancel: () => void;
}

function isSaveDataEnabled(): boolean {
  try {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    return Boolean(nav.connection?.saveData);
  } catch {
    return false;
  }
}

/**
 * Shared intent-based topic prefetcher.
 *
 * Combining a short hover/focus debounce (150ms) with an immediate pointerdown
 * kick gives an ~80-250ms head start before the click event finishes, so
 * opening a topic sheet feels instantaneous without spamming Discourse.
 */
export function useTopicPrefetch(options: TopicPrefetchOptions = {}): TopicPrefetchHandlers {
  const { disabled = false, delayMs = 150 } = options;
  const timerRef = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  const schedule = useCallback(
    (topicId: number, postNumber?: number) => {
      if (disabled || isSaveDataEnabled() || isCfChallengeActive()) return;
      cancel();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (!isCfChallengeActive()) prefetchTopic(topicId, postNumber);
      }, delayMs);
    },
    [disabled, delayMs, cancel]
  );

  const eager = useCallback(
    (topicId: number, postNumber?: number) => {
      if (disabled || isSaveDataEnabled() || isCfChallengeActive()) return;
      cancel();
      prefetchTopic(topicId, postNumber);
    },
    [disabled, cancel]
  );

  return { schedule, eager, cancel };
}
