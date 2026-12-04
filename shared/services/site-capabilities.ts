/* ==========================================================================
   Live Discourse Site Capabilities (from #data-preloaded siteSettings)
   Isolated in its own leaf module so `discourse-posts-api.ts` and
   `discourse-api.ts` stay 100% tree-shakable with no circular closure factory.
   ========================================================================== */

import type { LdSiteCapabilities } from '../types/discourse';
import {
  readPreloadedSiteSettings,
  settingBoolean,
  settingList,
  settingNumber,
  settingString,
} from './preloaded';

const DEFAULT_CAPABILITIES: LdSiteCapabilities = {
  reactionsEnabled: true,
  mainReactionId: 'heart',
  enabledReactions: ['+1', 'clap', 'laughing', 'open_mouth', 'confetti_ball', 'hugs'],
  boostsEnabled: true,
  boostsMaxPerPost: 50,
  minPostLength: 16,
  minFirstPostLength: 20,
  minPmPostLength: 3,
  maxPostLength: 64000,
};

let cachedCapabilities: LdSiteCapabilities | null = null;

export function invalidateSiteCapabilities(): void {
  cachedCapabilities = null;
}

export function getSiteCapabilities(): LdSiteCapabilities {
  if (cachedCapabilities) return cachedCapabilities;
  const ss = readPreloadedSiteSettings();
  if (ss) {
    const mainRaw = settingString(ss, 'discourse_reactions_reaction_for_like', 'heart').replace(/-/g, '');
    const enabledRaw = settingList(ss, 'discourse_reactions_enabled_reactions');
    cachedCapabilities = {
      reactionsEnabled: settingBoolean(ss, 'discourse_reactions_enabled', true),
      mainReactionId: mainRaw || 'heart',
      enabledReactions:
        enabledRaw.length > 0 ? enabledRaw : DEFAULT_CAPABILITIES.enabledReactions,
      boostsEnabled: settingBoolean(ss, 'discourse_boosts_enabled', true),
      boostsMaxPerPost: settingNumber(ss, 'discourse_boosts_max_per_post', 50),
      allowAnyEmoji: settingBoolean(ss, 'discourse_reactions_allow_any_emoji', false),
      defaultEmojiReactions: settingList(ss, 'default_emoji_reactions'),
      minPostLength: settingNumber(ss, 'min_post_length', 16),
      minFirstPostLength: settingNumber(ss, 'min_first_post_length', 20),
      minPmPostLength: settingNumber(ss, 'min_personal_message_post_length', 3),
      maxPostLength: settingNumber(ss, 'max_post_length', 64000),
    };
    return cachedCapabilities;
  }
  return DEFAULT_CAPABILITIES;
}
