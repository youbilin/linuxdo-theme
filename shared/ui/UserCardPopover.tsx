/* ==========================================================================
   UserCardPopover — Zero-Clutter Author Trigger + Profile & Remark/Ban Card
   - Resting UI renders ONLY the clean author name + existing remark pills
     (zero always-visible `+标` / `屏蔽` script clutter).
   - Clicking the author name opens an anchored popover with real Discourse
     user profile info, colorful remark tag editor, and block/unblock toggle.
   ========================================================================== */

import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdSettings, LdUserProfile } from '../types/discourse';
import { fetchUserProfile } from '../services/discourse-users-api';
import { resolveAvatarUrl } from '../utils/format';
import {
  addUserMark,
  getUserMarks,
  isUserBlocked,
  markFgFor,
  removeUserMark,
  toggleBlockedUser,
} from '../features/ban-and-mark';

export interface UserCardPopoverProps {
  username: string;
  displayName?: string;
  avatarTemplate?: string;
  settings: LdSettings;
  onUpdateSettings: (patch: Partial<LdSettings>) => void;
}

export function UserCardPopover({
  username,
  displayName,
  avatarTemplate,
  settings,
  onUpdateSettings,
}: UserCardPopoverProps) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<LdUserProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const wrapRef = useRef<HTMLSpanElement>(null);

  const marks = getUserMarks(username, settings);
  const blocked = isUserBlocked(username, settings);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    if (!profile && username) {
      setLoading(true);
      void fetchUserProfile(username)
        .then((res) => {
          if (alive) setProfile(res);
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoading(false);
        });
    }
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, profile, username]);

  const commitMark = () => {
    const clean = draft.trim();
    if (!clean) return;
    onUpdateSettings(addUserMark(settings, username, clean));
    setDraft('');
  };

  return (
    <span ref={wrapRef} data-ld-usercard-wrap="1">
      <button
        type="button"
        data-ld-usercard-trigger="1"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {displayName || username}
      </button>

      {marks.map((tag) => (
        <span
          key={tag.text}
          data-ld-mark-pill="1"
          style={{ backgroundColor: tag.color, color: markFgFor(tag.color) }}
          title="点击用户名管理备注"
        >
          {tag.text}
        </span>
      ))}

      {open && (
        <div
          data-ld-usercard-pop="1"
          role="dialog"
          aria-label={`@${username} 资料卡`}
          onClick={(e) => e.stopPropagation()}
        >
          <div data-ld-usercard-head="1">
            {(profile?.avatar_template || avatarTemplate) && !settings.hideAvatars && (
              <img
                data-ld-usercard-avatar="1"
                src={resolveAvatarUrl(profile?.avatar_template || avatarTemplate || '', 96)}
                alt={username}
              />
            )}
            <div data-ld-usercard-ident="1">
              <strong>{profile?.name || displayName || username}</strong>
              <span>
                @{username}
                {profile?.trust_level !== undefined ? ` · TL${profile.trust_level}` : ''}
              </span>
            </div>
          </div>

          {loading && <div data-ld-usercard-meta="1">加载用户资料…</div>}
          {profile?.title && <div data-ld-usercard-meta="1">{profile.title}</div>}
          {profile?.summary && (
            <div data-ld-usercard-stats="1">
              <span>发帖 {profile.summary.topic_count}</span>
              <span>回复 {profile.summary.post_count}</span>
              <span>获赞 {profile.summary.likes_received}</span>
            </div>
          )}

          {marks.length > 0 && (
            <div data-ld-usercard-tags="1">
              {marks.map((tag) => (
                <button
                  key={tag.text}
                  type="button"
                  data-ld-mark-pill="1"
                  style={{ backgroundColor: tag.color, color: markFgFor(tag.color), border: 0 }}
                  title="点击移除备注"
                  onClick={() => onUpdateSettings(removeUserMark(settings, username, tag.text))}
                >
                  {tag.text} ×
                </button>
              ))}
            </div>
          )}

          <div data-ld-usercard-form="1">
            <input
              type="text"
              placeholder="添加备注标签…"
              maxLength={24}
              value={draft}
              onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitMark();
                }
              }}
            />
            <button type="button" onClick={commitMark}>
              添加
            </button>
          </div>

          <div data-ld-usercard-foot="1">
            <button
              type="button"
              data-danger={blocked ? '0' : '1'}
              onClick={() => onUpdateSettings(toggleBlockedUser(settings, username))}
            >
              {blocked ? '取消屏蔽' : '屏蔽该用户'}
            </button>
            <a href={`/u/${encodeURIComponent(username)}`} target="_blank" rel="noopener">
              主页 ↗
            </a>
          </div>
        </div>
      )}
    </span>
  );
}
