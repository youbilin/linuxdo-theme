import { useCallback, useEffect, useState } from 'preact/hooks';
import type { LdCurrentUser, LdSiteCapabilities } from '../types/discourse';
import {
  fetchCurrentSession,
  getSiteCapabilities,
  invalidateSessionCache,
  invalidateSiteCapabilities,
} from '../services/discourse-api';
import { readPreloadedCurrentUser, resetPreloadedCaches, whenPreloadedReady } from '../services/preloaded';

/** Preloaded `currentUser` is a near-complete session payload; fill the gaps. */
function userFromPreloaded(): LdCurrentUser | null {
  const raw = readPreloadedCurrentUser();
  if (!raw || !raw.id || typeof raw.username !== 'string') return null;
  return {
    ...(raw as unknown as LdCurrentUser),
    id: Number(raw.id),
    username: raw.username,
    avatar_template: typeof raw.avatar_template === 'string' ? raw.avatar_template : '',
    trust_level: typeof raw.trust_level === 'number' ? raw.trust_level : 0,
    unread_notifications: Number(raw.unread_notifications ?? 0),
    unread_high_priority_notifications: Number(raw.unread_high_priority_notifications ?? 0),
    all_unread_notifications_count: Number(raw.all_unread_notifications_count ?? 0),
    new_personal_messages_notifications_count: Number(raw.new_personal_messages_notifications_count ?? 0),
    can_create_topic: raw.can_create_topic !== false,
    can_chat: raw.can_chat !== false,
  };
}

interface SiteStoreSnapshot {
  capabilities: LdSiteCapabilities;
  user: LdCurrentUser | null;
}

const listeners = new Set<() => void>();
let snapshot: SiteStoreSnapshot | null = null;
let initialized = false;
let inFlightSession: Promise<void> | null = null;

function getSnapshot(): SiteStoreSnapshot {
  if (!snapshot) {
    snapshot = {
      capabilities: getSiteCapabilities(),
      user: userFromPreloaded(),
    };
  }
  return snapshot;
}

function notify(): void {
  for (const fn of listeners) fn();
}

function loadSession(force = false): void {
  if (inFlightSession && !force) return;
  const run = fetchCurrentSession(force ? { force: true } : undefined)
    .then((session) => {
      if (!session) return;
      snapshot = { ...getSnapshot(), user: session };
      notify();
    })
    .catch(() => {
      /* the preloaded values already rendered something usable */
    })
    .finally(() => {
      if (inFlightSession === run) inFlightSession = null;
    });
  inFlightSession = run;
}

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  void whenPreloadedReady().then((payloads) => {
    if (!payloads.raw) return;
    // The preloaded payload just became readable; drop every memo that may
    // have been populated from the empty first read (capabilities + the
    // custom-emoji table that maps `tieba_087` to an image URL).
    resetPreloadedCaches();
    invalidateSiteCapabilities();
    const prev = getSnapshot();
    const preloadedUser = userFromPreloaded();
    snapshot = {
      capabilities: getSiteCapabilities(),
      user: prev.user || preloadedUser,
    };
    notify();
  });
  loadSession(false);
}

/**
 * Site capabilities + session for a theme shell.
 *
 * Backed by a module-level store so calling `useSiteCapabilities()` from many
 * components (e.g. a list of `ReactionBar`s) shares one preloaded wait and one
 * session fetch instead of fanning out N identical requests.
 *
 *   const { capabilities, user } = useSiteCapabilities();
 *   buildReactionPickerOptions(capabilities.enabledReactions, capabilities.mainReactionId);
 */
export function useSiteCapabilities(): {
  capabilities: LdSiteCapabilities;
  user: LdCurrentUser | null;
  refresh: () => void;
} {
  const [state, setState] = useState<SiteStoreSnapshot>(() => getSnapshot());

  useEffect(() => {
    const sync = () => setState(getSnapshot());
    listeners.add(sync);
    ensureInitialized();
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const refresh = useCallback(() => {
    resetPreloadedCaches();
    invalidateSessionCache();
    invalidateSiteCapabilities();
    snapshot = {
      capabilities: getSiteCapabilities(),
      user: getSnapshot().user || userFromPreloaded(),
    };
    notify();
    loadSession(true);
  }, []);

  return { capabilities: state.capabilities, user: state.user, refresh };
}
