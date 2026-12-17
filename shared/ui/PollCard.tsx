import { useState } from 'preact/hooks';
import type { LdPoll } from '../types/discourse';
import { apiUndoPollVote, apiVotePoll } from '../features/polls';

export interface PollCardProps {
  postId: number;
  poll: LdPoll;
  initialVotes?: string[];
  rewriteHtml?: (html: string) => string;
  onToast?: (msg: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function PollCard({ postId, poll: initialPoll, initialVotes = [], rewriteHtml, onToast }: PollCardProps) {
  const [poll, setPoll] = useState<LdPoll>(initialPoll);
  const [selected, setSelected] = useState<string[]>(initialVotes);
  const [voted, setVoted] = useState<string[]>(initialVotes);
  const [busy, setBusy] = useState(false);

  const isMultiple = poll.type === 'multiple';
  const isClosed = poll.status === 'closed';
  const totalVotes = Math.max(
    1,
    poll.options.reduce((acc, opt) => acc + (opt.votes || 0), 0)
  );

  const toggleOption = (id: string) => {
    if (isClosed || busy) return;
    if (isMultiple) {
      setSelected((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id);
        if (poll.max && prev.length >= poll.max) {
          onToast?.(`最多只能选择 ${poll.max} 项`, 'warning');
          return prev;
        }
        return [...prev, id];
      });
    } else {
      setSelected([id]);
    }
  };

  const submitVote = async () => {
    if (busy || selected.length === 0 || isClosed) return;
    setBusy(true);
    try {
      const res = await apiVotePoll(postId, poll.name, selected);
      if (res?.poll) setPoll(res.poll);
      setVoted(res?.vote || selected);
      onToast?.('投票成功', 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '投票失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const undoVote = async () => {
    if (busy || isClosed) return;
    setBusy(true);
    try {
      const res = await apiUndoPollVote(postId, poll.name);
      if (res?.poll) setPoll(res.poll);
      setVoted([]);
      setSelected([]);
      onToast?.('已撤销投票', 'default');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : '撤销投票失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-ld-part="poll-card" data-ld-poll-card="1">
      <div data-ld-poll-head="1">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M18 20V10M12 20V4M6 20v-6" />
          </svg>
          <span>投票 · {isMultiple ? '多选' : '单选'}</span>
        </span>
        <span>
          {poll.voters || 0} 人参与{isClosed ? ' · 已结束' : ''}
        </span>
      </div>
      <div data-ld-poll-options="1">
        {poll.options.map((opt) => {
          const isPicked = selected.includes(opt.id);
          const pct = poll.voters > 0 ? Math.round(((opt.votes || 0) / totalVotes) * 100) : 0;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={isClosed || busy}
              data-ld-poll-option="1"
              data-selected={isPicked ? '1' : '0'}
              onClick={() => toggleOption(opt.id)}
            >
              <span data-ld-poll-bar="1" style={{ width: `${pct}%` }} />
              <span data-ld-poll-label="1">
                <span>{isPicked ? (isMultiple ? '☑ ' : '● ') : isMultiple ? '☐ ' : '○ '}</span>
                <span dangerouslySetInnerHTML={{ __html: rewriteHtml ? rewriteHtml(opt.html) : opt.html }} />
              </span>
              <span data-ld-poll-stat="1">
                {opt.votes || 0} ({pct}%)
              </span>
            </button>
          );
        })}
      </div>
      {!isClosed && (
        <div data-ld-poll-foot="1">
          <button
            type="button"
            disabled={busy || selected.length === 0}
            data-ld-poll-submit="1"
            onClick={() => void submitVote()}
          >
            {busy ? '提交中…' : voted.length > 0 ? '修改投票' : '投票'}
          </button>
          {voted.length > 0 && (
            <button type="button" disabled={busy} data-ld-poll-undo="1" onClick={() => void undoVote()}>
              撤销投票
            </button>
          )}
        </div>
      )}
    </div>
  );
}
