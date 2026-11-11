import { afterEach, beforeEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { creditProfileVirtualService, fillProfileHistoryVacancies, prepareProfileHistoryRosters } from '../src/league/profile-major-history';
import { createProfileMajorPromotion } from '../src/league/profile-service-contracts';
import { createHistoryState, runProfileHistoryWinter } from '../src/league/history';
import { closeProfileFastHistoryYear } from '../src/league/profile-fast-finance';
import { majorRegistrationAvailable } from '../src/league/profile-major-roster';
import { currentValue, isPitcher } from '../src/league/players';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });

function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.year = 2026; s.phase = 'offseason'; s.user = null; s.teams = s.teams.slice(0, 1);
  s.players = {}; s.rosters = { [s.teams[0]!.id]: { active: [], futures: [], third: [] } }; delete s.majorRoster;
  return s;
}

it('fills only H1 vacancies from the original generator and separates 40/26/28/121 without lower games', () => {
  const s = fixture(), team = s.teams[0]!.id;
  const added = fillProfileHistoryVacancies(s, 2026);
  expect(added).toHaveLength(175);
  expect(added.every(p => p.origin.identity && p.origin.entryEligibility && p.profileMinorPayroll?.firstSignedBasis === 'historical-S15')).toBe(true);
  expect(added.every(p => p.proSince === 2026 && p.contract?.major?.kind === 'minor')).toBe(true);
  const before = Object.keys(s.players);
  expect(fillProfileHistoryVacancies(s, 2026)).toEqual([]);
  expect(Object.keys(s.players)).toEqual(before);
  prepareProfileHistoryRosters(s, 2027, '2026-11-09');
  expect(s.majorRoster!.reserve[team]).toHaveLength(40);
  expect(s.rosters[team]!.active).toHaveLength(26);
  expect(s.rosters[team]!.active.filter(id => isPitcher(s.players[id]!))).toHaveLength(13);
  expect(s.rosters[team]!.futures).toHaveLength(28);
  expect(s.rosters[team]!.third).toHaveLength(121);
  expect(Object.values(s.players).filter(p => p.contract!.major!.kind === 'major')).toHaveLength(40);
  expect(s.majorRoster!.reserve[team]!.every(id => s.players[id]!.contract!.salaries.find(row => row.season === 2027)!.amount >= 780)).toBe(true);
  const retired = s.players[s.rosters[team]!.third[0]!]!;
  retired.status = 'retired'; retired.teamId = null;
  s.rosters[team]!.third = s.rosters[team]!.third.filter(id => id !== retired.id);
  const refill = fillProfileHistoryVacancies(s, 2027);
  expect(refill).toHaveLength(1);
  expect(before.filter(id => id !== retired.id).every(id => s.players[id]!.teamId === team)).toBe(true);
  expect(s.schedule).toEqual([]);
});

it('labels virtual service estimates, gives the signing year zero, and does not repeat a credited year', () => {
  const s = fixture(), team = s.teams[0]!.id;
  const ranked = fillProfileHistoryVacancies(s, 2026).sort((a, b) => currentValue(b) - currentValue(a));
  creditProfileVirtualService(s, 2026, team, ranked);
  expect(ranked.every(p => p.service.creditedSeasons === 0 && p.service.carriedDays === 0)).toBe(true);
  creditProfileVirtualService(s, 2027, team, ranked);
  expect(ranked.slice(0, 20).every(p => p.service.creditedSeasons === 1)).toBe(true);
  expect(ranked.slice(20, 30).every(p => p.service.carriedDays === 70)).toBe(true);
  const before = structuredClone(ranked.map(p => p.service));
  creditProfileVirtualService(s, 2027, team, ranked);
  expect(ranked.map(p => p.service)).toEqual(before);
  expect(ranked[0]!.service.majorContractService!.estimatedSeasons).toEqual([{ year: 2026, days: 0, basis: 'bootstrap-estimate' }, { year: 2027, days: 172, basis: 'bootstrap-estimate' }]);
  const plan = createProfileMajorPromotion(s, ranked[0]!, 2028, '2027-11-09');
  expect(plan.contract.major).toMatchObject({ kind: 'major', minorAnnualMinimum: 127.1 });
  expect(plan.contract.salaries.at(-1)!.amount).toBe(780);
});

it('connects a complete 30-club fast H1 winter while keeping pay and service estimates labelled', () => {
  const s = createHistoryState('mlb-finance-history'), team = s.teams[0]!.id;
  s.year = 1995; s.phase = 'offseason';
  s.profileHistory = { kind: 'fast', throughYear: 2014 };
  runProfileHistoryWinter(s, 1996);
  expect(Object.values(s.players)).toHaveLength(30 * 175);
  expect(Object.values(s.players).every(p => p.contract!.salaries.some(row => row.season === 1996))).toBe(true);
  expect(s.majorRoster!.reserve[team]).toHaveLength(40);
  expect(s.profileCalendar!.date).toBe('1996-02-01');
  expect(s.schedule).toEqual([]); expect(s.lines).toEqual({});
  const p = s.players[s.rosters[team]!.active[0]!]!;
  const firstDate = p.profileMinorPayroll!.firstSignedOn;
  expect(majorRegistrationAvailable(s, team, p.id, `${Number(firstDate.slice(0, 4)) - 1}-12-31`)).toBe(false);
  expect(() => createProfileMajorPromotion(s, p, 1995, `${Number(firstDate.slice(0, 4)) - 1}-12-31`)).toThrow('first professional signing');
  expect(majorRegistrationAvailable(s, team, p.id, firstDate)).toBe(true);
  s.year = 1996;
  for (const club of s.teams) creditProfileVirtualService(s, 1996, club.id, Object.values(s.players).filter(p => p.teamId === club.id).sort((a, b) => currentValue(b) - currentValue(a)));
  closeProfileFastHistoryYear(s, 1996);
  runProfileHistoryWinter(s, 1997);
  expect(p.service.majorContractService!.salaryPayments.find(row => row.season === 1996)).toMatchObject({ basis: 'conservative-bootstrap' });
  expect(p.service.majorContractService!.salaryPayments.some(row => row.basis === 'actual')).toBe(false);
  expect(s.schedule).toEqual([]); expect(s.lines).toEqual({});
});
