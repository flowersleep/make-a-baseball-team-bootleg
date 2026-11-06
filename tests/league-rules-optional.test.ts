import { afterEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { profileOf, registerProfileForTest, rules } from '../src/rules/profile';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { rulesFor } from '../src/rules/history';
import { asiaQuotaValue } from '../src/rules/access';
import { foreignOpen, developmentOpen, salaryCapOn, featureOpen } from '../src/league/features';
import { capFloorFor, settleCap, applyPickDrop } from '../src/league/cap';
import { openSecondDraft, isSecondDraftYear } from '../src/league/seconddraft';
import { runAiPosting, postingCandidates, postingFee } from '../src/league/posting';
import { medicalReview } from '../src/league/military';
import { enlist, refreshForeigners } from '../src/league/offseason';
import { militaryFarmTeam } from '../src/league/farm';
import { foreignMarket, replacementsLeft } from '../src/league/trade';
import { compensationCash, faGrades } from '../src/league/market';
import type { LeagueState } from '../src/league/state';
import type { Player } from '../src/model/types';

afterEach(() => setEra(null));

it('skips absent subsystems without reading player state, consuming randomness or creating records', () => {
  const { foreign, salaryCap, development, posting, secondaryDraft, military, ...base } = KBO_PROFILE.rules;
  const { grade, compensation, externalLimit, ...fa } = base.freeAgency;
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'npb', rules: { ...base, freeAgency: fa } });
  try {
    setEra({ league: 'npb' });
    const state = {} as LeagueState;
    let draws = 0;
    const r = () => { draws++; return 0.5; };
    enlist(state, {} as Player, 2026, r);
    refreshForeigners(state, 2026, r);
    medicalReview(state, 2026);
    settleCap(state, 2026);
    runAiPosting(state, 2026);
    expect(postingCandidates(state, 'club', 2026)).toEqual([]);
    expect(foreignMarket(state, 'club')).toEqual([]);
    expect(openSecondDraft(state, 2026).slots).toEqual([]);
    expect(compensationCash('A', 10000)).toEqual({ withPlayer: null, cashOnly: 0 });
    expect(faGrades(state, 2026, [{ id: 'player' } as Player])).toEqual({ player: 'C' });
    const slots = [{ teamId: 'club' }];
    expect(applyPickDrop(state, 2026, slots)).toBe(slots);
    expect(capFloorFor(2026)).toBeNull();
    expect(militaryFarmTeam()).toBeNull();
    expect(postingFee(10000000)).toBe(0);
    expect(asiaQuotaValue('asiaQuotaCapUSD')).toBe(0);
    expect(replacementsLeft(state, 'club')).toEqual({ regular: 0, asia: 0 });
    expect(draws).toBe(0);
    expect(state).toEqual({});
    for (const year of [1982, 2026, 2040]) {
      expect([foreignOpen(year), developmentOpen(year), salaryCapOn(year), isSecondDraftYear(year)]).toEqual([false, false, false, false]);
      expect(featureOpen('faGrades', year)).toBe(false);
      expect(rulesFor(year)).toMatchObject({ foreign: { hold: 0, play: 0, asia: 0, signing: 'none' }, development: false, posting: false, secondDraft: false, salaryCap: false });
    }
  } finally { restore(); }
  expect(() => profileOf('npb')).toThrow(/npb/);
});

it('does not infer an Asia quota from a different league and rejects incomplete enabled quota rules', () => {
  const f = KBO_PROFILE.rules.foreign!;
  const { asiaQuota, asiaQuotaCapUSD, asiaQuotaRaisePerYearUSD, asiaQuotaReplacementsPerYear, ...foreign } = f;
  const profile = { ...KBO_PROFILE, id: 'npb' as const, rules: { ...KBO_PROFILE.rules, foreign } };
  const restore = registerProfileForTest(profile);
  try {
    setEra({ league: 'npb', board: { changes: [{ from: 2026, item: 'asia', value: 1 }] } });
    expect(asiaQuotaValue('asiaQuotaCapUSD')).toBe(0);
    expect(rulesFor(2026).foreign.asia).toBe(0);
    Object.assign(profile.rules.foreign, { asiaQuota: 1 });
    expect(() => asiaQuotaValue('asiaQuotaCapUSD')).toThrow(/missing/);
  } finally { restore(); }
  setEra(null);
  expect(rules()).toBe(KBO_PROFILE.rules);
});
