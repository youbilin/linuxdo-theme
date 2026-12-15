import { useState } from 'preact/hooks';
import type { LdSettings } from '../types/discourse';
import {
  addUserMark,
  getUserMarks,
  isUserBlocked,
  markFgFor,
  removeUserMark,
  toggleBlockedUser,
} from '../features/ban-and-mark';

export interface UserMarkBadgeProps {
  username: string;
  settings: LdSettings;
  onUpdateSettings: (patch: Partial<LdSettings>) => void;
  showActions?: boolean;
}

export function UserMarkBadge({
  username,
  settings,
  onUpdateSettings,
  showActions = true,
}: UserMarkBadgeProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const marks = getUserMarks(username, settings);
  const blocked = isUserBlocked(username, settings);

  const commitMark = () => {
    if (draft.trim()) {
      onUpdateSettings(addUserMark(settings, username, draft));
    }
    setDraft('');
    setEditing(false);
  };

  return (
    <span data-ld-mark-wrap="1">
      {marks.map((tag) => (
        <span
          key={tag.text}
          data-ld-mark-pill="1"
          style={{ backgroundColor: tag.color, color: markFgFor(tag.color) }}
          title="点击删除备注"
          onClick={(e) => {
            e.stopPropagation();
            onUpdateSettings(removeUserMark(settings, username, tag.text));
          }}
        >
          {tag.text} ×
        </span>
      ))}
      {showActions && !editing && (
        <button
          type="button"
          data-ld-mark-act="1"
          title="添加用户备注"
          aria-label={`给 ${username} 添加备注`}
          onClick={(e) => {
            e.stopPropagation();
            setEditing(true);
          }}
        >
          +标
        </button>
      )}
      {showActions && editing && (
        <span data-ld-mark-editor="1" onClick={(e) => e.stopPropagation()}>
          <input
            type="text"
            value={draft}
            placeholder="输入备注"
            maxLength={24}
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitMark();
              if (e.key === 'Escape') setEditing(false);
            }}
            onBlur={commitMark}
          />
        </span>
      )}
      {showActions && (
        <button
          type="button"
          data-ld-mark-act="1"
          data-blocked={blocked ? '1' : '0'}
          title={blocked ? '取消屏蔽该用户' : '屏蔽该用户'}
          aria-label={blocked ? `取消屏蔽 ${username}` : `屏蔽 ${username}`}
          onClick={(e) => {
            e.stopPropagation();
            onUpdateSettings(toggleBlockedUser(settings, username));
          }}
        >
          {blocked ? '已屏蔽' : '屏蔽'}
        </button>
      )}
    </span>
  );
}
