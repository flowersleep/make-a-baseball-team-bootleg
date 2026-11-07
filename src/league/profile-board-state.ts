import type { BoardLeague, BoardSide } from '../content/board/agenda';
import type { ProfileBoardChange } from '../rules/profile-board';
import type { BoardState, BoardVote } from './board';
import type { LeagueState } from './state';

export interface ProfileBoardMotion {
  item: string;
  now: number;
  value: number;
  by: string | null;
  push: number;
  union?: true;
}
export interface ProfileBoardRecord extends ProfileBoardMotion {
  year: number;
  votes: Record<string, BoardVote>;
  yes: number;
  need: number;
  passed: boolean;
  withdrawn?: true;
  strike?: true;
}
export interface ProfileBoardState {
  on: boolean;
  since: number;
  changes: ProfileBoardChange[];
  log: ProfileBoardRecord[];
}
export interface ProfileBoardDecision {
  kind: 'profileBoard';
  league: BoardLeague;
  year: number;
  motions: ProfileBoardMotion[];
  expected: Record<string, BoardVote>[];
  options: ProfileBoardMotion[];
  optionYes: number[];
  needs: number[];
  sides: (BoardSide | null)[];
}

/** The existing JSON board container is shared, but its item vocabulary is not.
 * Keep this cast at the profile boundary instead of widening the immutable KBO
 * board's TypeScript API. Never use this view for a Korean state. */
export function profileBoardState(s: LeagueState): ProfileBoardState | undefined {
  if (s.league !== 'npb' && s.league !== 'mlb') return undefined;
  return s.board as unknown as ProfileBoardState | undefined;
}
export function installProfileBoard(s: LeagueState, board: ProfileBoardState): void {
  if (s.league !== 'npb' && s.league !== 'mlb') throw new Error('A profile board requires its own league');
  s.board = board as unknown as BoardState;
}
