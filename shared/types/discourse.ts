export type ThemeMode = 'auto' | 'light' | 'dark';
export type ExportMdMode = 'op' | 'op-replies' | 'all';

export type LdFeedKind =
  | 'latest'
  | 'new'
  | 'unread'
  | 'unseen'
  | 'hot'
  | 'posted'
  | 'read'
  | 'top'
  | 'category'
  | 'tag'
  | 'bookmarks'
  | 'search';

export type LdCommunityPage =
  | 'apps'
  | 'leaderboard'
  | 'badges'
  | 'tags'
  | 'categories'
  | 'groups'
  | 'about';

export interface LdMiniApp {
  app_id: string;
  name: string;
  description: string;
  tags: string[];
  icon_url?: string | null;
  version: string;
  published_at?: string;
  rating_average?: number | null;
  rating_count: number;
  usage_count: number;
  recent_usage_count: number;
  tip_status?: string;
  is_favorited?: boolean;
  author?: {
    id?: number;
    username: string;
    name?: string;
    avatar_template?: string;
  } | null;
}

export interface LdMiniAppsResponse {
  apps: LdMiniApp[];
  page: number;
  total: number;
  per_page: number;
  sort: string;
}

export interface LdLeaderboardUser {
  id: number;
  username: string;
  name?: string;
  avatar_template: string;
  total_score: number;
  position: number;
}

export interface LdLeaderboardResponse {
  name: string;
  personal: { position: number; user: LdLeaderboardUser } | null;
  users: LdLeaderboardUser[];
}

export interface LdBadgeItem {
  id: number;
  name: string;
  description: string;
  long_description?: string;
  grant_count: number;
  icon?: string | null;
  image_url?: string | null;
  badge_grouping_id: number;
  badge_type_id: number;
  has_badge?: boolean;
  slug: string;
}

export interface LdBadgesResponse {
  types: Array<{ id: number; name: string }>;
  groupings: Array<{ id: number; name: string; position: number }>;
  badges: LdBadgeItem[];
}

export interface LdTagDirectoryItem {
  id?: number;
  name: string;
  slug: string;
  count: number;
  description?: string | null;
}

export interface LdGroupItem {
  id: number;
  name: string;
  full_name?: string | null;
  title?: string | null;
  user_count: number;
  bio_excerpt?: string | null;
  flair_url?: string | null;
  public_admission?: boolean;
  is_group_user?: boolean;
}

export interface LdAboutResponse {
  title: string;
  description: string;
  stats: Record<string, number>;
  staff: Array<{
    id: number;
    username: string;
    name?: string;
    avatar_template: string;
    title?: string | null;
  }>;
}

export type LdTopPeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'all';

export interface LdTag {
  id?: number;
  name: string;
  slug: string;
}

export interface LdTagSuggestion {
  id?: number;
  name: string;
  slug: string;
  count: number;
  targetTagName?: string;
}

export interface LdCategory {
  id: number;
  name: string;
  slug: string;
  color: string;
  text_color: string;
  parent_category_id: number | null;
  description_text: string;
  topic_count: number;
  read_restricted: boolean;
  uploaded_logo?: string | null;
}

export interface LdUserBrief {
  id: number;
  username: string;
  name?: string;
  avatar_template: string;
  trust_level?: number;
  admin?: boolean;
  moderator?: boolean;
  flair_name?: string | null;
}

export interface LdCurrentUser extends LdUserBrief {
  trust_level: number;
  unread_notifications: number;
  unread_high_priority_notifications: number;
  all_unread_notifications_count: number;
  new_personal_messages_notifications_count: number;
  can_create_topic: boolean;
  can_chat: boolean;
}

export interface LdTopicListItem {
  id: number;
  title: string;
  slug: string;
  posts_count: number;
  reply_count: number;
  highest_post_number: number;
  created_at: string;
  last_posted_at: string;
  bumped_at: string;
  views: number;
  like_count: number;
  category_id: number;
  tags: LdTag[];
  pinned: boolean;
  closed: boolean;
  archived: boolean;
  unseen?: boolean;
  unread_posts?: number;
  last_read_post_number?: number;
  excerpt?: string;
  has_accepted_answer?: boolean;
  author: LdUserBrief | null;
  lastPoster: LdUserBrief | null;
  archetype?: string;
}

export interface LdReaction {
  id: string;
  type: string;
  count: number;
}

export interface LdCurrentReaction {
  id: string;
  type: string;
  can_undo?: boolean;
}

export interface LdBoostItem {
  id: number | string;
  cooked: string;
  raw?: string;
  can_delete?: boolean;
  can_flag?: boolean;
  user: {
    id: number;
    username: string;
    name?: string;
    avatar_template: string;
  };
}

export interface LdSiteCapabilities {
  reactionsEnabled: boolean;
  mainReactionId: string;
  enabledReactions: string[];
  boostsEnabled: boolean;
  boostsMaxPerPost: number;
  /** `discourse_reactions_allow_any_emoji` — free-form emoji, not just the enabled set. */
  allowAnyEmoji?: boolean;
  /** `default_emoji_reactions`, used when a site has reactions but no explicit set. */
  defaultEmojiReactions?: string[];
  /** Discourse `min_post_length` for topic replies (LINUX DO default: 16). */
  minPostLength?: number;
  /** Discourse `min_first_post_length` for new topics (LINUX DO default: 20). */
  minFirstPostLength?: number;
  /** Discourse `min_personal_message_post_length` for PMs (LINUX DO default: 3). */
  minPmPostLength?: number;
  /** Discourse `max_post_length` (LINUX DO default: 64000). */
  maxPostLength?: number;
}

export interface LdPollOption {
  id: string;
  html: string;
  votes: number;
}

export interface LdPoll {
  name: string;
  type: 'regular' | 'multiple' | 'number' | string;
  status: 'open' | 'closed' | string;
  results?: string;
  min?: number;
  max?: number;
  voters: number;
  options: LdPollOption[];
  preloaded_voters?: Record<string, unknown[]>;
}

export interface LdUserMarkTag {
  text: string;
  color: string;
}

export interface LdThemeSettingOption {
  value: string;
  label: string;
}

export interface LdThemeSettingDef {
  key: string;
  label: string;
  hint?: string;
  kind: 'boolean' | 'select' | 'text' | 'number' | string;
  default: string | number | boolean;
  options?: LdThemeSettingOption[];
  min?: number;
  max?: number;
  step?: number;
}

export interface LdPostItem {
  id: number;
  topic_id: number;
  post_number: number;
  post_type: number;
  action_code?: string | null;
  action_code_who?: string | null;
  username: string;
  name?: string;
  display_username?: string;
  avatar_template: string;
  created_at: string;
  updated_at?: string;
  cooked: string;
  raw?: string;
  reply_count: number;
  reply_to_post_number?: number | null;
  reply_to_user?: { username: string; name?: string; avatar_template?: string } | null;
  yours?: boolean;
  can_edit?: boolean;
  can_delete?: boolean;
  trust_level?: number;
  admin?: boolean;
  moderator?: boolean;
  staff?: boolean;
  primary_group_name?: string | null;
  flair_name?: string | null;
  reactions: LdReaction[];
  current_user_reaction: LdCurrentReaction | null;
  current_user_used_main_reaction?: boolean;
  reaction_users_count?: number;
  like_count: number;
  liked: boolean;
  can_like: boolean;
  can_undo_like: boolean;
  boosts: LdBoostItem[];
  can_boost: boolean;
  bookmarked: boolean;
  bookmark_id?: number | null;
  read?: boolean;
  reads?: number;
  accepted_answer?: boolean;
  can_accept_answer?: boolean;
  can_unaccept_answer?: boolean;
  polls?: LdPoll[];
  polls_votes?: Record<string, string[]>;
}

export interface LdAcceptedAnswer {
  post_number: number;
  username: string;
  name?: string;
  excerpt?: string;
  accepter_username?: string;
  accepter_name?: string;
}

export interface LdTopicDetail {
  id: number;
  title: string;
  slug: string;
  category_id: number;
  tags: LdTag[];
  posts_count: number;
  highest_post_number: number;
  last_read_post_number?: number;
  views: number;
  like_count: number;
  created_at: string;
  last_posted_at: string;
  closed: boolean;
  archived: boolean;
  pinned: boolean;
  archetype?: string;
  has_summary?: boolean;
  summarizable?: boolean;
  has_accepted_answer?: boolean;
  accepted_answers?: LdAcceptedAnswer[];
  stream: number[];
  posts: LdPostItem[];
  can_create_post: boolean;
  bookmarked?: boolean;
  participants?: Array<LdUserBrief & { post_count: number }>;
}

export interface LdNotificationItem {
  id: number;
  notification_type: number;
  read: boolean;
  high_priority?: boolean;
  created_at: string;
  post_number?: number;
  topic_id?: number;
  slug?: string;
  fancy_title?: string;
  acting_user_avatar_template?: string;
  acting_user_name?: string;
  data: {
    topic_title?: string;
    original_username?: string;
    display_username?: string;
    display_name?: string;
    badge_name?: string;
    reaction_icon?: string;
    count?: number;
    message?: string;
  };
}

export interface LdBookmarkItem {
  id: number;
  bookmarkable_id: number;
  bookmarkable_type: string;
  topic_id: number;
  linked_post_number: number;
  title: string;
  slug: string;
  category_id: number;
  tags: LdTag[];
  excerpt?: string;
  name?: string;
  created_at: string;
  bumped_at?: string;
  user?: LdUserBrief;
}

export interface LdUserSummary {
  likes_given: number;
  likes_received: number;
  days_visited: number;
  posts_read_count: number;
  topics_entered: number;
  topic_count: number;
  post_count: number;
  time_read: number;
  recent_time_read?: number;
}

export interface LdUserProfile {
  id: number;
  username: string;
  name?: string;
  avatar_template: string;
  trust_level: number;
  admin?: boolean;
  moderator?: boolean;
  title?: string | null;
  bio_cooked?: string;
  bio_raw?: string;
  location?: string;
  website_name?: string;
  website?: string;
  created_at?: string;
  last_seen_at?: string;
  badge_count?: number;
  profile_view_count?: number;
  gamification_score?: number;
  summary?: LdUserSummary;
}

export interface LdCreditUserInfo {
  id: string;
  username: string;
  nickname: string;
  trust_level: number;
  avatar_url: string;
  total_receive: string;
  total_payment: string;
  total_transfer?: string;
  total_community: string;
  community_balance: string;
  available_balance: string;
  pending_balance: string;
  pay_score: number;
  is_pay_key: boolean;
  is_admin: boolean;
  remain_quota: string;
  pay_level: number;
  daily_limit: number | null;
}

export interface LdCreditDailyStat {
  date: string;
  income: string;
  expense: string;
}

export interface LdCreditMyRank {
  user_id: number;
  rank: number;
  available_balance: string;
}

export interface LdCreditSnapshot {
  loggedIn: boolean;
  user: LdCreditUserInfo | null;
  dailyStats: LdCreditDailyStat[];
  myRank: LdCreditMyRank | null;
  gamificationScore: number | null;
  errorMsg?: string;
  /**
   * The Credit API returned an active Cloudflare interstitial.
   * A logged-in page that only includes the passive JSD script does not set this.
   */
  challenged?: boolean;
  fetchedAt: number;
}

export interface LdConnectMetric {
  label: string;
  current: number;
  target: number;
  currentText: string;
  targetText: string;
  met: boolean;
  desc?: string;
}

export interface LdConnectTrustProgress {
  loggedIn: boolean;
  title: string;
  subtitle: string;
  achieved: boolean;
  badgeText: string;
  summaryNote: string;
  activityRings: LdConnectMetric[];
  engagementBars: LdConnectMetric[];
  complianceQuotas: LdConnectMetric[];
  complianceVetos: Array<{ label: string; desc: string; value: string; met: boolean }>;
  fetchedAt: number;
}

export interface LdUserActionItem {
  action_type: number;
  created_at: string;
  excerpt: string;
  post_number: number;
  topic_id: number;
  slug: string;
  title: string;
  category_id: number;
  username: string;
  avatar_template: string;
}

export interface LdSearchResult {
  topics: Array<{
    id: number;
    title: string;
    slug: string;
    posts_count: number;
    reply_count: number;
    views?: number;
    like_count?: number;
    category_id: number;
    tags: LdTag[];
    created_at: string;
    last_posted_at?: string;
    closed?: boolean;
    archived?: boolean;
  }>;
  posts: Array<{
    id: number;
    username: string;
    avatar_template: string;
    created_at: string;
    like_count: number;
    blurb: string;
    post_number: number;
    topic_id: number;
  }>;
  users: LdUserBrief[];
  categories: LdCategory[];
  tags: LdTag[];
  /** True when `/search.json` has additional result pages (`page=2`, ...). */
  hasMore?: boolean;
}

export interface KeywordFilterRule {
  id: string;
  pattern: string;
  target: 'title' | 'content' | 'author' | 'tag' | 'both';
  isRegex: boolean;
  enabled: boolean;
}

export interface ReadingHistoryItem {
  topicId: number;
  title: string;
  slug?: string;
  authorName: string;
  categoryId: number;
  visitedAt: number;
}

export type LdDensity = 'compact' | 'comfortable' | 'spacious';
export type LdLayoutMode = 'topbar' | 'sidebar' | 'split';
export type LdReaderMode = 'sheet' | 'centered' | 'split';
export type LdMotionProfile = 'silky' | 'snappy' | 'reduced';
export type LdAccentPreset = 'theme' | 'ocean' | 'emerald' | 'violet' | 'amber' | 'rose';
export type LdFontScale = 'sm' | 'md' | 'lg';

export type LdSiteGroup = 'subsystem' | 'metaverse' | 'community' | 'social' | 'custom';

export interface LdSiteEntry {
  id: string;
  name: string;
  url: string;
  desc?: string;
  icon?: string;
  group: LdSiteGroup;
  openInNewTab?: boolean;
  pinned?: boolean;
  hidden?: boolean;
  builtin?: boolean;
  keywords?: string[];
}

export interface LdSitePreferences {
  customSites: LdSiteEntry[];
  hiddenSiteIds: string[];
  pinnedSiteIds: string[];
  siteOrder: string[];
  siteOverrides: Record<
    string,
    Partial<Pick<LdSiteEntry, 'name' | 'url' | 'desc' | 'icon' | 'group' | 'openInNewTab'>>
  >;
}

export interface LdSettings {
  enabled: boolean;
  settingsRev?: number;
  theme: ThemeMode;
  pinnedCategoryIds: number[];
  hidePinnedTopics: boolean;
  hideReadTopics: boolean;
  autoFoldLongCode: boolean;
  showTopBarTrustLevel: boolean;
  defaultMdExportMode: ExportMdMode;
  topicSheetExpanded: boolean;
  lowMemoryMode: boolean;
  syncReadTimings: boolean;
  keywordFilters: KeywordFilterRule[];
  blockedUsersLocal: string[];
  mutedCategoryIds: number[];
  pollUnreadSeconds: number;
  density: LdDensity;
  layoutMode: LdLayoutMode;
  readerMode: LdReaderMode;
  motionProfile: LdMotionProfile;
  accentPreset: LdAccentPreset;
  fontScale: LdFontScale;
  siteLinks: LdSitePreferences;

  // ── Moyu / Display optimization (urzeye) ──────────────────────────────
  hideAvatars: boolean;
  hideEmoji: boolean;
  hidePostImages: boolean;
  hideUserTitles: boolean;
  hideSidebar: boolean;
  hideTopicMap: boolean;
  compactMode: boolean;
  wideMode: boolean;
  fontSizeOffset: number;
  imageMaxWidth: number;

  // ── Content governance (urzeye + czm15053) ────────────────────────────
  banMode: 'hide' | 'remove';
  userMarks: Record<string, LdUserMarkTag[]>;
  highlightOP: boolean;
  opHighlightColor: string;
  onlyOP: boolean;
  watchHighlightEnabled: boolean;
  watchKeywords: string[];
  spamFilterEnabled: boolean;
  spamMaxLength: number;
  spamShortKeywords: string[];
  spamGlobalKeywords: string[];

  // ── Reading & interaction enhancements ────────────────────────────────
  openTopicInNewTab: boolean;
  enhancedImageViewer: boolean;
  showFabTools: boolean;
  fabPosition: 'left' | 'right';
  quoteJumpEnabled: boolean;
  pollsEnabled: boolean;
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkGap: number;
  watermarkOpacity: number;
  dynamicShortcutsEnabled: boolean;
  shortcuts: Record<string, string>;
  autoOpenCfVerify: boolean;

  // ── Per-theme declarative preferences ─────────────────────────────────
  themePrefs: Record<string, Record<string, string | number | boolean>>;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'default' | 'success' | 'error' | 'warning';
}

export interface LdUnreadCounts {
  all: number;
  notifications: number;
  highPriority: number;
  messages: number;
}

export interface LdChatUser {
  id: number;
  username: string;
  name?: string;
  avatar_template: string;
}

export interface LdChatChannel {
  id: number;
  title: string;
  unicode_title: string;
  slug: string;
  description?: string;
  status: string;
  chatable_type: 'Category' | 'DirectMessage' | string;
  category_color?: string;
  memberships_count: number;
  unread_count: number;
  mention_count: number;
  dm_users: LdChatUser[];
  last_message?: {
    id: number;
    message: string;
    cooked: string;
    created_at: string;
    user?: LdChatUser;
  } | null;
  following?: boolean;
}

export interface LdChatUpload {
  id: number;
  url: string;
  short_url?: string;
  original_filename?: string;
  width?: number;
  height?: number;
}

export interface LdChatReaction {
  emoji: string;
  count: number;
  reacted: boolean;
}

export interface LdChatMessage {
  id: number;
  chat_channel_id: number;
  message: string;
  cooked: string;
  created_at: string;
  deleted_at?: string | null;
  edited?: boolean;
  user: LdChatUser;
  in_reply_to?: {
    id: number;
    excerpt: string;
    user: LdChatUser;
  } | null;
  reactions: LdChatReaction[];
  uploads: LdChatUpload[];
}
