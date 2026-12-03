/* ==========================================================================
   Shared Custom Emoji & Sticker Bar Types
   Supports four unified sources:
   1. Built-in theme sticker packs (`assets/stickers/<id>/`, e.g. `lulu18`)
   2. User-defined custom sticker packs (local Discourse uploads or URLs)
   3. Live Discourse site custom emojis (`#data-preloaded` customEmoji)
   4. Curated standard Unicode emojis
   ========================================================================== */

export type LdEmojiEntryKind = 'unicode' | 'site-emoji' | 'sticker';

export interface LdEmojiEntry {
  kind: LdEmojiEntryKind;
  id: string;
  label: string;
  /** Exact text/markdown inserted into the composer when selected. */
  insertText: string;
  /** Primary image URL (for `site-emoji` and `sticker`). */
  url?: string;
  /** Secondary image URL tried automatically when `url` fails to load. */
  fallbackUrl?: string;
  /** Ordered mirror URLs tried sequentially when `url` fails to load. */
  fallbackUrls?: string[];
  /** Unicode character (for `unicode`). */
  glyph?: string;
  packId: string;
}

export type LdEmojiPackKind =
  | 'recent'
  | 'builtin-sticker'
  | 'custom-sticker'
  | 'site-emoji'
  | 'unicode';

export interface LdEmojiPack {
  id: string;
  name: string;
  kind: LdEmojiPackKind;
  iconUrl?: string;
  iconFallbackUrl?: string;
  iconFallbackUrls?: string[];
  iconGlyph?: string;
  editable?: boolean;
  items: LdEmojiEntry[];
}

export interface LdUserStickerItem {
  label: string;
  url: string;
}

export interface LdUserStickerPack {
  id: string;
  name: string;
  displaySize: number;
  items: LdUserStickerItem[];
}
