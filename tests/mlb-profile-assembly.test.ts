import { afterEach, beforeEach, expect, it } from 'vitest';
import { MLB_PROFILE, mlbGameRules } from '../src/rules/profiles/mlb';
import { registerProfileForTest, profileOf, availableLeagues } from '../src/rules/profile';
import { setEra } from '../src/league/era';
import { gameRules } from '../src/rules/game';
import { budgetFor, foundClub } from '../src/league/expansion';
import { baseSupport } from '../src/league/parent';
import { eventsIn } from '../src/league/international';
import { foundingAssignments } from '../src/league/profile-founding';
import type { ExpansionSettings, LeagueState } from '../src/league/state';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });
const settings: ExpansionSettings = { name: 'Portland Pilots', short: 'Pilots', color: '#573a72', cityId: 'portland', parentType: 'midsize', parentName: 'Owner', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, firing: false };

it('assembles an independent profile and keeps no Korean cap, quota, military team, or five-level simulation', () => {
  const p = profileOf('mlb');
  expect(p).toBe(MLB_PROFILE);
  expect(p.clubs()).toHaveLength(30);
  expect(p.rules.league.rosterLimit).toBe(175);
  expect(p.majorRoster?.reserveLimit).toBe(40);
  expect(p.money.salaryCapFor(2026)).toBe(Infinity);
  expect(p.farm.militaryTeam).toBeNull();
  expect(p.farm.levels).toHaveLength(1);
  expect(p.farm.settings().squad).toEqual({ pitchers: 14, catchers: 2, hitters: 14 });
  expect(p.serviceArbitration?.superTwo).toBe(false);
  expect(p.serviceArbitration?.qualifyingOffer).toBe(false);
});

it('uses automatic runners only in regular/AAA games and applies the explicit three-batter rule', () => {
  const context = { year: 2026, homeId: 'mlb-sea', awayId: 'mlb-sd' };
  expect(gameRules({ ...context, phase: 'regular' })).toMatchObject({ maxInnings: null, designatedHitter: true, ghostFrom: 10, ghostBase: 2, threeBatterMinimum: true });
  expect(gameRules({ ...context, phase: 'farm', regulationInnings: 7 }).ghostFrom).toBe(8);
  expect(gameRules({ ...context, phase: 'postseason' }).ghostFrom).toBeUndefined();
  expect(mlbGameRules({ ...context, phase: 'regular' }).ties).toBe(false);
});

it('selects the approved operating plan independently from company type without spending an unresolved entry fee', () => {
  expect(budgetFor(settings)).toMatchObject({ fund: 70_000, payrollBudget: 125_000, entryFee: 2_200_000 });
  expect(budgetFor({ ...settings, financePlan: 'lean', parentType: 'conglomerate' })).toMatchObject({ fund: 40_000, payrollBudget: 75_000 });
  expect(budgetFor({ ...settings, financePlan: 'investment' })).toMatchObject({ fund: 100_000, payrollBudget: 175_000 });
  expect(baseSupport('citizen', 'investment')).toBe(50_000);
  const state = { user: null } as LeagueState;
  const before = structuredClone(state);
  expect(() => foundClub(state, settings)).toThrow('funding decision is pending');
  expect(state).toEqual(before);
});

it('persists the city-derived leagues and does not select Asian-only national events for the USA', () => {
  const assigned = foundingAssignments({ ...settings, cityId: 'nashville' }, 'new', 'rival', { seed: 'assembly', firstTeamYear: 2027 })!;
  expect(assigned.leagues.new).toBe('nl'); expect(assigned.expansion!.companion.cityId).toBe('portland');
  expect(Object.keys(assigned.divisions!)).toHaveLength(32);
  expect(eventsIn(2026).map(event => event.kind)).not.toContain('asianGames');
  expect(eventsIn(2026).find(event => event.kind === 'wbc')?.squad).toBe(30);
  expect(eventsIn(2026).find(event => event.kind === 'wbc')?.finish).toBeNull();
});

it('keeps the unverified production MLB profile out of the default build registry', () => {
  restore();
  restore = () => undefined;
  expect(availableLeagues()).not.toContain('mlb');
});
