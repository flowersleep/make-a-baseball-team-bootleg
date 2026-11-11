import { mlbDraftSlot } from './mlb-draft';
import { mlbPlanPolicy } from './mlb-draft-policy';

/** BOARD PLAN section 6: the single 75% fee and one ordinary first-round forfeiture replace
 * the real graduated penalties. Slot removal and the late-round exemption remain 2026 rules.
 * USD here means whole dollars; the fee is returned in whole USD cents, never storage units. */
export const MLB_DRAFT_POOL = {
  rounds: 20,
  pooledRounds: 10,
  lateRoundExemptionUSD: 150_000,
  overageFeePercent: 75,
  ordinaryFirstRoundForfeitureAbovePercent: 5,
  ordinaryFirstRoundForfeitures: 1,
} as const;

export interface MlbAssignedDraftPoolPick {
  pickId: string;
  /** Actual overall position after the caller has resolved granted/removed rights. */
  overall: number;
  round: number;
  slotUSD: number;
}

export type MlbFinalDraftPoolResult =
  | { pickId: string; status: 'signed'; actualBonusUSD: number }
  | { pickId: string; status: 'unsigned' | 'passed'; actualBonusUSD?: never };

export interface MlbFinalDraftPoolInput {
  rounds?: number;
  /** Complete actual entitlement list for this club. Already forfeited/deleted rights are absent. */
  assignedPicks: readonly MlbAssignedDraftPoolPick[];
  /** Exactly one final result per assigned ID. Pending/unresolved outcomes are not accepted. */
  results: readonly MlbFinalDraftPoolResult[];
}

export interface MlbDraftPoolPickAssessment extends MlbAssignedDraftPoolPick {
  status: MlbFinalDraftPoolResult['status'];
  actualBonusUSD: number | null;
  retainedSlotUSD: number;
  countedBonusUSD: number;
}

/** Final means every supplied entitlement has a final outcome. This is an assessment only:
 * it does not collect money, mutate an account, delete a future pick or settle a calendar event. */
export interface MlbFinalDraftPoolAssessment {
  kind: 'final-assessment';
  effect: 'assessment-only';
  assignedPoolUSD: number;
  removedSlotUSD: number;
  finalPoolUSD: number;
  actualBonusUSD: number;
  countedBonusUSD: number;
  excessUSD: number;
  overageFeeCents: number;
  nextDraftOrdinaryFirstRoundForfeitures: 0 | 1;
  picks: MlbDraftPoolPickAssessment[];
}

const maximumSafe = BigInt(Number.MAX_SAFE_INTEGER);
function integer(value: number, name: string, minimum = 0): void {
  if (!Number.isSafeInteger(value) || value < minimum) throw new Error(`Invalid MLB draft pool ${name}`);
}
function identifier(value: string): void {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid MLB draft pool pick ID');
}
function safeNumber(value: bigint, name: string): number {
  if (value < 0n || value > maximumSafe) throw new Error(`MLB draft pool ${name} exceeds the safe integer range`);
  return Number(value);
}

/** Pure final evaluation. It neither creates picks nor calls the detailed-US penalty evaluator. */
export function evaluateFinalMlbDraftPool(input: MlbFinalDraftPoolInput): MlbFinalDraftPoolAssessment {
  if (!input || !Array.isArray(input.assignedPicks) || !Array.isArray(input.results)) throw new Error('Incomplete MLB draft pool input');
  const rounds = mlbPlanPolicy({ rounds: input.rounds ?? MLB_DRAFT_POOL.rounds, lotteryPicks: 6 }).rounds;
  const assigned = new Map<string, MlbAssignedDraftPoolPick>(), positions = new Set<number>();
  for (const pick of input.assignedPicks) {
    if (!pick) throw new Error('Invalid MLB draft pool assigned pick');
    identifier(pick.pickId);
    integer(pick.overall, 'overall position', 1);
    integer(pick.round, 'round', 1);
    if (pick.round > rounds) throw new Error('Invalid MLB draft pool round');
    integer(pick.slotUSD, 'slot USD');
    // The existing slot accessor returns USD thousands. Round only this documented conversion
    // of an integer-dollar reference; caller-supplied amounts are never rounded or repaired.
    const expectedSlotUSD = Math.round(mlbDraftSlot(pick.overall, pick.round, rounds) * 1_000);
    if (!Number.isSafeInteger(expectedSlotUSD) || pick.slotUSD !== expectedSlotUSD) throw new Error('MLB draft pool slot does not match the assigned pick');
    if (assigned.has(pick.pickId) || positions.has(pick.overall)) throw new Error('Duplicate MLB draft pool assigned pick');
    assigned.set(pick.pickId, pick); positions.add(pick.overall);
  }
  const results = new Map<string, MlbFinalDraftPoolResult>();
  for (const result of input.results) {
    if (!result) throw new Error('Invalid MLB draft pool final result');
    identifier(result.pickId);
    if (!assigned.has(result.pickId) || results.has(result.pickId)) throw new Error('Unknown or duplicate MLB draft pool result');
    if (result.status === 'signed') integer(result.actualBonusUSD, 'actual bonus USD');
    else if (result.status !== 'unsigned' && result.status !== 'passed') throw new Error('MLB draft pool requires final results');
    else if ('actualBonusUSD' in result) throw new Error('Unsigned or passed MLB picks cannot carry an actual bonus');
    results.set(result.pickId, result);
  }
  if (results.size !== assigned.size) throw new Error('Incomplete MLB draft pool final results');

  let assignedPool = 0n, finalPool = 0n, actualBonus = 0n, countedBonus = 0n;
  const picks: MlbDraftPoolPickAssessment[] = [];
  for (const pick of input.assignedPicks) {
    const result = results.get(pick.pickId)!;
    const signed = result.status === 'signed', topRounds = pick.round <= MLB_DRAFT_POOL.pooledRounds;
    const slot = BigInt(pick.slotUSD), bonus = signed ? BigInt(result.actualBonusUSD) : 0n;
    const retained = signed && topRounds ? slot : 0n;
    const counted = !signed ? 0n : topRounds ? bonus : bonus > BigInt(MLB_DRAFT_POOL.lateRoundExemptionUSD)
      ? bonus - BigInt(MLB_DRAFT_POOL.lateRoundExemptionUSD) : 0n;
    assignedPool += slot; finalPool += retained; actualBonus += bonus; countedBonus += counted;
    picks.push({ pickId: pick.pickId, overall: pick.overall, round: pick.round, slotUSD: pick.slotUSD,
      status: result.status, actualBonusUSD: signed ? result.actualBonusUSD : null,
      retainedSlotUSD: safeNumber(retained, 'retained slot'), countedBonusUSD: safeNumber(counted, 'counted bonus') });
  }
  const excess = countedBonus > finalPool ? countedBonus - finalPool : 0n;
  // Integer USD * 75 = exact integer cents for a 75% fee; no floating-point rate or rounding.
  const feeCents = excess * BigInt(MLB_DRAFT_POOL.overageFeePercent);
  const forfeits = excess * 100n > finalPool * BigInt(MLB_DRAFT_POOL.ordinaryFirstRoundForfeitureAbovePercent);
  return { kind: 'final-assessment', effect: 'assessment-only', assignedPoolUSD: safeNumber(assignedPool, 'assigned pool'),
    removedSlotUSD: safeNumber(assignedPool - finalPool, 'removed slots'), finalPoolUSD: safeNumber(finalPool, 'final pool'),
    actualBonusUSD: safeNumber(actualBonus, 'actual bonuses'), countedBonusUSD: safeNumber(countedBonus, 'counted bonuses'),
    excessUSD: safeNumber(excess, 'excess'), overageFeeCents: safeNumber(feeCents, 'fee cents'),
    nextDraftOrdinaryFirstRoundForfeitures: forfeits ? MLB_DRAFT_POOL.ordinaryFirstRoundForfeitures : 0, picks };
}
