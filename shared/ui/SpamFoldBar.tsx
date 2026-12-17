export interface SpamFoldBarProps {
  username: string;
  postNumber: number;
  reason: string;
  preview: string;
  onExpand: () => void;
}

export function SpamFoldBar({ username, postNumber, reason, preview, onExpand }: SpamFoldBarProps) {
  return (
    <div
      data-ld-spam-bar="1"
      data-post-number={postNumber}
      role="button"
      tabIndex={0}
      onClick={onExpand}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onExpand();
        }
      }}
    >
      <span>
        🛡️ #{postNumber} @{username} · 已折叠（{reason}）：{preview}
      </span>
      <span>展开</span>
    </div>
  );
}
