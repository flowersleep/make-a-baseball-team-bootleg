import { expect, it } from 'vitest';
import { draftContracts } from '../src/draftroom';
import { registerProfileForTest } from '../src/rules/profile';
import { setEra } from '../src/league/era';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { developmentClass } from '../src/leagues/us/player-supply';
import { beginUSRule5Selection, createUSRule5Session } from '../src/leagues/us/rule5-session';
import { createProfileCashRuntime } from '../src/league/profile-cash-runtime';
import { createProfileMinorSigning } from '../src/league/profile-service-contracts';
import { pickProfileRule5 } from '../src/league/profile-mlb-rule5';
import { profileRule5RequiresActive } from '../src/league/profile-mlb-rule5-roster';
import { profileInternationalCashProblem, signProfileInternational, type ProfileMlbInternational } from '../src/league/profile-mlb-international';
import type { LeagueState } from '../src/league/state';

function fixture(date: string) {
  const state = {
    seed: 'test-acquisitions', league: 'mlb', year: 2026, phase: 'offseason',
    teams: ['buy', 'sell'].map(id => ({ id, parent: { type: 'midsize' } })),
    rosters: { buy: { active: [], futures: [], third: [] }, sell: { active: [], futures: [], third: [] } },
    players: {}, injuries: {}, majorRoster: { reserve: { buy: [], sell: [] } },
    profileCalendar: { date, year: 2026, completed: [] },
    profileCash: createProfileCashRuntime('test-cash', date, ['buy', 'sell'].map(clubId => ({
      id: `open:${clubId}`, clubId, openedOn: date, amountCents: 700_000_000,
      source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'fixture' },
    }))),
  } as unknown as LeagueState;
  const player = developmentClass('test-profile-candidate', 2026, 0)[0]!;
  state.players[player.id] = player;
  return { state, player };
}

it('commits a Rule 5 fee, reserve transfer and the full first-season active restriction', () => {
  const restore = registerProfileForTest(MLB_PROFILE);
  setEra({ league: 'mlb' });
  try {
    const date = '2026-12-09', { state, player } = fixture(date);
    const plan = createProfileMinorSigning(state, player, 'sell', '2026-01-15', 0);
    player.status = 'active'; player.teamId = 'sell'; player.contract = plan.contract; player.profileMinorPayroll = plan.minorPayroll;
    state.rosters.sell!.third.push(player.id);
    const session = createUSRule5Session(2026, ['buy', 'sell'], {
      buy: { major: [], minor: [] }, sell: { major: [], minor: [] },
    }, [{ id: player.id, clubId: 'sell', eligible: true, reason: 'fixture' }]);
    session.filed = [...session.order];
    beginUSRule5Selection(session);
    pickProfileRule5(state, session, 'buy', player.id);
    expect(player.teamId).toBe('buy');
    expect(state.majorRoster!.reserve.buy).toEqual([player.id]);
    expect(state.profileCash!.cash.clubs.buy!.balanceCents).toBe(690_000_000);
    expect(state.profileCash!.cash.clubs.sell!.balanceCents).toBe(710_000_000);
    expect(profileRule5RequiresActive(state, player.id, '2027-09-27')).toBe(true);
    player.career.push({ year: 2027, teamId: 'buy', age: 20, days: 95, registeredDays: 89, bat: null, pit: null, war: 0 });
    expect(profileRule5RequiresActive(state, player.id, '2028-04-01')).toBe(true);
    player.career[0]!.registeredDays = 90;
    expect(profileRule5RequiresActive(state, player.id, '2028-04-01')).toBe(false);
  } finally { setEra(null); restore(); }
});

it('keeps the international pool separate from cash and verifies the signed contract debit', () => {
  const restore = registerProfileForTest(MLB_PROFILE);
  setEra({ league: 'mlb' });
  try {
    const date = '2026-01-15', { state, player } = fixture(date);
    player.status = 'amateur'; player.teamId = null; player.contract = null; player.origin.sourceAmateurIntent = null;
    const acceptedSeed = Array.from({ length: 30 }, (_, index) => `international-test:${index}`).find(seed =>
      draftContracts.respond({ id: player.id, intent: null }, 10_000, 10_000, 'normal', false, `${seed}|profile-international|2026|buy`).result === 'signed');
    expect(acceptedSeed).toBeDefined();
    state.seed = acceptedSeed!;
    const market: ProfileMlbInternational = {
      year: 2026, openedOn: date, completed: [], refused: {}, signings: {},
      pools: { buy: { initialUSD: 6_679_200, chargedUSD: 0, tradedAwayUSD: 0, acquiredUSD: 0 } },
      prospects: { [player.id]: { askUSD: 10_000, registration: { registeredOn: '2025-11-01', periodYear: 2026 } } },
    };
    expect(signProfileInternational(state, market, 'buy', player.id, date)).toBe(true);
    expect(signProfileInternational(state, market, 'buy', player.id, date)).toBe(false);
    expect(market.pools.buy!.chargedUSD).toBe(0);
    expect(state.profileCash!.cash.clubs.buy!.balanceCents).toBe(699_000_000);
    expect(state.players[player.id]!.contract?.major?.signedOn).toBe(date);
    expect(profileInternationalCashProblem({ 2026: market }, state.profileCash!.cash)).toBeNull();
    market.pools.buy!.chargedUSD = 1;
    expect(profileInternationalCashProblem({ 2026: market }, state.profileCash!.cash)).toContain('reconcile');
  } finally { setEra(null); restore(); }
});

it('cannot buy a fourteenth pitcher whose Rule 5 rights require all fourteen to stay active', () => {
  const restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' });
  try {
    const date = '2026-12-09', { state, player } = fixture(date);
    player.role = 'SP'; player.position = null; player.twoWay = false;
    const plan = createProfileMinorSigning(state, player, 'sell', '2026-01-15', 0);
    player.status = 'active'; player.teamId = 'sell'; player.contract = plan.contract; player.profileMinorPayroll = plan.minorPayroll;
    state.rosters.sell!.third.push(player.id); state.profileMlbRule5Holds = {};
    for (let i = 0; i < 13; i++) {
      const p = structuredClone(player); p.id = `held-${i}`; p.teamId = 'buy'; p.contract!.teamId = 'buy';
      state.players[p.id] = p; state.rosters.buy!.futures.push(p.id); state.majorRoster!.reserve.buy!.push(p.id);
      state.profileMlbRule5Holds[p.id] = { from: 'sell', to: 'buy', selectedOn: date };
    }
    const session = createUSRule5Session(2026, ['buy', 'sell'], {
      buy: { major: [...state.majorRoster!.reserve.buy!], minor: [] }, sell: { major: [], minor: [] },
    }, Object.values(state.players).map(p => ({ id: p.id, clubId: p.teamId!, eligible: true, reason: 'fixture' })));
    session.filed = [...session.order]; beginUSRule5Selection(session);
    const before = JSON.stringify({ state, session });
    expect(() => pickProfileRule5(state, session, 'buy', player.id)).toThrow('unavailable');
    expect(JSON.stringify({ state, session })).toBe(before);
    state.profileMlbRule5Holds['held-0']!.restrictionEndedOn = date;
    pickProfileRule5(state, session, 'buy', player.id);
    expect(player.teamId).toBe('buy');
  } finally { setEra(null); restore(); }
});
