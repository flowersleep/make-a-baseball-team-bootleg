/** Optional policy is recorded with a voted draft plan. Absence is the original
 * twenty-round, six-pick lottery, including in saves made before the board. */
export interface MlbVotedDraftPolicy { rounds: number; lotteryPicks: number }
export const BASE_MLB_DRAFT_POLICY: Readonly<MlbVotedDraftPolicy> = { rounds: 20, lotteryPicks: 6 };
export function mlbPlanPolicy(policy?: Readonly<MlbVotedDraftPolicy>): Readonly<MlbVotedDraftPolicy> {
  if (!policy) return BASE_MLB_DRAFT_POLICY;
  if (!Number.isInteger(policy.rounds) || policy.rounds < 5 || policy.rounds > 40 || policy.rounds % 5 ||
      !Number.isInteger(policy.lotteryPicks) || policy.lotteryPicks !== 0 && (policy.lotteryPicks < 3 || policy.lotteryPicks > 10))
    throw new Error('Invalid voted MLB draft policy');
  return policy;
}

export interface MlbBoardDraftPick {
  kind: 'cb-a' | 'cb-b' | 'ppi';
  teamId: string;
  /** CB uses the club ID; PPI uses the awarded player's ID. Stable across loads. */
  sourceId: string;
}
export function mlbBoardPickId(year: number, pick: MlbBoardDraftPick): string {
  return `mlb-pick:v1:${year}:${pick.kind}:${encodeURIComponent(pick.teamId)}:${encodeURIComponent(pick.sourceId)}`;
}
