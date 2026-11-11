import { rng } from '../../draftroom';
import { mlbPlanPolicy, type MlbVotedDraftPolicy } from './mlb-draft-policy';
import reference from '../../leagues/us/data/draft-slots-2026.json';
import { US_EXPANDED_LOTTERY_WEIGHTS_20, US_OFFICIAL_LOTTERY_WEIGHTS_18 } from '../../leagues/us/amateur-rules';
import type { SequentialDraftPolicy } from '../draft';

/** CONTINUE 3-4 replaces the old US every-round expansion priority. All money is USD thousands.
 * DS1/DL1 numeric references remain approved; no QO, Super Two or Japanese development procedure. */
export const MLB_DRAFT: SequentialDraftPolicy = {
  firstRound: 'weighted-order-lottery',
  normalRounds: 20,
  lottery: { picks: 6, weights30: US_OFFICIAL_LOTTERY_WEIGHTS_18, weights32: US_EXPANDED_LOTTERY_WEIGHTS_20, expansionFirstRoundAfter: 6 },
  slots: { rounds: 10, beyondReference: 'repeat-last', lateRoundRequest: 150 },
  rule5: { youngEntryMaximumAge: 18, youngEntrySeasons: 5, olderEntrySeasons: 4, claimFee: 100, returnFee: 50, retention: 'full-following-season-active-or-return' },
};

export interface MlbLotteryEntry { teamId: string; weight: number }
export interface MlbDraftLottery { version: 1; seed: string; entries: MlbLotteryEntry[]; winners: string[]; rolls: number[] }

/** Input order is already resolved worst-to-best. Eligibility/history are the caller's facts. */
export function mlbLotteryEntries(nonPlayoffOrder: readonly string[]): MlbLotteryEntry[] {
  const weights = nonPlayoffOrder.length === 18 ? MLB_DRAFT.lottery.weights30 : nonPlayoffOrder.length === 20 ? MLB_DRAFT.lottery.weights32 : nonPlayoffOrder.length===22 ? [...MLB_DRAFT.lottery.weights32,...Array(2).fill(MLB_DRAFT.lottery.weights32.at(-1)!)] : null;
  if (!weights || new Set(nonPlayoffOrder).size !== nonPlayoffOrder.length || nonPlayoffOrder.some((id) => !id)) throw new Error('Invalid MLB non-playoff order');
  return nonPlayoffOrder.map((teamId, index) => ({ teamId, weight: weights[index]! }));
}

/** Independent seeded draw, stored verbatim by the caller. Never consumes the KBO/game RNG. */
export function drawMlbDraftLottery(seed: string, entries: readonly MlbLotteryEntry[], picks = MLB_DRAFT.lottery.picks): MlbDraftLottery {
  if (!seed || new Set(entries.map((e) => e.teamId)).size !== entries.length || entries.some((e) => !e.teamId || !Number.isFinite(e.weight) || e.weight < 0)) throw new Error('Invalid MLB draft lottery');
  mlbPlanPolicy({ rounds: 20, lotteryPicks: picks });
  const remaining = entries.filter((e) => e.weight > 0).map((e) => ({ ...e }));
  if (remaining.length < picks || !Number.isFinite(remaining.reduce((sum, e) => sum + e.weight, 0))) throw new Error('Insufficient MLB lottery candidates');
  const random = rng(`${seed}|mlb-profile-draft-lottery-v1`), winners: string[] = [], rolls: number[] = [];
  for (let pick = 0; pick < picks; pick++) {
    const roll = random(), total = remaining.reduce((sum, entry) => sum + entry.weight, 0);
    let cursor = roll * total, selected = remaining.length - 1;
    for (let index = 0; index < remaining.length; index++) {
      cursor -= remaining[index]!.weight;
      if (cursor < 0) { selected = index; break; }
    }
    rolls.push(roll); winners.push(remaining.splice(selected, 1)[0]!.teamId);
  }
  return { version: 1, seed, entries: entries.map((entry) => ({ ...entry })), winners, rolls };
}

/** Official slot assigned to rounds 1–10, in native USD thousands; no rounding away USD100. */
export function mlbDraftSlot(overall: number, round: number, rounds = MLB_DRAFT.normalRounds): number {
  if (!Number.isSafeInteger(overall) || overall < 1 || !Number.isSafeInteger(round) || round < 1 || round > mlbPlanPolicy({ rounds, lotteryPicks: 6 }).rounds) throw new Error('Invalid MLB draft pick');
  return round > MLB_DRAFT.slots.rounds ? 0 : reference.slots[Math.min(overall, reference.slots.length) - 1]! / 1000;
}

export interface MlbDraftOrderRequest {
  policy?: MlbVotedDraftPolicy;
  seed: string;
  /** Complete caller-resolved order after round one, including explicit expansion placement. */
  baseOrder: readonly string[];
  /** Non-postseason clubs only, worst first, excluding the two priority clubs in their first draft. */
  nonPlayoffOrder: readonly string[];
  /** Only for the approved first-year benefit; user first, expansion AI second. */
  expansionPriority?: readonly string[];
}
export interface MlbDraftPick { teamId: string; round: number; roundPick: number; overall: number; slot: number }

/** The ordinary rounds (20 unless voted otherwise). Supplemental selections are
 * outside this helper; it does not decide their eligibility or create them. */
export function mlbDraftOrder(request: MlbDraftOrderRequest): { lottery: MlbDraftLottery; picks: MlbDraftPick[] } {
  const { baseOrder, nonPlayoffOrder, seed } = request;
  const policy = mlbPlanPolicy(request.policy);
  const priority: readonly string[] = request.expansionPriority ?? [];
  if (![30, 32, 34].includes(baseOrder.length) || new Set(baseOrder).size !== baseOrder.length || baseOrder.some((id) => !id) ||
      priority.length !== 0 && (![32,34].includes(baseOrder.length) || ![2,4].includes(priority.length) || new Set(priority).size !== priority.length) ||
      priority.some((id) => !baseOrder.includes(id) || nonPlayoffOrder.includes(id)) ||
      nonPlayoffOrder.some((id) => !baseOrder.includes(id)) || nonPlayoffOrder.length !== baseOrder.length - 12 - priority.length) throw new Error('Invalid MLB draft order');
  const lottery = drawMlbDraftLottery(seed, mlbLotteryEntries(nonPlayoffOrder), policy.lotteryPicks);
  const first = [...lottery.winners, ...priority, ...nonPlayoffOrder.filter((id) => !lottery.winners.includes(id)), ...baseOrder.filter((id) => !nonPlayoffOrder.includes(id) && !priority.includes(id))];
  if (first.length !== baseOrder.length || new Set(first).size !== baseOrder.length) throw new Error('Incomplete MLB first round');
  const picks: MlbDraftPick[] = [];
  for (let round = 1; round <= policy.rounds; round++) {
    const order = round === 1 ? first : baseOrder;
    order.forEach((teamId, index) => {
      const overall = picks.length + 1;
      picks.push({ teamId, round, roundPick: index + 1, overall, slot: mlbDraftSlot(overall, round, policy.rounds) });
    });
  }
  return { lottery, picks };
}

/** ROADMAP's simplified completed-season rule, not the detailed-US Rule 5 meeting/option system. */
export function mlbRule5Eligible(facts: { entryAge: number; completedSeasons: number; onFortyMan: boolean }): boolean {
  if (!Number.isInteger(facts.entryAge) || facts.entryAge < 0 || !Number.isInteger(facts.completedSeasons) || facts.completedSeasons < 0 || typeof facts.onFortyMan !== 'boolean') throw new Error('Invalid MLB Rule 5 facts');
  const required = facts.entryAge <= MLB_DRAFT.rule5.youngEntryMaximumAge ? MLB_DRAFT.rule5.youngEntrySeasons : MLB_DRAFT.rule5.olderEntrySeasons;
  return !facts.onFortyMan && facts.completedSeasons >= required;
}
