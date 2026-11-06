import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { foundClub } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { facilityOptions, facilitySpec, startFacility, openFacilities, facilityUpkeep, FACILITY_KINDS } from '../src/league/facilities';
import { projectOptions, startProject, layoutOption } from '../src/league/ballpark';
import { layoutOf, layoutCost } from '../src/league/layout';
import { extensionSalary, signingBonus } from '../src/league/staffdeals';
import { extensionOptions } from '../src/league/extensions';
import { faOutlook } from '../src/league/faclock';
import { apply } from '../src/league/actions';
import { clubState } from '../src/league/fans';
import { disputeDecision } from '../src/league/dispute';
import type { LeagueState, StaffMember } from '../src/league/state';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  foundClub(s, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: NPB_CITIES[0]!.id, parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  s.phase = 'offseason'; s.pending = null;
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  s.user!.fund = 5_000_000;
  return s;
}

it('charges explicit facility construction and cumulative upkeep with the same displayed quote', () => {
  const s = fixture(), before = s.user!.fund;
  expect(FACILITY_KINDS.every((kind) => facilitySpec(kind).levels.every((level) => level.cost > 0 && level.upkeep > 0))).toBe(true);
  const quote = facilityOptions(s).find((option) => option.kind === 'premium')!;
  expect(quote.cost).toBe(45_000);
  startFacility(s, 'premium');
  expect(s.user!.fund).toBe(before - quote.cost);
  expect(s.user!.facilityWorks![0]!.cost).toBe(quote.cost);
  expect(() => startFacility(s, 'gym')).toThrow();
  expect(s.user!.fund).toBe(before - quote.cost);
  openFacilities(s, 2027);
  expect(facilityUpkeep(s, s.user!.teamId).ballpark).toBe(1_000);
  setEra(null);
  expect(facilitySpec('premium').levels[0]!.cost).toBe(400_000);
});

it('charges project and fence-layout yen quotes without changing their construction effects', () => {
  const s = fixture(), before = s.user!.fund;
  const quote = projectOptions(s).find((option) => option.kind === 'expand')!;
  expect(quote.cost).toBe(200_000);
  startProject(s, 'expand');
  expect(s.user!.fund).toBe(before - quote.cost);
  expect(s.user!.projects!.at(-1)!.cost).toBe(quote.cost);
  s.user!.projects = [];
  const team = s.teams.find((t) => t.id === s.user!.teamId)!;
  const from = layoutOf(team), to = { dist: from.dist.map((n) => n + 1), wall: [...from.wall] };
  const option = layoutOption(s, to);
  expect(option.cost).toBeGreaterThan(10_000);
  expect(option.cost).toBeLessThan(layoutCost(from, to));
  expect(layoutOption(s, from).cost).toBe(0);
});

it('uses salary rounding in extensions and the profile marketing input range', () => {
  const s = fixture();
  const member = { salary: 10_400, rating: 50 } as StaffMember;
  expect(extensionSalary(member)).toBe(10_900);
  expect(signingBonus('manager', 10_400, 3)).toBe(10_900);
  const p = Object.values(s.players)[0]!;
  p.contract!.salaries = [{ season: 2026, amount: 10_000 }];
  p.proSince = 2010; p.service.creditedSeasons = 4;
  p.career = [{ year: 2026, teamId: p.teamId!, age: 25, days: 10, bat: null, pit: null, war: -2 }];
  expect(extensionOptions(s, p.id).every((option) => option.annual >= 7_500)).toBe(true);
  apply(s, { kind: 'marketing', amount: 999_999 });
  expect(clubState(s, s.user!.teamId).marketing).toBe(40_000);
  apply(s, { kind: 'marketing', amount: 1_500 });
  expect(clubState(s, s.user!.teamId).marketing).toBe(2_000);
});

it('shows qualified foreign FA and keeps the Korean-specific investor event unavailable', () => {
  const s = fixture(), p = Object.values(s.players)[0]!;
  p.origin.kind = 'foreign'; p.origin.entryCategory = 'corporate';
  p.contract!.kind = 'foreign'; p.contract!.salaries = [{ season: 2026, amount: 10_000 }];
  p.service.creditedSeasons = 8;
  expect(faOutlook(s, p).year).toBe(2026);
  s.user!.settings.parentType = 'namingRights';
  expect(disputeDecision(s, 2027)).toBeNull();
  expect(s.user!.dispute).toBeUndefined();
  setEra(null);
  expect(faOutlook(s, p).year).toBeNull();
});
