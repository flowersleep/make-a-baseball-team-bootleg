import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import type { LeagueState } from '../src/league/state';
import type { FaMarket } from '../src/league/fa';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { offseasonSteps, OFFSEASON_STEPS } from '../src/league/offseason';
import { advanceProfileMarketRound, initializeProfileOffseason, prepareProfileOffseasonStep, profileMarketRoundBeforeBoundary } from '../src/league/profile-offseason';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

function state(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.offseason = { year: 2026, step: 0, draft: null, done: [], released: [] };
  s.profileCalendar = { year: 2026, date: '2026-11-01', closedThrough: '2026-10-31', completed: ['draft:2026'] };
  return s;
}

it('opens FA relative to the completed championship and keeps draft/reserve/active-draft stages distinct', () => {
  const s = state();
  s.postseason = [{ games: [{ date: '2026-10-31' }] }] as unknown as LeagueState['postseason'];
  initializeProfileOffseason(s);
  expect(s.profileCalendar!.seriesEndedOn).toBe('2026-10-31');
  expect(s.profileCalendar!.freeAgency).toEqual({ declarationOpensOn: '2026-11-01', declarationDeadline: '2026-11-11', publishedOn: '2026-11-12', negotiationsOpenOn: '2026-11-13' });
  const steps = offseasonSteps(s);
  expect(steps.indexOf('draft')).toBeLessThan(steps.indexOf('freeAgency'));
  expect(steps.indexOf('retentionPlan')).toBeLessThan(steps.indexOf('retention'));
  expect(steps.indexOf('rookieContracts')).toBeLessThan(steps.indexOf('faFinish'));
  expect(steps.indexOf('secondDraft')).toBeLessThan(steps.indexOf('faFinish'));
});

it('pauses FA before registration events and resumes the same round afterwards without date reversal', () => {
  const s = state();
  const market = { year: 2026, openedOn: '2026-11-10', round: 6 } as FaMarket; // day20 = November30
  expect(profileMarketRoundBeforeBoundary(s, market, 'freeAgency')).toBe(false);
  expect(advanceProfileMarketRound(s, market, 'freeAgency')).toBe(false);
  expect(s.profileCalendar!.date).toBe('2026-11-01');
  prepareProfileOffseasonStep(s, 'retentionPlan');
  expect(s.profileCalendar!.date).toBe('2026-11-30');
  expect(advanceProfileMarketRound(s, market, 'faBeforeRegistration')).toBe(true);
  market.round = 7; // day25 = December5
  expect(advanceProfileMarketRound(s, market, 'faBeforeRegistration')).toBe(false);
  prepareProfileOffseasonStep(s, 'retention');
  expect(s.profileCalendar!.date).toBe('2026-12-02');
  expect(advanceProfileMarketRound(s, market, 'faBeforeActiveDraft')).toBe(true);
  expect(s.profileCalendar!.date).toBe('2026-12-05');
  market.round = 8; // day30 = December10
  expect(advanceProfileMarketRound(s, market, 'faBeforeActiveDraft')).toBe(false);
  prepareProfileOffseasonStep(s, 'secondDraft');
  expect(s.profileCalendar!.date).toBe('2026-12-09');
  expect(advanceProfileMarketRound(s, market, 'faFinish')).toBe(true);
  expect(s.profileCalendar!.date).toBe('2026-12-10');
});

it('leaves the KBO step list and optional calendar completely unchanged', () => {
  const s = state(); setEra(null); delete s.profileCalendar;
  expect(offseasonSteps(s)).toBe(OFFSEASON_STEPS);
  initializeProfileOffseason(s); prepareProfileOffseasonStep(s, 'draft');
  expect(s).not.toHaveProperty('profileCalendar');
});
