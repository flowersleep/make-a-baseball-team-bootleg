import { expect, it } from 'vitest';
import reference from '../src/leagues/us/data/draft-slots-2026.json';
import { NPB_DRAFT } from '../src/rules/profiles/npb-draft';
import { drawMlbDraftLottery, MLB_DRAFT, mlbDraftOrder, mlbDraftSlot, mlbLotteryEntries, mlbRule5Eligible } from '../src/rules/profiles/mlb-draft';
import { registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { setEra } from '../src/league/era';
import { draftPolicy, npbDraftPolicy, openProfileDraft, profileDraftSlots } from '../src/league/profile-draft';
import { feeFor, isSecondDraftYear } from '../src/league/seconddraft';

const clubs = (n: number) => Array.from({ length: n }, (_, i) => `club-${i + 1}`);

it('exposes only the sequential MLB procedure and leaves NPB policy values unchanged', () => {
  expect(MLB_DRAFT.firstRound).toBe('weighted-order-lottery');
  expect(MLB_DRAFT.normalRounds).toBe(20);
  expect(MLB_DRAFT).not.toHaveProperty('development');
  expect(MLB_DRAFT).not.toHaveProperty('active');
  expect(NPB_DRAFT.firstRound).toBe('simultaneous-repeat-lottery');
  expect(NPB_DRAFT.countedMaximum).toBe(120);
});

it('uses the documented official 18 weights and approved 20-club extension', () => {
  const old = mlbLotteryEntries(clubs(18)), expanded = mlbLotteryEntries(clubs(20));
  expect(old.reduce((sum, entry) => sum + entry.weight, 0)).toBe(1000);
  expect(expanded.reduce((sum, entry) => sum + entry.weight, 0)).toBe(1002);
  expect(expanded.slice(0, 18)).toEqual(old);
  expect(expanded.slice(-2).map((entry) => entry.weight)).toEqual([1, 1]);
  expect(expanded.slice(0, 3).map((entry) => entry.weight)).toEqual([165, 165, 165]);
});

it('persists six exact weighted draws without replacement and replays after JSON serialization', () => {
  const entries = mlbLotteryEntries(clubs(20)), before = JSON.stringify(entries), draw = drawMlbDraftLottery('draft-policy-seed', entries);
  expect(new Set(draw.winners).size).toBe(6); expect(draw.rolls).toHaveLength(6);
  const remaining = entries.map((entry) => ({ ...entry }));
  draw.rolls.forEach((roll, index) => {
    expect(roll).toBeGreaterThanOrEqual(0); expect(roll).toBeLessThan(1);
    let cursor = roll * remaining.reduce((sum, entry) => sum + entry.weight, 0);
    const selected = remaining.findIndex((entry) => (cursor -= entry.weight) < 0);
    expect(remaining.splice(selected, 1)[0]!.teamId).toBe(draw.winners[index]);
  });
  expect(JSON.stringify(entries)).toBe(before);
  const saved = JSON.parse(JSON.stringify(draw)) as typeof draw;
  expect(drawMlbDraftLottery(saved.seed, saved.entries)).toEqual(saved);
});

it.each([30, 32])('creates exactly 20 ordinary selections per club for %i teams without serpentine ordering', (count) => {
  const baseOrder = clubs(count), nonPlayoffOrder = baseOrder.slice(0, count - 12), result = mlbDraftOrder({ seed: `normal-${count}`, baseOrder, nonPlayoffOrder });
  expect(result.picks).toHaveLength(count * 20);
  expect(result.picks.slice(0, 6).map((pick) => pick.teamId)).toEqual(result.lottery.winners);
  for (let round = 2; round <= 20; round++) expect(result.picks.filter((pick) => pick.round === round).map((pick) => pick.teamId)).toEqual(baseOrder);
  for (const id of baseOrder) expect(result.picks.filter((pick) => pick.teamId === id)).toHaveLength(20);
  expect(result.picks.slice(count - 12, count).map((pick) => pick.teamId)).toEqual(baseOrder.slice(-12));
});

it('places expansion clubs seventh/eighth only in round one and leaves caller-resolved later rounds intact', () => {
  const existing = clubs(30), baseOrder = [...existing, 'user', 'rival'];
  const request = { seed: 'expansion', baseOrder, nonPlayoffOrder: existing.slice(0, 18), expansionPriority: ['user', 'rival'] as const };
  const result = mlbDraftOrder(request);
  expect(result.lottery.entries).toHaveLength(18);
  expect(result.lottery.winners).not.toContain('user'); expect(result.lottery.winners).not.toContain('rival');
  expect(result.picks.slice(6, 8).map((pick) => [pick.teamId, pick.roundPick])).toEqual([['user', 7], ['rival', 8]]);
  expect(result.picks.filter((pick) => pick.round === 2).map((pick) => pick.teamId)).toEqual(baseOrder);
  expect(result.picks.filter((pick) => pick.teamId === 'user' && pick.round > 1).every((pick) => pick.roundPick === 31)).toBe(true);
  // 31 is an input in this fixture, not an implicit real-game expansion rule.
  const alternate = mlbDraftOrder({ ...request, baseOrder: ['user', ...existing, 'rival'] });
  expect(alternate.picks.find((pick) => pick.round === 2 && pick.teamId === 'user')!.roundPick).toBe(1);
  expect(result.picks).toHaveLength(640);
});

it('retains USD100 slot precision in USD-thousands and uses DS1 only for the assigned top-ten-round pool', () => {
  expect(mlbDraftSlot(1, 1)).toBe(11350.6);
  expect(mlbDraftSlot(313, 10)).toBe(191.9);
  expect(mlbDraftSlot(320, 10)).toBe(191.9);
  expect(mlbDraftSlot(321, 11)).toBe(0);
  expect(mlbDraftSlot(640, 20)).toBe(0);
  const order = mlbDraftOrder({ seed: 'slots', baseOrder: clubs(32), nonPlayoffOrder: clubs(20) });
  const allocated = order.picks.reduce((sum, pick) => sum + Math.round(pick.slot * 1000), 0);
  expect(allocated).toBe(reference.slots.reduce((sum, amount) => sum + amount, 0) + 7 * reference.slots.at(-1)!);
  expect(MLB_DRAFT.slots.lateRoundRequest).toBe(150);
});

it('uses the explicit simplified entry-age/completed-season Rule 5 boundaries', () => {
  expect(mlbRule5Eligible({ entryAge: 18, completedSeasons: 4, onFortyMan: false })).toBe(false);
  expect(mlbRule5Eligible({ entryAge: 18, completedSeasons: 5, onFortyMan: false })).toBe(true);
  expect(mlbRule5Eligible({ entryAge: 19, completedSeasons: 3, onFortyMan: false })).toBe(false);
  expect(mlbRule5Eligible({ entryAge: 19, completedSeasons: 4, onFortyMan: false })).toBe(true);
  expect(mlbRule5Eligible({ entryAge: 19, completedSeasons: 8, onFortyMan: true })).toBe(false);
  expect(MLB_DRAFT.rule5).toMatchObject({ claimFee: 100, returnFee: 50, retention: 'full-following-season-active-or-return' });
});

it('rejects malformed or incomplete facts instead of supplying hidden order or duplicate picks', () => {
  expect(() => mlbLotteryEntries(clubs(19))).toThrow();
  expect(() => drawMlbDraftLottery('s', clubs(5).map((teamId) => ({ teamId, weight: 1 })))).toThrow();
  expect(() => drawMlbDraftLottery('s', [...mlbLotteryEntries(clubs(18)), { teamId: 'club-1', weight: 1 }])).toThrow();
  expect(() => drawMlbDraftLottery('s', mlbLotteryEntries(clubs(18)).map((entry) => ({ ...entry, weight: Infinity })))).toThrow();
  expect(() => mlbDraftOrder({ seed: 's', baseOrder: clubs(32), nonPlayoffOrder: clubs(18), expansionPriority: ['club-1', 'club-32'] })).toThrow();
  expect(() => mlbDraftOrder({ seed: 's', baseOrder: clubs(30), nonPlayoffOrder: [...clubs(17), 'missing'] })).toThrow();
  expect(() => mlbDraftSlot(0, 1)).toThrow(); expect(() => mlbDraftSlot(1, 21)).toThrow();
  expect(() => mlbRule5Eligible({ entryAge: 18, completedSeasons: -1, onFortyMan: false })).toThrow();
});

it('refuses unimplemented sequential progression rather than running Japanese or Korean procedures', () => {
  const restore = registerProfileForTest({ ...NPB_PROFILE, draftPolicy: MLB_DRAFT });
  setEra({ league: 'npb' });
  try {
    expect(draftPolicy()).toBe(MLB_DRAFT); expect(npbDraftPolicy()).toBeUndefined();
    expect(() => openProfileDraft([])).toThrow(/sequential MLB progression/);
    expect(() => profileDraftSlots(null, 2026, clubs(30))).toThrow();
    expect(() => isSecondDraftYear(2026)).toThrow(/Sequential Rule 5/);
    expect(() => feeFor(1)).toThrow(/Sequential Rule 5/);
  } finally { restore(); setEra(null); }
});
