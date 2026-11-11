import { expect, it } from 'vitest';
import { mlbDraftOrder } from '../src/rules/profiles/mlb-draft';
import { assembleMlbDraftEntitlements } from '../src/rules/profiles/mlb-draft-entitlements';
import { evaluateFinalMlbDraftPool } from '../src/rules/profiles/mlb-draft-pool';

it('assesses the actually awarded slots after ordinary forfeiture and compensation without altering the saved draw', () => {
  const baseOrder = Array.from({ length: 32 }, (_, i) => `club-${i + 1}`);
  const base = mlbDraftOrder({ seed: 'entitlements-pool-pipeline', baseOrder, nonPlayoffOrder: baseOrder.slice(0, 20) });
  const club = base.lottery.winners[0]!, original = JSON.stringify(base);
  const awarded = assembleMlbDraftEntitlements({ year: 2027, baseOrder, basePicks: base.picks, lottery: base.lottery,
    compensations: [{ id: 'unsigned-2026', sourcePickId: 'source-2026-first', sourceDraftYear: 2026,
      sourceOverall: 7, sourceRound: 1, playerId: 'unsigned-prospect', recipient: club, targetYear: 2027 }],
    forfeitures: [{ id: 'forfeit-2026', assessmentReceiptId: 'assessment-2026', sourceDraftYear: 2026,
      targetYear: 2027, teamId: club, round: 1 }],
  });
  const own = awarded.picks.filter(pick => pick.teamId === club);
  expect(own).toHaveLength(20);
  expect(own[0]).toMatchObject({ selectionKind: 'unsigned-compensation', round: 1, overall: 32 });
  const assignedPicks = own.map(pick => ({ pickId: pick.pickId, overall: pick.overall, round: pick.round,
    slotUSD: Math.round(pick.slot * 1_000) }));
  const expectedPool = assignedPicks.reduce((total, pick) => total + pick.slotUSD, 0);
  const extra = expectedPool / 20 + 1;
  expect(Number.isSafeInteger(extra)).toBe(true);
  const result = evaluateFinalMlbDraftPool({ assignedPicks,
    results: assignedPicks.map((pick, index) => ({ pickId: pick.pickId, status: 'signed',
      actualBonusUSD: pick.round > 10 ? 150_000 : pick.slotUSD + (index === 0 ? extra : 0) })),
  });
  expect(result.finalPoolUSD).toBe(expectedPool);
  expect(result.excessUSD).toBe(extra);
  expect(result.overageFeeCents).toBe(extra * 75);
  expect(result.nextDraftOrdinaryFirstRoundForfeitures).toBe(1);
  expect(result.picks[0]?.retainedSlotUSD).toBe(assignedPicks[0]!.slotUSD);
  expect(result.picks.filter(pick => pick.round > 10).every(pick => pick.countedBonusUSD === 0)).toBe(true);
  expect(JSON.stringify(base)).toBe(original);
  expect(awarded.lottery).toEqual(base.lottery);
});
