import { rng } from '../draftroom';
import { cbEligible, cbSplit } from '../content/board/agenda';
import { savedProfileBoardValue } from '../rules/profile-board';
import { mlbPlanPolicy, type MlbBoardDraftPick, type MlbVotedDraftPolicy } from '../rules/profiles/mlb-draft-policy';
import type { LeagueState } from './state';
import { profileBoardFacts } from './profile-board-facts';
import { earnedProfilePpi } from './profile-board-prospects';

export function votedMlbDraftPolicy(s: LeagueState, year: number): MlbVotedDraftPolicy | undefined {
  const changes = s.board?.changes ?? [];
  const rounds = savedProfileBoardValue(changes, 'draftRounds', year) ?? 20;
  const lotteryPicks = savedProfileBoardValue(changes, 'lottery', year) ?? 6;
  mlbPlanPolicy({ rounds, lotteryPicks });
  return rounds === 20 && lotteryPicks === 6 ? undefined : { rounds, lotteryPicks };
}

/** Only called when first creating the annual plan. The plan, rather than a UI
 * or a reload, owns these granted rights and their saved order. */
export function newProfileBoardPicks(s: LeagueState, year: number, clubs: string[]): MlbBoardDraftPick[] {
  if (s.league !== 'mlb' || s.profileHistory) return [];
  const picks: MlbBoardDraftPick[] = earnedProfilePpi(s, year).filter(p => clubs.includes(p.clubId))
    .map(p => ({ kind: 'ppi', teamId: p.clubId, sourceId: p.playerId }));
  if (savedProfileBoardValue(s.board?.changes ?? [], 'cbRounds', year) === 1) {
    const eligible = cbEligible(profileBoardFacts(s, year - 1, clubs).clubs);
    const random = rng(`${s.seed}|mlb:cbRounds:${year}`);
    const groups = cbSplit(eligible, n => Math.floor(random() * n));
    for (const teamId of groups.a) picks.push({ kind: 'cb-a', teamId, sourceId: teamId });
    for (const teamId of groups.b) picks.push({ kind: 'cb-b', teamId, sourceId: teamId });
  }
  return picks;
}
