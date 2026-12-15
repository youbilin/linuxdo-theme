/* ==========================================================================
   Discourse Polls Service (from czm15053/im)
   - Votes and retracts votes via native `/polls/vote` endpoint using the
     shared CSRF-aware HTTP client.
   ========================================================================== */

import type { LdPoll } from '../types/discourse';
import { requestMutation } from '../services/http';

export interface PollVoteResponse {
  poll: LdPoll;
  vote: string[];
}

export async function apiVotePoll(
  postId: number,
  pollName: string,
  options: string[]
): Promise<PollVoteResponse> {
  return requestMutation<PollVoteResponse>('/polls/vote', 'PUT', {
    post_id: postId,
    poll_name: pollName || 'poll',
    options,
  });
}

export async function apiUndoPollVote(
  postId: number,
  pollName: string
): Promise<PollVoteResponse> {
  return requestMutation<PollVoteResponse>('/polls/vote', 'DELETE', {
    post_id: postId,
    poll_name: pollName || 'poll',
  });
}
