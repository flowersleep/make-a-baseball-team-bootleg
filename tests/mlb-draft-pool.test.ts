import { describe, expect, it } from 'vitest';
import { mlbDraftSlot } from '../src/rules/profiles/mlb-draft';
import { MLB_DRAFT_POOL, evaluateFinalMlbDraftPool, type MlbAssignedDraftPoolPick, type MlbFinalDraftPoolInput, type MlbFinalDraftPoolResult } from '../src/rules/profiles/mlb-draft-pool';

const pick = (pickId: string, overall = 313, round = 10): MlbAssignedDraftPoolPick => ({ pickId, overall, round, slotUSD: Math.round(mlbDraftSlot(overall, round) * 1_000) });
const signed = (pickId: string, actualBonusUSD: number): MlbFinalDraftPoolResult => ({ pickId, status: 'signed', actualBonusUSD });
const one = (excess: number) => {
  const p = pick('top-ten');
  return evaluateFinalMlbDraftPool({ assignedPicks: [p], results: [signed(p.pickId, p.slotUSD + excess)] });
};

describe('simplified final MLB draft-pool assessment', () => {
  it('keeps only signed top-ten-round slots, including when a signed player receives no bonus', () => {
    const first = pick('first', 1, 1), second = pick('second', 32, 2), passed = pick('passed', 61, 3), zero = pick('zero', 100, 4);
    const result = evaluateFinalMlbDraftPool({ assignedPicks: [first, second, passed, zero], results: [
      { pickId: second.pickId, status: 'unsigned' }, signed(first.pickId, first.slotUSD),
      { pickId: passed.pickId, status: 'passed' }, signed(zero.pickId, 0),
    ] });
    expect(result.assignedPoolUSD).toBe(first.slotUSD + second.slotUSD + passed.slotUSD + zero.slotUSD);
    expect(result.removedSlotUSD).toBe(second.slotUSD + passed.slotUSD);
    expect(result.finalPoolUSD).toBe(first.slotUSD + zero.slotUSD);
    expect(result.actualBonusUSD).toBe(first.slotUSD);
    expect(result.excessUSD).toBe(0);
    expect(result.overageFeeCents).toBe(0);
    expect(result.picks.map(row => row.actualBonusUSD)).toEqual([first.slotUSD, null, null, 0]);
  });

  it('charges exactly 75 cents on a one-dollar overage and does not penalize spending at the pool', () => {
    expect(one(0)).toMatchObject({ excessUSD: 0, overageFeeCents: 0, nextDraftOrdinaryFirstRoundForfeitures: 0 });
    expect(one(1)).toMatchObject({ excessUSD: 1, overageFeeCents: 75, nextDraftOrdinaryFirstRoundForfeitures: 0 });
  });

  it.each([0, 1, 5, 10, 15])('uses the single fee and at most one ordinary first-round forfeiture at %i percent', percent => {
    const overage = pick('p').slotUSD * percent / 100, result = one(overage);
    expect(Number.isSafeInteger(overage)).toBe(true);
    expect(result.excessUSD).toBe(overage);
    expect(result.overageFeeCents).toBe(overage * 75);
    expect(result.nextDraftOrdinaryFirstRoundForfeitures).toBe(percent > 5 ? 1 : 0);
  });

  it('uses strictly greater than five percent, not greater than or equal or a rounded percentage', () => {
    const threshold = pick('p').slotUSD / 20;
    expect(one(threshold)).toMatchObject({ overageFeeCents: threshold * 75, nextDraftOrdinaryFirstRoundForfeitures: 0 });
    expect(one(threshold + 1)).toMatchObject({ overageFeeCents: (threshold + 1) * 75, nextDraftOrdinaryFirstRoundForfeitures: 1 });
  });

  it('deducts USD150,000 separately for every signed round-eleven-or-later player', () => {
    const picks = [pick('eleven', 321, 11), pick('twelve', 353, 12), pick('twenty', 640, 20)];
    const result = evaluateFinalMlbDraftPool({ assignedPicks: picks, results: [signed('eleven', 149_999), signed('twelve', 150_000), signed('twenty', 150_001)] });
    expect(result).toMatchObject({ assignedPoolUSD: 0, finalPoolUSD: 0, actualBonusUSD: 450_000,
      countedBonusUSD: 1, excessUSD: 1, overageFeeCents: 75, nextDraftOrdinaryFirstRoundForfeitures: 1 });
    expect(result.picks.map(row => row.countedBonusUSD)).toEqual([0, 0, 1]);
  });

  it('uses top-round savings for counted late-round bonuses and handles an empty final pool without division', () => {
    const top = pick('top'), late = pick('late', 321, 11);
    expect(evaluateFinalMlbDraftPool({ assignedPicks: [top, late], results: [signed('top', top.slotUSD - 1), signed('late', 150_001)] }))
      .toMatchObject({ countedBonusUSD: top.slotUSD, excessUSD: 0, overageFeeCents: 0, nextDraftOrdinaryFirstRoundForfeitures: 0 });
    expect(evaluateFinalMlbDraftPool({ assignedPicks: [], results: [] })).toMatchObject({ finalPoolUSD: 0, excessUSD: 0, overageFeeCents: 0, nextDraftOrdinaryFirstRoundForfeitures: 0 });
    expect(evaluateFinalMlbDraftPool({ assignedPicks: [late], results: [signed('late', 150_000)] })).toMatchObject({ countedBonusUSD: 0, nextDraftOrdinaryFirstRoundForfeitures: 0 });
  });

  it('does not restore a removed or forfeited right and rejects a result left behind after its removal', () => {
    const first = pick('forfeited-first', 1, 1), second = pick('actual-second', 32, 2);
    const both = evaluateFinalMlbDraftPool({ assignedPicks: [first, second], results: [signed(first.pickId, 0), signed(second.pickId, 0)] });
    const removed = evaluateFinalMlbDraftPool({ assignedPicks: [second], results: [signed(second.pickId, 0)] });
    expect(both.finalPoolUSD - removed.finalPoolUSD).toBe(first.slotUSD);
    expect(removed.picks.map(row => row.pickId)).toEqual([second.pickId]);
    expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [second], results: [signed(first.pickId, 0), signed(second.pickId, 0)] })).toThrow(/Unknown/);
  });

  it('keeps large exact cent arithmetic even when intermediate percentage products exceed Number safety', () => {
    const late = pick('large', 321, 11), excess = 90_000_000_000_001;
    const result = evaluateFinalMlbDraftPool({ assignedPicks: [late], results: [signed(late.pickId, excess + 150_000)] });
    expect(result.excessUSD).toBe(excess);
    expect(result.overageFeeCents).toBe(Number(BigInt(excess) * 75n));
    expect(result.nextDraftOrdinaryFirstRoundForfeitures).toBe(1);
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('preserves frozen input, returns independent rows and reports assessment rather than collection', () => {
    const p = pick('immutable'), r = signed(p.pickId, p.slotUSD);
    const input = Object.freeze({ assignedPicks: Object.freeze([Object.freeze(p)]), results: Object.freeze([Object.freeze(r)]) });
    const before = JSON.stringify(input), result = evaluateFinalMlbDraftPool(input);
    expect(result).toMatchObject({ kind: 'final-assessment', effect: 'assessment-only' });
    result.picks[0]!.pickId = 'output-only';
    expect(JSON.stringify(input)).toBe(before);
    expect(evaluateFinalMlbDraftPool(JSON.parse(before))).toEqual(evaluateFinalMlbDraftPool(input));
  });

  it('rejects partial, pending, duplicate and unknown outcomes instead of finalizing a provisional pool', () => {
    const p = pick('a'), q = pick('b', 314, 10);
    const cases: unknown[] = [
      {}, { assignedPicks: [p] }, { assignedPicks: [p, q], results: [signed('a', 0)] },
      { assignedPicks: [p], results: [{ pickId: 'a', status: 'pending' }] },
      { assignedPicks: [p], results: [signed('a', 0), signed('a', 0)] },
      { assignedPicks: [p], results: [signed('unknown', 0)] },
      { assignedPicks: [p, { ...q, pickId: 'a' }], results: [signed('a', 0)] },
      { assignedPicks: [p, { ...q, overall: p.overall }], results: [signed('a', 0), signed('b', 0)] },
    ];
    for (const input of cases) expect(() => evaluateFinalMlbDraftPool(input as MlbFinalDraftPoolInput)).toThrow();
  });

  it('rejects bonus fields on non-signings, even zero or undefined, and missing signed bonuses', () => {
    const p = pick('p');
    for (const status of ['unsigned', 'passed']) for (const actualBonusUSD of [0, 1, undefined]) {
      expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [p], results: [{ pickId: p.pickId, status, actualBonusUSD }] } as MlbFinalDraftPoolInput)).toThrow(/cannot carry/);
    }
    const missingBonus: unknown = { assignedPicks: [p], results: [{ pickId: p.pickId, status: 'signed' }] };
    expect(() => evaluateFinalMlbDraftPool(missingBonus as MlbFinalDraftPoolInput)).toThrow();
  });

  it('refuses invalid dollars, positions, rounds, mismatched slots and unrepresentable output totals', () => {
    const p = pick('p');
    for (const invalid of [-1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [p], results: [signed('p', invalid)] })).toThrow();
      expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [{ ...p, slotUSD: invalid }], results: [signed('p', 0)] })).toThrow();
      expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [{ ...p, overall: invalid }], results: [signed('p', 0)] })).toThrow();
    }
    for (const round of [0, 21, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
      expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [{ ...p, round }], results: [signed('p', 0)] })).toThrow();
    for (const assigned of [{ ...p, overall: 0 }, { ...p, pickId: '' }, { ...p, slotUSD: p.slotUSD + 1 }, { ...pick('late', 321, 11), slotUSD: 1 }])
      expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [assigned], results: [signed(assigned.pickId, 0)] })).toThrow();
    expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [pick('huge', 321, 11)], results: [signed('huge', Number.MAX_SAFE_INTEGER)] })).toThrow(/safe integer range/);
    const high = Math.floor(Number.MAX_SAFE_INTEGER / 2) + 1;
    expect(() => evaluateFinalMlbDraftPool({ assignedPicks: [pick('x', 321, 11), pick('y', 353, 12)], results: [signed('x', high), signed('y', high)] })).toThrow(/safe integer range/);
    expect(MLB_DRAFT_POOL).toMatchObject({ rounds: 20, pooledRounds: 10, lateRoundExemptionUSD: 150_000, overageFeePercent: 75, ordinaryFirstRoundForfeitureAbovePercent: 5 });
  });
});
