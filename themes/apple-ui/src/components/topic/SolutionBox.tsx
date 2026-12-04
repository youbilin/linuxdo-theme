import { memo } from '@ld-shared/utils/memo';
import type { LdAcceptedAnswer } from '@ld-shared/types/discourse';
import { IconCheck } from '../Icons';

export interface SolutionBoxProps {
  answers: LdAcceptedAnswer[];
  onJumpToFloor: (floorNum: number) => void;
  onOpenProfile?: (username: string) => void;
  class?: string;
}

/**
 * Accepted solution card (`discourse-solved`), rendered directly inside OP (#1)
 * or at the top of the reading sheet when deep-linked past #1.
 */
export const SolutionBox = memo(function SolutionBox({
  answers,
  onJumpToFloor,
  onOpenProfile,
  class: className,
}: SolutionBoxProps) {
  if (answers.length === 0) return null;
  return (
    <div
      class={`ld-apple-solution-stack${className ? ` ${className}` : ''}`}
      data-ld-part="solution-box"
    >
      {answers.map((ans) => (
        <aside
          key={ans.post_number}
          class="ld-apple-solution-card"
          aria-label={`解决方案 #${ans.post_number}`}
        >
          <div class="ld-apple-solution-head">
            <span class="ld-apple-micro-badge is-solved">
              <IconCheck size={11} />
              解决方案
            </span>
            <span class="ld-apple-solution-meta">
              由{' '}
              {ans.username && onOpenProfile ? (
                <button
                  type="button"
                  class="ld-apple-solution-user"
                  onClick={() => onOpenProfile(ans.username)}
                >
                  {ans.name || `@${ans.username}`}
                </button>
              ) : (
                ans.name || (ans.username ? `@${ans.username}` : '坛友')
              )}{' '}
              在 <span class="ld-apple-num">#{ans.post_number}</span> 楼解决
              {ans.accepter_username && ans.accepter_username !== ans.username && (
                <> · 由 @{ans.accepter_username} 采纳</>
              )}
            </span>
            <button
              type="button"
              class="ld-apple-solution-jump"
              onClick={() => onJumpToFloor(ans.post_number)}
            >
              跳转 #{ans.post_number} →
            </button>
          </div>
          {ans.excerpt && (
            <div
              class="ld-apple-solution-excerpt ld-apple-prose"
              dangerouslySetInnerHTML={{ __html: ans.excerpt }}
            />
          )}
        </aside>
      ))}
    </div>
  );
});
