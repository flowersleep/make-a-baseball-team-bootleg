import { expect, it } from 'vitest';
import reference from '../src/leagues/us/data/draft-slots-2026.json';
import { mlbDraftOrder, mlbDraftSlot, type MlbDraftPick } from '../src/rules/profiles/mlb-draft';
import {
  assembleMlbDraftEntitlements, compensatoryMlbPickId, ordinaryMlbPickId,
  type MlbDraftEntitlementsRequest, type MlbEntitledDraftPick,
  type MlbOrdinaryFirstRoundForfeitInput, type MlbUnsignedCompensationInput,
} from '../src/rules/profiles/mlb-draft-entitlements';

const YEAR = 2027;
const clubs = (count: number) => Array.from({ length: count }, (_, index) => `club-${index + 1}`);

function fixture(count: 30 | 32 = 30, expansion = false): MlbDraftEntitlementsRequest {
  const existing = clubs(expansion ? 30 : count), baseOrder = expansion ? ['user', 'companion', ...existing] : existing;
  const ordinary = mlbDraftOrder({ seed: `entitlements-${count}-${expansion}`, baseOrder,
    nonPlayoffOrder: existing.slice(0, expansion ? 18 : count - 12),
    ...(expansion ? { expansionPriority: ['user', 'companion'] as const } : {}) });
  return { year: YEAR, basePicks: ordinary.picks, baseOrder, lottery: ordinary.lottery, compensations: [], forfeitures: [] };
}

function compensation(id: string, recipient: string, sourceRound: 1 | 2, sourceOverall: number): MlbUnsignedCompensationInput {
  return { id, sourcePickId: `prior-pick:${id}`, sourceDraftYear: YEAR - 1, sourceOverall, sourceRound,
    playerId: `unsigned:${id}`, recipient, targetYear: YEAR };
}

function forfeiture(id: string, teamId: string): MlbOrdinaryFirstRoundForfeitInput {
  return { id, assessmentReceiptId: `assessment:${id}`, sourceDraftYear: YEAR - 1, targetYear: YEAR, teamId, round: 1 };
}

function ordinaryFields(pick: MlbEntitledDraftPick): MlbDraftPick {
  const { pickId: _pickId, selectionKind: _kind, sourceCompensationId: _source, ...ordinary } = pick;
  return ordinary;
}

function freezeDeep<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

it.each([30, 32] as const)('preserves all %i-club ordinary fields and recorded lottery values with no additional entitlements', count => {
  const request = freezeDeep(fixture(count)), before = JSON.stringify(request);
  const result = assembleMlbDraftEntitlements(request);
  expect(result.picks).toHaveLength(count * 20);
  expect(result.picks.map(ordinaryFields)).toEqual(request.basePicks);
  expect(JSON.stringify(result.lottery)).toBe(JSON.stringify(request.lottery));
  expect(result.picks.every(pick => pick.selectionKind === 'ordinary')).toBe(true);
  expect(new Set(result.picks.map(pick => pick.pickId)).size).toBe(count * 20);
  expect(result.consumedCompensationIds).toEqual([]); expect(result.consumedForfeitureIds).toEqual([]);
  expect(JSON.stringify(request)).toBe(before);
});

it('preserves approved expansion seventh/eighth round-one placements and first/second later-round placements', () => {
  const request = fixture(32, true), result = assembleMlbDraftEntitlements(request);
  expect(result.picks.slice(6, 8).map(pick => [pick.teamId, pick.roundPick])).toEqual([['user', 7], ['companion', 8]]);
  for (let round = 2; round <= 20; round++) {
    expect(result.picks.filter(pick => pick.round === round).slice(0, 2).map(pick => pick.teamId)).toEqual(['user', 'companion']);
  }
  expect(result.picks.map(ordinaryFields)).toEqual(request.basePicks);
  expect(result.lottery.rolls).toEqual(request.lottery.rolls);
});

it('rejects replacing an expansion priority club with a non-lottery playoff club even when the saved draw still matches', () => {
  const request = fixture(32, true), priority = request.basePicks[6]!, playoff = request.basePicks[20]!;
  expect(request.lottery.entries.some(entry => entry.teamId === playoff.teamId)).toBe(false);
  const corrupted = freezeDeep({ ...request, basePicks: request.basePicks.map((pick, index) =>
    index === 6 ? { ...pick, teamId: playoff.teamId } : index === 20 ? { ...pick, teamId: priority.teamId } : pick) });
  const before = JSON.stringify(corrupted);
  expect(() => assembleMlbDraftEntitlements(corrupted)).toThrow(/expansion lottery placement/);
  expect(JSON.stringify(corrupted)).toBe(before);
});

it('inserts compensation only after its complete ordinary round using original club order and original selection order', () => {
  const request = fixture(), first = request.basePicks.filter(pick => pick.round === 1);
  const earlier = first[0]!.teamId, later = first[29]!.teamId;
  const rights = [compensation('r2-later', request.baseOrder[29]!, 2, 40), compensation('r1-later', later, 1, 1),
    compensation('r1-early-b', earlier, 1, 9), compensation('r2-early', request.baseOrder[0]!, 2, 50),
    compensation('r1-early-a', earlier, 1, 3)];
  const result = assembleMlbDraftEntitlements({ ...request, compensations: rights });
  const round1 = result.picks.filter(pick => pick.round === 1), round2 = result.picks.filter(pick => pick.round === 2);
  expect(round1.slice(0, 30).map(pick => pick.teamId)).toEqual(first.map(pick => pick.teamId));
  expect(round1.slice(30).map(pick => pick.sourceCompensationId)).toEqual(['r1-early-a', 'r1-early-b', 'r1-later']);
  expect(round2.slice(0, 30).map(pick => pick.teamId)).toEqual(request.baseOrder);
  expect(round2.slice(30).map(pick => pick.sourceCompensationId)).toEqual(['r2-early', 'r2-later']);
  expect(result.picks[round1.length]!.round).toBe(2);
  expect(result.picks[round1.length + round2.length]!.round).toBe(3);
  expect(result.consumedCompensationIds).toEqual(['r1-early-a', 'r1-early-b', 'r1-later', 'r2-early', 'r2-later']);
  expect(assembleMlbDraftEntitlements({ ...request, compensations: [...rights].reverse() })).toEqual(result);
});

it('resolves equal source positions by stable source ID without locale, input-order or new-draw dependence', () => {
  const request = fixture(), team = request.baseOrder[0]!;
  const a = { ...compensation('event-z', team, 2, 35), sourcePickId: 'source:a' };
  const b = { ...compensation('event-a', team, 2, 35), sourcePickId: 'source:b' };
  const result = assembleMlbDraftEntitlements({ ...request, compensations: [b, a] });
  expect(result.consumedCompensationIds).toEqual(['event-z', 'event-a']);
  expect(result.lottery).toEqual(request.lottery);
});

it('forfeits only an ordinary first-round pick while retaining that club’s round-one compensation and all later rounds', () => {
  const request = fixture(), team = request.lottery.winners[0]!;
  const right = compensation('unsigned-first', team, 1, 3);
  const result = assembleMlbDraftEntitlements({ ...request, compensations: [right], forfeitures: [forfeiture('over-five-percent', team)] });
  expect(result.picks).toHaveLength(600);
  expect(result.picks.some(pick => pick.pickId === ordinaryMlbPickId(YEAR, team, 1))).toBe(false);
  expect(result.picks.find(pick => pick.pickId === compensatoryMlbPickId(YEAR, right.sourcePickId))).toMatchObject({ teamId: team, round: 1, selectionKind: 'unsigned-compensation', roundPick: 30 });
  expect(result.picks.filter(pick => pick.teamId === team && pick.selectionKind === 'ordinary').map(pick => pick.round)).toEqual(Array.from({ length: 19 }, (_, index) => index + 2));
  expect(result.lottery.winners[0]).toBe(team); // The recorded draw is retained even when its ordinary award is removed.
  expect(result.consumedForfeitureIds).toEqual(['over-five-percent']);
});

it('does not give expansion priority an exemption from the same ordinary first-round forfeiture', () => {
  const request = fixture(32, true), right = compensation('new-club-compensation', 'user', 1, 7);
  const result = assembleMlbDraftEntitlements({ ...request, compensations: [right], forfeitures: [forfeiture('new-club-forfeit', 'user')] });
  expect(result.picks.find(pick => pick.teamId === 'user' && pick.round === 1)?.selectionKind).toBe('unsigned-compensation');
  expect(result.picks.find(pick => pick.teamId === 'user' && pick.round === 2)).toMatchObject({ roundPick: 1, selectionKind: 'ordinary' });
  expect(result.picks.find(pick => pick.teamId === 'companion' && pick.round === 1)).toMatchObject({ roundPick: 7, selectionKind: 'ordinary' });
  expect(result.lottery).toEqual(request.lottery);
});

it('keeps ordinary IDs stable across earlier insertions/removals while repricing actual final overall positions', () => {
  const request = fixture(), old = assembleMlbDraftEntitlements(request), removed = request.basePicks[0]!.teamId;
  const extra = compensation('extra', request.baseOrder[1]!, 2, 38);
  const next = assembleMlbDraftEntitlements({ ...request, compensations: [extra], forfeitures: [forfeiture('removed', removed)] });
  for (const pick of next.picks.filter(pick => pick.selectionKind === 'ordinary')) {
    const original = old.picks.find(row => row.teamId === pick.teamId && row.round === pick.round)!;
    expect(pick.pickId).toBe(original.pickId);
  }
  expect(next.picks[0]!.teamId).toBe(request.basePicks[1]!.teamId);
  expect(next.picks[0]!.slot).toBe(mlbDraftSlot(1, 1));
  expect(next.picks.map(pick => pick.overall)).toEqual(Array.from({ length: next.picks.length }, (_, index) => index + 1));
  for (const pick of next.picks) expect(pick.slot).toBe(mlbDraftSlot(pick.overall, pick.round));
});

it('retains DS1 precision beyond reference position 313 and leaves all round-eleven-and-later slots at zero', () => {
  const request = fixture(), rights = Array.from({ length: 40 }, (_, index) => compensation(`many-${index}`, request.baseOrder[index % 30]!, index % 2 ? 1 : 2, index + 1));
  const result = assembleMlbDraftEntitlements({ ...request, compensations: rights });
  expect(result.picks).toHaveLength(640);
  const assigned = result.picks.filter(pick => pick.round <= 10), afterReference = assigned.filter(pick => pick.overall > 313);
  expect(assigned).toHaveLength(340); expect(afterReference).toHaveLength(27);
  expect(afterReference.every(pick => pick.slot === 191.9)).toBe(true);
  expect(assigned.reduce((sum, pick) => sum + Math.round(pick.slot * 1000), 0)).toBe(reference.slots.reduce((sum, dollars) => sum + dollars, 0) + 27 * reference.slots.at(-1)!);
  expect(result.picks.filter(pick => pick.round >= 11).every(pick => pick.slot === 0)).toBe(true);
});

it('preserves IDs for a compensation-derived source, escaped club IDs and JSON restoration without aliases', () => {
  expect(ordinaryMlbPickId(YEAR, 'team:a/b', 1)).not.toBe(ordinaryMlbPickId(YEAR, 'team%3Aa%2Fb', 1));
  const source = compensatoryMlbPickId(YEAR - 1, ordinaryMlbPickId(YEAR - 2, 'team:a/b', 1));
  const request = fixture(), right = { ...compensation('repeat-compensation', request.baseOrder[0]!, 1, 31), sourcePickId: source };
  const frozen = freezeDeep({ ...request, compensations: [right] });
  const before = JSON.stringify(frozen), result = assembleMlbDraftEntitlements(frozen);
  expect(result.picks.find(pick => pick.sourceCompensationId === right.id)!.pickId).toBe(compensatoryMlbPickId(YEAR, source));
  expect(assembleMlbDraftEntitlements(JSON.parse(before) as MlbDraftEntitlementsRequest)).toEqual(result);
  result.lottery.entries[0]!.weight = 0; result.lottery.winners.reverse(); result.lottery.rolls.reverse(); result.picks[0]!.teamId = 'output-only';
  expect(JSON.stringify(frozen)).toBe(before);
});

it('returns deterministic proposed consumption order without mutating or consuming the supplied rights', () => {
  const request = fixture(), first = request.basePicks.filter(pick => pick.round === 1);
  const forfeitures = [forfeiture('late', first[29]!.teamId), forfeiture('early', first[0]!.teamId)];
  const frozen = freezeDeep({ ...request, forfeitures }), before = JSON.stringify(frozen);
  const result = assembleMlbDraftEntitlements(frozen);
  expect(result.consumedForfeitureIds).toEqual(['early', 'late']);
  expect(assembleMlbDraftEntitlements({ ...request, forfeitures: [...forfeitures].reverse() })).toEqual(result);
  expect(JSON.stringify(frozen)).toBe(before);
  expect(forfeitures.every(right => !('consumedByPlan' in right))).toBe(true);
});

it('rejects incompatible rights atomically, including duplicates, a third-round compensation and any non-first-round forfeiture', () => {
  const request = fixture(), team = request.baseOrder[0]!, right = compensation('right', team, 1, 1), lost = forfeiture('lost', team);
  const bad: MlbDraftEntitlementsRequest[] = [
    { ...request, compensations: [right, { ...right, id: 'other-event' }] },
    { ...request, compensations: [right, { ...right, sourcePickId: 'other-source' }] },
    { ...request, compensations: [{ ...right, sourceRound: 3 } as unknown as MlbUnsignedCompensationInput] },
    { ...request, compensations: [{ ...right, sourceOverall: Infinity }] },
    { ...request, compensations: [{ ...right, sourceOverall: 1.5 }] },
    { ...request, compensations: [{ ...right, sourceDraftYear: YEAR }] },
    { ...request, year: 1, compensations: [{ ...right, sourceDraftYear: 0, targetYear: 1 }] },
    { ...request, compensations: [{ ...right, targetYear: YEAR + 1 }] },
    { ...request, compensations: [{ ...right, recipient: 'missing' }] },
    { ...request, forfeitures: [lost, { ...lost, id: 'second-assessment' }] },
    { ...request, forfeitures: [{ ...lost, round: 2 } as unknown as MlbOrdinaryFirstRoundForfeitInput] },
    { ...request, forfeitures: [{ ...lost, assessmentReceiptId: '' }] },
    { ...request, forfeitures: [{ ...lost, targetYear: YEAR + 1 }] },
    { ...request, year: 1, forfeitures: [{ ...lost, sourceDraftYear: 0, targetYear: 1 }] },
    { ...request, forfeitures: [{ ...lost, teamId: 'missing' }] },
    { ...request, compensations: [right], forfeitures: [{ ...lost, id: right.id }] },
  ];
  for (const input of bad) {
    freezeDeep(input); const before = JSON.stringify(input);
    expect(() => assembleMlbDraftEntitlements(input)).toThrow(/Invalid MLB draft entitlements/);
    expect(JSON.stringify(input)).toBe(before);
  }
});

it('rejects corrupted base positions, slots, saved rolls and incomplete orders rather than redrawing or partially repairing', () => {
  const request = fixture();
  const changedPick = (index: number, patch: Partial<MlbDraftPick>) => request.basePicks.map((pick, at) => at === index ? { ...pick, ...patch } : pick);
  const bad: MlbDraftEntitlementsRequest[] = [
    { ...request, year: NaN },
    { ...request, year: 10000 },
    { ...request, basePicks: request.basePicks.slice(1) },
    { ...request, basePicks: [...request.basePicks, request.basePicks[0]!] },
    { ...request, basePicks: changedPick(0, { roundPick: 0 }) },
    { ...request, basePicks: changedPick(0, { overall: 2 }) },
    { ...request, basePicks: changedPick(0, { slot: request.basePicks[0]!.slot + 0.1 }) },
    { ...request, basePicks: changedPick(30, { teamId: request.basePicks[31]!.teamId }) },
    { ...request, basePicks: changedPick(599, { round: 21 }) },
    { ...request, baseOrder: [...request.baseOrder.slice(0, 29), request.baseOrder[0]!] },
    { ...request, lottery: { ...request.lottery, rolls: [1, ...request.lottery.rolls.slice(1)] } },
    { ...request, lottery: { ...request.lottery, winners: [...request.lottery.winners].reverse() } },
    { ...request, lottery: { ...request.lottery, entries: request.lottery.entries.map((entry, index) => index ? entry : { ...entry, weight: Infinity }) } },
  ];
  for (const input of bad) {
    freezeDeep(input); const before = JSON.stringify(input);
    expect(() => assembleMlbDraftEntitlements(input)).toThrow(/Invalid MLB draft entitlements/);
    expect(JSON.stringify(input)).toBe(before);
  }
  expect(() => ordinaryMlbPickId(YEAR, 'club', 21)).toThrow();
  expect(() => ordinaryMlbPickId(10000, 'club', 1)).toThrow();
  expect(() => ordinaryMlbPickId(YEAR, '', 1)).toThrow();
  expect(() => compensatoryMlbPickId(YEAR, '')).toThrow();
  expect(() => compensatoryMlbPickId(10000, 'source')).toThrow();
});
