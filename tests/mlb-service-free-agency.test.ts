import { afterEach, beforeEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { MLB_SERVICE_ARBITRATION } from '../src/rules/profiles/mlb-contracts';
import { createProfileContractTerm } from '../src/league/profile-contract-term';
import { profileServiceFreeAgent } from '../src/league/profile-service-free-agency';
import { profilePlannedPayroll } from '../src/league/profile-organization';
import { initializeProfileServiceEstimate } from '../src/league/profile-service-contracts';
import { createHistoryState } from '../src/league/history';
import { openMarket } from '../src/league/fa';
import { freeAgentsFor, isFreeAgent } from '../src/league/offseason';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { restore(); setEra(null); });
function fixture() {
  const s = structuredClone(buildNpbProfileFixture().snapshot!.state) as LeagueState;
  s.league = 'mlb'; s.year = 2026;
  const p = Object.values(s.players)[0]!;
  p.status = 'active'; p.scouting.current = 20; p.career = [];
  p.service = { creditedSeasons: 6, carriedDays: 0, military: 'exempt' };
  const salaries = [{ season: 2026, amount: 780 }];
  p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries,
    major: { kind: 'major', signedOn: '2025-11-18', majorSalaryGuaranteed: false, minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'C1-T1-C2',
      term: createProfileContractTerm({ signedOn: '2025-11-18', salaries, signingBonus: 0 }) } };
  s.players = { [p.id]: p };
  return { s, p };
}
it('admits low-grade expired players without a nationality or college filter', () => {
  const { s, p } = fixture();
  for (const kind of ['draftClass', 'foreign'] as const) {
    p.origin.kind = kind;
    const before = structuredClone(s);
    expect(isFreeAgent(p, 2027)).toBe(true);
    expect(freeAgentsFor(s, 2027).map(row => row.id)).toEqual([p.id]);
    expect(s).toEqual(before);
  }
});
it('distinguishes 5.171 from 6.000 without restarting service after a previous signing', () => {
  const { p } = fixture(); p.service.creditedSeasons = 5; p.service.carriedDays = 171;
  expect(profileServiceFreeAgent(p, 2027, MLB_SERVICE_ARBITRATION)).toBe(false);
  p.service.creditedSeasons = 6; p.service.carriedDays = 0; p.service.lastFreeAgencyAt = 6;
  expect(profileServiceFreeAgent(p, 2027, MLB_SERVICE_ARBITRATION)).toBe(true);
  p.service.carriedDays = 172;
  expect(() => profileServiceFreeAgent(p, 2027, MLB_SERVICE_ARBITRATION)).toThrow('service-day');
});
it('preserves a recorded future agreement and only frees an actually declined period option', () => {
  const { p } = fixture(); p.service.creditedSeasons = 2;
  expect(isFreeAgent(p, 2027)).toBe(false);
  p.service.optionFree = 2026;
  expect(isFreeAgent(p, 2027)).toBe(true);
  p.contract!.salaries.push({ season: 2027, amount: 900 });
  p.contract!.major!.term = createProfileContractTerm({ signedOn: '2025-11-18', salaries: p.contract!.salaries, signingBonus: 0 });
  expect(isFreeAgent(p, 2027)).toBe(false);
});
it('does not infer missing terms or turn inactive and unowned players into owned expiry candidates', () => {
  const { p } = fixture(); delete p.contract!.major!.term;
  expect(() => isFreeAgent(p, 2027)).toThrow();
  p.status = 'retired'; expect(isFreeAgent(p, 2027)).toBe(false);
  p.status = 'active'; p.teamId = null; expect(isFreeAgent(p, 2027)).toBe(false);
});
it('respects a pending posting and keeps the existing descending market order', () => {
  const { s, p } = fixture();
  const high = structuredClone(p); high.id = 'high'; high.scouting.current = 70;
  s.players[high.id] = high;
  expect(freeAgentsFor(s, 2027).map(row => row.id)).toEqual([high.id, p.id]);
  s.profilePosting = { windows: [{ playerId: high.id, status: 'open' }] } as LeagueState['profilePosting'];
  expect(freeAgentsFor(s, 2027).map(row => row.id)).toEqual([p.id]);
});

it('opens a normal unrestricted market for a low-grade foreign-origin six-year veteran', () => {
  const { p } = fixture(), s = createHistoryState('service-entitlement-market');
  s.year = 2026; s.profileCalendar = { year: 2026, date: '2026-11-09', completed: [] };
  p.origin.kind = 'foreign'; p.teamId = s.teams[0]!.id; p.contract!.teamId = p.teamId;
  s.players[p.id] = p; s.rosters[p.teamId]!.active.push(p.id);
  s.majorRoster = { reserve: Object.fromEntries(s.teams.map(t => [t.id, t.id === p.teamId ? [p.id] : []])) };
  const from = p.teamId, m = openMarket(s, 2027), talk = m.talks[p.id];
  expect(m.order).toEqual([p.id]);
  expect(talk).toBeDefined(); expect(talk!.from).toBe(from); expect(talk!.foreign).toBeUndefined();
  expect(talk!.price).toMatchObject({ annual: 780, bonus: 0, options: 0 });
  expect(p.status).toBe('freeAgent'); expect(p.teamId).toBeNull();
  expect(p.service.profileFaDeclaration!.retainedBy).toBeNull();
  expect(s.majorRoster.reserve[from]).toEqual([]);
});

it('uses explicit state when an owned controlled player needs a next-season forecast', () => {
  const { s, p } = fixture(); p.service.creditedSeasons = 3;
  s.rosters = { [p.teamId!]: { active: [p.id], futures: [], third: [] } };
  s.majorRoster = { reserve: { [p.teamId!]: [p.id] } };
  initializeProfileServiceEstimate(s, p, 2026);
  const before = structuredClone(s);
  expect(profilePlannedPayroll(s, p.teamId!, 2027)).toBe(780);
  expect(s).toEqual(before);
});
