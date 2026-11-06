import { describe, expect, it } from 'vitest';
import { NPB_EXPANSION, NPB_POLICY, NPB_RULES, npbRulesOfYear } from '../src/rules/profiles/npb-rules';
import { NPB_FEATURE_FROM, NPB_FEATURES, NPB_UNAVAILABLE_FEATURES } from '../src/rules/profiles/npb-features';

describe('NPB rule data, before runtime profile registration', () => {
  it('separates unlimited foreign ownership, bounded recruiting, registration and the game bench', () => {
    const f = NPB_POLICY.foreign;
    expect(f.ownershipLimit).toBeNull();
    expect(Number.isFinite(f.cpuRecruitingTarget)).toBe(true);
    expect(npbRulesOfYear(2026).foreign.hold).toBe(f.cpuRecruitingTarget);
    expect(NPB_RULES.foreign?.regular).toBe(f.registered);
    expect(f.registered).toBe(5);
    expect(f.bench).toBe(4);
    expect(f.registeredPerRole).toBe(4);
    expect(f.benchPerRole).toBe(3);
    expect(f.expansionRegistered).toBe(f.registered + NPB_EXPANSION.extraForeignPlayers);
    expect(f.expansionRegistered).toBe(6);
    expect(f.expansionBench).toBe(f.bench);
    expect(f.expansionSeasons).toBe(NPB_EXPANSION.benefitSeasons);
    expect(NPB_RULES.foreign?.newContractCapUSD).toBe(Infinity);
    expect(NPB_RULES.foreign?.asiaQuota).toBeUndefined();
  });

  it('keeps approved expansion money in 10000 JPY and distributions independent from Korean terms', () => {
    expect(NPB_EXPANSION.deposit * 10_000).toBe(2_500_000_000);
    expect(NPB_EXPANSION.entryFee * 10_000).toBe(100_000_000);
    expect(NPB_EXPANSION.developmentFund.min * 10_000).toBe(400_000_000);
    expect(NPB_EXPANSION.developmentFund.min).toBe(NPB_EXPANSION.developmentFund.max);
    expect(NPB_POLICY.expansion.depositReturnAfterSeasons).toBe(10);
    expect(NPB_EXPANSION.specialDraft).toEqual({ protected: 28, perClub: 1, feePerPlayer: 0 });
    expect(NPB_POLICY.expansion.picksPerNewClub * 2).toBe(NPB_POLICY.expansion.existingClubs * NPB_POLICY.expansion.rounds);
    expect(NPB_EXPANSION.extraPicksAfterRound2).toBe(0);
  });

  it('retains the newer conditional Climax stage separately from the pre-existing scalar shape', () => {
    const p = NPB_POLICY.postseason;
    expect(p.first.games).toBe(3);
    expect(p.first.wins).toBe(2);
    expect(p.final).toMatchObject({ games: 6, wins: 4, advantage: 1 });
    expect(p.enhancedFinal).toEqual({ from: 2026, gamesBehindAtLeast: 10, challengerWinRateBelow: 0.5, games: 7, wins: 5, advantage: 2 });
    for (const series of [p.final, p.enhancedFinal]) {
      expect(series.games).toBe(series.wins * 2 - 1 - series.advantage);
    }
    expect(p.championship.extraInningsThroughGame7).toBe(12);
    expect(p.championship.extraInningsFromGame8).toBeNull();
    expect(p.championship.homePattern).toEqual([0, 0, 1, 1, 1, 0, 0]);
  });

  it('does not mistake draft policy or the FA reform announcement for an implemented play path', () => {
    expect(NPB_RULES.draft.order).toBe('lottery-first');
    expect(NPB_POLICY.draft.extraPicksIfOtherClubsPass).toBe(true);
    expect(NPB_POLICY.draft.totalCountedPicks).toBe(120);
    expect(NPB_POLICY.freeAgency.announcedReform.implementationDetailsVerified).toBe(false);
    expect(NPB_POLICY.freeAgency.adoptionStatus).toBe('pending-user-reform-scope');
    expect(NPB_POLICY.farm.adoptionStatus).toBe('pending-user-farm-only-clubs');
    expect(NPB_POLICY.activeDraft.latestCandidateExemptionsVerified).toBe(false);
  });

  it('returns independent modern-year objects without enabling Korean-only subsystems', () => {
    const a = npbRulesOfYear(1990, true);
    const b = npbRulesOfYear(2030, false);
    expect({ ...a, year: 2030 }).toEqual(b);
    a.firstTeam.registered = 0;
    a.foreign.hold = 0;
    expect(b.firstTeam).toEqual({ registered: 31, active: 26 });
    expect(b.foreign.hold).toBe(5);
    expect([b.salaryCap, b.kyopo.allowed]).toEqual([false, false]);
    expect(NPB_RULES.military).toBeUndefined();
    expect(NPB_RULES.salaryCap).toBeUndefined();
    expect(NPB_FEATURES.overseasKoreans).toBe(false);
    for (const feature of NPB_UNAVAILABLE_FEATURES) expect(NPB_FEATURE_FROM[feature]).toBe(Infinity);
  });
});
