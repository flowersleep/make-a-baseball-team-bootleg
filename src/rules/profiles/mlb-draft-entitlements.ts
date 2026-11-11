import { MLB_DRAFT, mlbDraftSlot, type MlbDraftLottery, type MlbDraftPick, type MlbLotteryEntry } from './mlb-draft';

import { mlbPlanPolicy, mlbBoardPickId, type MlbVotedDraftPolicy, type MlbBoardDraftPick } from './mlb-draft-policy';

/** Identifies an awarded selection, independently of its changing overall position or selected player. */
export type MlbPickId = string;
export type MlbDraftSelectionKind = 'ordinary' | 'unsigned-compensation' | MlbBoardDraftPick['kind'];

/** Eligibility/expiry are established by the caller's ledger, not inferred from a current player. */
export interface MlbUnsignedCompensationInput {
  readonly id: string;
  readonly sourcePickId: MlbPickId;
  readonly sourceDraftYear: number;
  readonly sourceOverall: number;
  readonly sourceRound: 1 | 2;
  readonly playerId: string;
  readonly recipient: string;
  readonly targetYear: number;
}

/** A final assessment's consequence. Only the following ordinary first-round selection is removed. */
export interface MlbOrdinaryFirstRoundForfeitInput {
  readonly id: string;
  readonly assessmentReceiptId: string;
  readonly sourceDraftYear: number;
  readonly targetYear: number;
  readonly teamId: string;
  readonly round: 1;
}

export interface MlbEntitledDraftPick extends MlbDraftPick {
  pickId: MlbPickId;
  selectionKind: MlbDraftSelectionKind;
  sourceCompensationId?: string;
  sourceBoardId?: string;
}

export interface MlbReadonlyDraftLottery {
  readonly version: 1;
  readonly seed: string;
  readonly entries: readonly Readonly<MlbLotteryEntry>[];
  readonly winners: readonly string[];
  readonly rolls: readonly number[];
}

export interface MlbDraftEntitlementsRequest {
  readonly policy?: MlbVotedDraftPolicy;
  readonly boardPicks?: readonly MlbBoardDraftPick[];
  readonly year: number;
  /** The complete ordinary order already produced by mlbDraftOrder or preserved in a saved plan. */
  readonly basePicks: readonly Readonly<MlbDraftPick>[];
  readonly baseOrder: readonly string[];
  readonly lottery: MlbReadonlyDraftLottery;
  readonly compensations: readonly MlbUnsignedCompensationInput[];
  readonly forfeitures: readonly MlbOrdinaryFirstRoundForfeitInput[];
}

export interface MlbDraftEntitlements {
  version: 1;
  year: number;
  lottery: MlbDraftLottery;
  picks: MlbEntitledDraftPick[];
  /** Consumption proposals only. The caller commits these with the saved plan atomically. */
  consumedCompensationIds: string[];
  consumedForfeitureIds: string[];
}

const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const positiveInteger = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const calendarYear = (value: unknown): value is number => positiveInteger(value) && value <= 9999;
const lexical = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
function invalid(detail: string): never { throw new Error(`Invalid MLB draft entitlements: ${detail}`); }

export function ordinaryMlbPickId(year: number, teamId: string, round: number, rounds = MLB_DRAFT.normalRounds): MlbPickId {
  if (!calendarYear(year) || !nonempty(teamId) || !positiveInteger(round) || round > mlbPlanPolicy({ rounds, lotteryPicks: 6 }).rounds) invalid('ordinary pick identity');
  return `mlb-pick:v1:${year}:ordinary:${encodeURIComponent(teamId)}:${round}`;
}

export function compensatoryMlbPickId(year: number, sourcePickId: MlbPickId): MlbPickId {
  if (!calendarYear(year) || !nonempty(sourcePickId)) invalid('compensation pick identity');
  return `mlb-pick:v1:${year}:unsigned:${encodeURIComponent(sourcePickId)}`;
}

/** Validate recorded rolls by arithmetic only. Never call a random generator or replace the draw. */
function validateLottery(lottery: MlbReadonlyDraftLottery, clubs: ReadonlySet<string>, picks: number): void {
  if (!lottery || lottery.version !== 1 || !nonempty(lottery.seed) || !Array.isArray(lottery.entries) || !Array.isArray(lottery.winners) || !Array.isArray(lottery.rolls)) invalid('saved lottery');
  const permittedCount = clubs.size === 30 ? [18] : [18, 20];
  if (!permittedCount.includes(lottery.entries.length) || lottery.winners.length !== picks || lottery.rolls.length !== picks) invalid('saved lottery size');
  const ids = new Set<string>();
  for (const entry of lottery.entries) {
    if (!entry || !nonempty(entry.teamId) || !clubs.has(entry.teamId) || ids.has(entry.teamId) || !Number.isFinite(entry.weight) || entry.weight < 0) invalid('saved lottery entry');
    ids.add(entry.teamId);
  }
  const remaining = lottery.entries.filter(entry => entry.weight > 0).map(entry => ({ ...entry }));
  for (let index = 0; index < lottery.rolls.length; index++) {
    const roll = lottery.rolls[index]!, total = remaining.reduce((sum, entry) => sum + entry.weight, 0);
    if (!Number.isFinite(roll) || roll < 0 || roll >= 1 || !Number.isFinite(total) || total <= 0) invalid('saved lottery roll');
    let cursor = roll * total, selected = remaining.length - 1;
    for (let entry = 0; entry < remaining.length; entry++) {
      cursor -= remaining[entry]!.weight;
      if (cursor < 0) { selected = entry; break; }
    }
    if (remaining[selected]?.teamId !== lottery.winners[index]) invalid('saved lottery winner');
    remaining.splice(selected, 1);
  }
}

function validateBase(request: MlbDraftEntitlementsRequest): Map<number, Map<string, number>> {
  if (!request || !calendarYear(request.year) || !Array.isArray(request.baseOrder) || !Array.isArray(request.basePicks) || !Array.isArray(request.compensations) || !Array.isArray(request.forfeitures)) invalid('request');
  const policy = mlbPlanPolicy(request.policy);
  const clubs = new Set(request.baseOrder), count = request.baseOrder.length;
  if (![30, 32, 34].includes(count) || clubs.size !== count || request.baseOrder.some(id => !nonempty(id)) || request.basePicks.length !== count * policy.rounds) invalid('ordinary order size');
  validateLottery(request.lottery, clubs, policy.lotteryPicks);
  const orderByRound = new Map<number, Map<string, number>>();
  for (let round = 1; round <= policy.rounds; round++) {
    const ranks = new Map<string, number>();
    for (let index = 0; index < count; index++) {
      const position = (round - 1) * count + index, pick = request.basePicks[position];
      if (!pick || !clubs.has(pick.teamId) || ranks.has(pick.teamId) || pick.round !== round || pick.roundPick !== index + 1 || pick.overall !== position + 1 || pick.slot !== mlbDraftSlot(position + 1, round, policy.rounds)) invalid('ordinary pick');
      if (round > 1 && pick.teamId !== request.baseOrder[index]) invalid('later-round order');
      ranks.set(pick.teamId, index);
    }
    orderByRound.set(round, ranks);
  }
  const actualFirst = request.basePicks.slice(0, count).map(pick => pick.teamId);
  const eligible = request.lottery.entries.map(entry => entry.teamId);
  const expansionCount=count-eligible.length-12;
  const priority = [2,4].includes(expansionCount) ? actualFirst.slice(policy.lotteryPicks, policy.lotteryPicks + expansionCount) : [];
  if (priority.some((id, index) => eligible.includes(id) || id !== request.baseOrder[index])) invalid('expansion lottery placement');
  const expectedFirst = [
    ...request.lottery.winners,
    ...priority,
    ...eligible.filter(id => !request.lottery.winners.includes(id)),
    ...request.baseOrder.filter(id => !eligible.includes(id) && !priority.includes(id)),
  ];
  if (expectedFirst.length !== count || actualFirst.some((id, index) => id !== expectedFirst[index])) invalid('first-round order');
  return orderByRound;
}

/** Assemble established rights and explicitly awarded board picks. No player/state
 * writes, eligibility decisions, redraws or extra random calls occur here. */
export function assembleMlbDraftEntitlements(request: MlbDraftEntitlementsRequest): MlbDraftEntitlements {
  const orderByRound = validateBase(request), clubs = new Set(request.baseOrder), policy = mlbPlanPolicy(request.policy);
  const boardPicks = request.boardPicks ?? [], boardIds = new Set<string>(), cbClubs = new Set<string>(), ppiClubs = new Set<string>(), ppiPlayers = new Set<string>();
  if (!Array.isArray(boardPicks)) invalid('board rights');
  for (const pick of boardPicks) {
    if (!pick || !['cb-a', 'cb-b', 'ppi'].includes(pick.kind) || !clubs.has(pick.teamId) || !nonempty(pick.sourceId)) invalid('board right');
    const id = mlbBoardPickId(request.year, pick);
    if (boardIds.has(id)) invalid('duplicate board right');
    if (pick.kind === 'ppi') {
      if (ppiClubs.has(pick.teamId) || ppiPlayers.has(pick.sourceId)) invalid('duplicate PPI award');
      ppiClubs.add(pick.teamId); ppiPlayers.add(pick.sourceId);
    } else {
      if (cbClubs.has(pick.teamId) || pick.sourceId !== pick.teamId) invalid('duplicate or mismatched CB award');
      cbClubs.add(pick.teamId);
    }
    boardIds.add(id);
  }
  const rightIds = new Set<string>(), sourcePicks = new Set<MlbPickId>();
  for (const right of request.compensations) {
    if (!right || !nonempty(right.id) || rightIds.has(right.id) || !nonempty(right.sourcePickId) || sourcePicks.has(right.sourcePickId) ||
        !calendarYear(right.sourceDraftYear) || right.sourceDraftYear !== request.year - 1 || right.targetYear !== request.year || !positiveInteger(right.sourceOverall) ||
        ![1, 2].includes(right.sourceRound) || !nonempty(right.playerId) || !clubs.has(right.recipient)) invalid('unsigned compensation');
    rightIds.add(right.id); sourcePicks.add(right.sourcePickId);
  }
  const forfeitByTeam = new Map<string, MlbOrdinaryFirstRoundForfeitInput>();
  for (const right of request.forfeitures) {
    if (!right || !nonempty(right.id) || rightIds.has(right.id) || !nonempty(right.assessmentReceiptId) ||
        !calendarYear(right.sourceDraftYear) || right.sourceDraftYear !== request.year - 1 || right.targetYear !== request.year || right.round !== 1 ||
        !clubs.has(right.teamId) || forfeitByTeam.has(right.teamId)) invalid('ordinary first-round forfeiture');
    rightIds.add(right.id); forfeitByTeam.set(right.teamId, right);
  }

  const picks: MlbEntitledDraftPick[] = [], consumedCompensationIds: string[] = [], consumedForfeitureIds: string[] = [];
  for (let round = 1; round <= policy.rounds; round++) {
    let roundPick = 0;
    const append = (teamId: string, pickId: MlbPickId, selectionKind: MlbDraftSelectionKind, sourceCompensationId?: string, sourceBoardId?: string) => {
      const overall = picks.length + 1;
      picks.push({ teamId, round, roundPick: ++roundPick, overall, slot: mlbDraftSlot(overall, round, policy.rounds), pickId, selectionKind,
        ...(sourceCompensationId === undefined ? {} : { sourceCompensationId }), ...(sourceBoardId === undefined ? {} : { sourceBoardId }) });
    };
    for (const pick of request.basePicks.filter(pick => pick.round === round)) {
      const forfeiture = round === 1 ? forfeitByTeam.get(pick.teamId) : undefined;
      if (forfeiture) { consumedForfeitureIds.push(forfeiture.id); continue; }
      append(pick.teamId, ordinaryMlbPickId(request.year, pick.teamId, round, policy.rounds), 'ordinary');
    }
    const ranks = orderByRound.get(round)!;
    const extra = request.compensations.filter(right => right.sourceRound === round).sort((a, b) =>
      ranks.get(a.recipient)! - ranks.get(b.recipient)! || a.sourceOverall - b.sourceOverall || lexical(a.sourcePickId, b.sourcePickId));
    for (const right of extra) {
      append(right.recipient, compensatoryMlbPickId(request.year, right.sourcePickId), 'unsigned-compensation', right.id);
      consumedCompensationIds.push(right.id);
    }
    // Existing same-round unsigned compensation stays first, then PPI and CB.
    for (const kind of round === 1 ? ['ppi', 'cb-a'] : round === 2 ? ['cb-b'] : []) {
      for (const pick of boardPicks.filter(p => p.kind === kind))
        append(pick.teamId, mlbBoardPickId(request.year, pick), pick.kind, undefined, pick.sourceId);
    }
  }
  return {
    version: 1, year: request.year,
    lottery: { ...request.lottery, entries: request.lottery.entries.map(entry => ({ ...entry })), winners: [...request.lottery.winners], rolls: [...request.lottery.rolls] },
    picks, consumedCompensationIds, consumedForfeitureIds,
  };
}
