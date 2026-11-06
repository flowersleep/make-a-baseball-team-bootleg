import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { homecomings } from '../src/league/returnees';
import { openMarket, profileFaSigningProblem } from '../src/league/fa';
import { joinMlb } from '../src/league/mlb';
import { registeredIds, type LeagueState } from '../src/league/state';
import messages from '../src/i18n/profiles/npb-returnees.json';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

const home = 'npb-c03', other = 'npb-c04';
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.profileCalendar = { year: 2026, date: '2026-10-13', completed: [] };
  s.user = { teamId: home } as LeagueState['user'];
  for (const p of Object.values(s.players)) p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2026, signingBonus: 0, salaries: [{ season: 2026, amount: 600 }, { season: 2027, amount: 600 }] };
  const base = s.players[s.rosters[home]!.active[0]!]!;
  while (registeredIds(s, home).length < 70) {
    const p = structuredClone(base); p.id = `depth-${registeredIds(s, home).length}`;
    s.players[p.id] = p; s.rosters[home]!.third.push(p.id);
  }
  const ids = Array.from({ length: 3 }, (_, index) => {
    const p = structuredClone(base); p.id = `posted-return-${index}`; p.birthday = '1994-01-01'; p.proSince = 2012;
    p.status = 'overseas'; p.teamId = null; p.contract = null;
    p.scouting.current = 55;
    p.service.postedIn = 2016; p.service.creditedSeasons = 4;
    p.career = [{ year: 2016, teamId: home, age: 22, days: 145, bat: null, pit: null, war: 1 }];
    joinMlb(p, 2016, { years: 2, total: 1_000_000 });
    s.players[p.id] = p; return p.id;
  });
  return { s, ids };
}

it('returns posted players to the common free-agent market without exclusive rights or roster overflow', () => {
  const { s, ids } = fixture();
  expect(homecomings(s, 2027)).toEqual([]);
  expect(registeredIds(s, home)).toHaveLength(70);
  for (const id of ids) {
    const p = s.players[id]!;
    expect(p).toMatchObject({ status: 'freeAgent', teamId: null, contract: null, service: { homeFree: 2026 } });
    expect(p.moves?.at(-1)).toMatchObject({ date: '2026-10-13', kind: 'returnee', from: null, to: null, note: messages.marketEntry.ko });
  }
  const saved = JSON.parse(JSON.stringify(s)) as LeagueState;
  const before = JSON.stringify(saved); expect(homecomings(saved, 2027)).toEqual([]); expect(JSON.stringify(saved)).toBe(before);
  // No user bid assumptions: inspect the shared CPU market and its legal admission check directly.
  s.user = null;
  const market = openMarket(s, 2027), talk = market.talks[ids[0]!]!;
  expect(talk).toMatchObject({ home: true, free: true, grade: 'C', from: home, profileDeclaration: { retainedBy: null } });
  expect(profileFaSigningProblem(s, market, talk, home, talk.price, 2027)).not.toBeNull();
  expect(profileFaSigningProblem(s, market, talk, other, talk.price, 2027)).toBeNull();
  expect(registeredIds(s, home)).toHaveLength(70);
});

it('also removes the former CPU club automatic-signing route for three simultaneous returns', () => {
  const { s, ids } = fixture(); s.user!.teamId = other;
  homecomings(s, 2027);
  expect(registeredIds(s, home)).toHaveLength(70);
  expect(ids.every((id) => s.players[id]!.teamId === null && s.players[id]!.contract === null)).toBe(true);
});

it('retains the original homecoming decision when the active profile has no return-rights override', () => {
  const { s, ids } = fixture(); setEra(null);
  const offers = homecomings(s, 2027);
  expect(offers.map((row) => row.id)).toEqual(ids);
  expect(ids.every((id) => s.players[id]!.service.homeFree === undefined)).toBe(true);
  expect(registeredIds(s, home)).toHaveLength(70);
});

it('provides the saved market-entry record in all three supported languages', () => {
  for (const text of Object.values(messages.marketEntry)) expect(text.trim()).not.toBe('');
});
