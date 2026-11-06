import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../src/i18n';
import { setEra } from '../src/league/era';
import { NPB_CLUBS } from '../src/rules/profiles/npb-clubs';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { NPB_TRAVEL } from '../src/rules/profiles/npb-travel';
import { profileTravelLocation, travelDistance, travelCost, kmBetween } from '../src/league/travel';
import { foundClub } from '../src/league/expansion';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setLocale('ko'); setEra(null); vi.unstubAllEnvs(); });
function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  foundClub(s, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: 'shizuoka', parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  s.twelve!.cityId = 'kyoto'; s.year = 2027; s.phase = 'regular';
  return s;
}

it('maps every Japanese club and candidate city without relying on display text or Korean fallback', () => {
  const s = fixture();
  expect(Object.keys(NPB_TRAVEL.clubLocations).sort()).toEqual(NPB_CLUBS.map((club) => club.id).sort());
  expect(Object.keys(NPB_TRAVEL.cityLocations).sort()).toEqual(NPB_CITIES.map((city) => city.id).sort());
  expect(travelDistance(s, 'npb-c01', 'npb-c05')).toBe(0);
  const west = travelDistance(s, 'npb-c01', 'npb-p01');
  expect(west).toBeGreaterThan(850); expect(west).toBeLessThan(950);
  expect(travelDistance(s, 'npb-c01', 'npb-p06')).toBeGreaterThan(800);
  for (const team of s.teams) { team.name = 'User edited name'; team.region = 'Arbitrary text'; }
  for (const locale of ['ko', 'en', 'ja'] as const) {
    setLocale(locale); expect(travelDistance(s, 'npb-c01', 'npb-p01')).toBe(west);
  }
  expect(() => travelDistance(s, 'missing-club', 'npb-c01')).toThrow('Missing profile travel location');
});

it('resolves both expansion homes through their city IDs and reacts to an actual city change', () => {
  const s = fixture();
  expect(profileTravelLocation(s, s.user!.teamId)).toEqual(NPB_TRAVEL.cityLocations.shizuoka);
  expect(profileTravelLocation(s, s.twelve!.teamId)).toEqual(NPB_TRAVEL.cityLocations.kyoto);
  const before = travelDistance(s, s.user!.teamId, 'npb-c01');
  expect(before).toBeGreaterThan(100);
  s.user!.settings.cityId = 'niigata';
  expect(travelDistance(s, s.user!.teamId, 'npb-c01')).toBeGreaterThan(before);
  s.twelve!.cityId = 'matsuyama';
  expect(travelDistance(s, s.twelve!.teamId, 'npb-c04')).toBeGreaterThan(50);
  s.user!.settings.cityId = 'unmapped-city';
  expect(() => profileTravelLocation(s, s.user!.teamId)).toThrow('Missing profile travel location');
});

it('charges only a move into a new series, preserves the cap and charter reduction, and respects the off switch', () => {
  const s = fixture(), user = s.user!.teamId;
  s.schedule = [
    { id: 'at-home', date: '2027-04-01', home: user, away: 'npb-c01' },
    { id: 'north', date: '2027-04-03', home: 'npb-p06', away: user },
    { id: 'north-again', date: '2027-04-04', home: 'npb-p06', away: user },
  ];
  expect(travelCost(s, 'at-home', user, 'npb-c01')).toEqual({ home: 0, away: 0 });
  expect(travelCost(s, 'north', 'npb-p06', user).away).toBe(3);
  expect(travelCost(s, 'north-again', 'npb-p06', user).away).toBe(0);
  s.user!.spending = { charter: 2027 };
  expect(travelCost(s, 'north', 'npb-p06', user).away).toBe(1.5);
  s.travelFatigue = false;
  expect(travelCost(s, 'north', 'npb-p06', user)).toEqual({ home: 0, away: 0 });
  setEra(null);
  expect(profileTravelLocation(s, user)).toBeUndefined();
  expect(kmBetween('서울', '부산')).toBeGreaterThan(300);
  expect(kmBetween('서울', '부산')).toBeLessThan(350);
  expect(kmBetween('울릉', '포항')).toBeGreaterThan(400);
  expect(kmBetween('서울', '서울')).toBe(0);
});
