import { useCallback, useEffect, useState } from 'preact/hooks';
import type { LdCurrentUser, LdSiteCapabilities } from '../types/discourse';
import {
  fetchCurrentSession,
  getSiteCapabilities,
  invalidateSessionCache,
  invalidateSiteCapabilities,
} from '../services/discourse-api';
import { readPreloadedCurrentUser, resetPreloadedCaches, whenPreloadedReady } from '../services/preloaded';
import { subscribeCfChallenge } from '../services/http';
import { getThemeRuntime } from '../theme/runtime';
import { CF_VERIFIED_STORAGE_KEY } from '../bootstrap/prepaint';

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

function isSameUser(a: LdCurrentUser | null, b: LdCurrentUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.username === b.username &&
    a.trust_level === b.trust_level &&
    a.avatar_template === b.avatar_template &&
    a.unread_notifications === b.unread_notifications &&
    a.unread_high_priority_notifications === b.unread_high_priority_notifications &&
    a.all_unread_notifications_count === b.all_unread_notifications_count &&
    a.new_personal_messages_notifications_count === b.new_personal_messages_notifications_count &&
    a.can_create_topic === b.can_create_topic &&
    a.can_chat === b.can_chat
  );
}

function loadSession(force = false): void {
  if (inFlightSession && !force) return;
  const run = fetchCurrentSession(force ? { force: true } : undefined)
    .then((session) => {
      if (!session) return;
      const prev = getSnapshot();
      if (isSameUser(prev.user, session)) return;
      snapshot = { ...prev, user: session };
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

  const refreshIfAnonymous = () => {
    if (!getSnapshot().user) {
      invalidateSessionCache();
      loadSession(true);
    }
  };

  subscribeCfChallenge((active) => {
    if (!active) refreshIfAnonymous();
  });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('ld:ext-cf-cleared', refreshIfAnonymous);
    window.addEventListener('storage', (e: StorageEvent) => {
      if (e.key === CF_VERIFIED_STORAGE_KEY && e.newValue) {
        refreshIfAnonymous();
      }
    });
  }

  const siteOrigin = getThemeRuntime().siteOrigin;
  const isCrossOriginHost = (() => {
    try {
      return Boolean(siteOrigin && typeof location !== 'undefined' && new URL(siteOrigin, location.href).origin !== location.origin);
    } catch {
      return false;
    }
  })();

  if (isCrossOriginHost && !getSnapshot().user) {
    loadSession(false);
  }

  void whenPreloadedReady().then((payloads) => {
    if (payloads.ready) {
      invalidateSiteCapabilities();
      const prev = getSnapshot();
      const nextCaps = getSiteCapabilities();
      const nextUser = prev.user || userFromPreloaded();
      const capsChanged =
        prev.capabilities.mainReactionId !== nextCaps.mainReactionId ||
        prev.capabilities.reactionsEnabled !== nextCaps.reactionsEnabled ||
        prev.capabilities.boostsEnabled !== nextCaps.boostsEnabled ||
        prev.capabilities.enabledReactions.length !== nextCaps.enabledReactions.length ||
        prev.capabilities.enabledReactions.some((id, i) => id !== nextCaps.enabledReactions[i]);
      if (capsChanged || !isSameUser(prev.user, nextUser)) {
        snapshot = { capabilities: nextCaps, user: nextUser };
        notify();
      }
      // `#data-preloaded` already supplies `currentUser` on every logged-in
      // page load; skip redundant `/session/current.json` boot requests to
      // avoid unnecessary Cloudflare pressure on page reloads.
      if (nextUser) return;
    }
    loadSession(false);
  });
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
