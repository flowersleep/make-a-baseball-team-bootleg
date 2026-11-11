import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { autoDecision, foundClub, resolveDecision } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { pendingRookiePlaces } from '../src/league/profile-organization';
import { registeredIds } from '../src/league/state';
import { FA } from '../src/league/tuning';
import type { LeagueState } from '../src/league/state';
import { faDate, profileFaSigningProblem, signTalk, type FaMarket } from '../src/league/fa';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { advanceOffseason, offseasonSteps, OFFSEASON_STEPS } from '../src/league/offseason';
import { advanceProfileMarketRound, initializeProfileOffseason, prepareProfileOffseasonStep, profileMarketRoundBeforeBoundary, PROFILE_OFFSEASON_STEPS, migrateProfileOffseasonStep } from '../src/league/profile-offseason';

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


/** Actual public decisions with the early 2024 championship date that exposed the reversal. */
function earlyState(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.year = 2024; s.era = -2; setEra(s);
  foundClub(s, { name: 'Early Comets', short: 'EC', color: '#6255a4', cityId: NPB_CITIES[0]!.id,
    parentType: 'midsize', parentName: 'Test', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null,
    profileAssignment: { league: 'central', farmGroup: 'east' } });
  s.phase = 'offseason'; s.pending = null;
  s.offseason = { year: 2024, step: 0, draft: null, done: [], released: [] };
  s.profileCalendar = { year: 2024, date: '2024-10-07', closedThrough: '2024-10-07', completed: [] };
  s.postseason = [{ games: [{ date: '2024-10-07' }] }] as unknown as LeagueState['postseason'];
  s.user!.fund = 1_000_000; s.user!.payrollBudget = 1_000_000;
  for (const team of ['npb-c01', 'npb-c04']) {
    const p = s.players[s.rosters[team]!.active[0]!]!;
    p.proSince = 2008; p.origin.entryCategory = 'highSchool'; p.scouting.current = 60; p.service.creditedSeasons = 8;
    p.contract = { teamId: team, kind: 'standard', signedIn: 2023, signingBonus: 0, salaries: [{ season: 2024, amount: 1_000 }] };
    p.career = [{ year: 2024, teamId: team, age: 25, days: 145, bat: null, pit: null, war: 2 }];
  }
  const cpu = 'npb-c03', sample = s.players[s.rosters[cpu]!.active[0]!]!;
  while (registeredIds(s, cpu).length < 69) {
    const p = structuredClone(sample); p.id = `cpu-depth-${registeredIds(s, cpu).length}`;
    p.contract = { teamId: cpu, kind: 'standard', signedIn: 2023, signingBonus: 0, salaries: [{ season: 2025, amount: 420 }] };
    s.players[p.id] = p; s.rosters[cpu]!.futures.push(p.id);
  }
  initializeProfileOffseason(s);
  s.offseason.step = offseasonSteps(s).indexOf('freeAgency');
  return s;
}

const pendingKind = (state: LeagueState) => state.pending?.kind;

function finishDraftToRound(s: LeagueState): void {
  setEra(s);
  for (let guard = 0; guard < 120 && pendingKind(s) !== 'faRound'; guard++) {
    if (s.pending) {
      const input = autoDecision(s);
      expect(input).not.toBeNull(); resolveDecision(s, input!);
    } else advanceOffseason(s);
  }
  expect(pendingKind(s)).toBe('faRound');
}

it('runs an early FA round before the fixed draft, settles compensation first, then resumes the same market on draft day', () => {
  const s = earlyState();
  expect(s.profileCalendar!.freeAgency).toMatchObject({ declarationOpensOn: '2024-10-08', negotiationsOpenOn: '2024-10-19' });
  const steps = offseasonSteps(s);
  expect(steps.indexOf('freeAgency')).toBeLessThan(steps.indexOf('draft'));
  expect(steps.indexOf('draft')).toBeLessThan(steps.indexOf('faAfterDraft'));
  expect(advanceOffseason(s)).toBe('waiting');
  expect(s.pending).toMatchObject({ kind: 'faRound', round: 0, date: '2024-10-19' });
  expect(s.profileCalendar!.date).toBe('2024-10-19');
  const market = s.offseason!.fa!, first = Object.values(market.talks).find((talk) => talk.from === 'npb-c01')!;
  const other = Object.values(market.talks).find((talk) => talk.from === 'npb-c04')!;
  expect(first.profileDeclaration!.declaredOn).toBe('2024-10-08');
  expect(s.profileDraftRights ?? {}).toEqual({});
  const offer = { years: 1, annual: 1_000, bonus: 0, options: 0 };
  expect(profileFaSigningProblem(s, market, other, 'npb-c03', offer, 2025)).toBeNull();
  // Exact eligibility/cash and compensation paths, not a newly invented acceptance model.
  first.grade = 'A'; delete first.free;
  signTalk(s, market, first, s.user!.teamId, offer, 0, 2025);
  expect(first.signed?.day).toBe(0); expect(faDate(market, first.signed!.day)).toBe('2024-10-19');
  expect(s.offseason!.faQueue).toHaveLength(1);
  s.pending = null; advanceOffseason(s);
  expect(pendingKind(s)).toBe('faProtect');
  expect(s.profileCalendar!.date).toBe('2024-10-19');
  const beforeFund = s.user!.fund;
  resolveDecision(s, autoDecision(s)!);
  expect(s.offseason!.faQueue ?? []).toHaveLength(0);
  expect(s.user!.fund).toBe(beforeFund - 800);
  expect(pendingKind(s)).toBe('faRound');
  // Leave the other candidate unsigned, so the same offer can be checked against post-draft reservations.
  for (const talk of Object.values(market.talks)) { talk.interest = {}; talk.offers = {}; }
  resolveDecision(s, { kind: 'faRound', offers: {}, run: 'round' });
  expect(s.profileCalendar!.date).toBe('2024-10-22');
  expect(pendingKind(s)).toBe('draftPick');
  expect(market.round).toBe(1); // day 3 (10/22) has not yet negotiated.
  expect(offseasonSteps(s)).toEqual(steps); // No cursor changes when the calendar draft is opened.
  const resumed = JSON.parse(JSON.stringify(s)) as LeagueState;
  finishDraftToRound(s); finishDraftToRound(resumed);
  expect(JSON.stringify(resumed)).toBe(JSON.stringify(s));
  expect(s.pending).toMatchObject({ kind: 'faRound', round: 1, date: '2024-10-22' });
  expect(s.offseason!.fa).toBe(market);
  expect(market.openedOn).toBe('2024-10-19');
  expect(faDate(market, FA.rounds.at(-1)!)).toBe('2025-01-11');
  expect(Object.values(s.profileDraftRights!).every((right) => right.selectedOn === '2024-10-22')).toBe(true);
  expect(pendingRookiePlaces(s, 'npb-c03', 2024)).toBeGreaterThan(0);
  expect(profileFaSigningProblem(s, market, other, 'npb-c03', offer, 2025)).not.toBeNull();
  // Draft rights remain uncontracted until the approved winter contract event.
  expect(Object.values(s.profileDraftRights!).filter((right) => right.state === 'signed')).toHaveLength(0);
}, 60_000);

it('maps old numeric stages by meaning and refuses to invent past negotiations or late declarations', () => {
  const s = earlyState(), o = s.offseason!;
  o.step = PROFILE_OFFSEASON_STEPS.indexOf('draft');
  expect(migrateProfileOffseasonStep(s)).toEqual({ step: offseasonSteps(s).indexOf('freeAgency') });
  o.step = PROFILE_OFFSEASON_STEPS.indexOf('freeAgency');
  s.profileCalendar!.date = '2024-10-19';
  o.fa = { year: 2024, openedOn: '2024-10-19', round: 0 } as FaMarket;
  expect(migrateProfileOffseasonStep(s)).toEqual({ step: offseasonSteps(s).indexOf('faAfterDraft') });
  s.profileCalendar!.date = '2024-10-22';
  expect(migrateProfileOffseasonStep(s)).toEqual({ problem: 'market-round-already-overtaken' });
  o.fa.round = 1;
  expect(migrateProfileOffseasonStep(s)).toEqual({ step: offseasonSteps(s).indexOf('faAfterDraft') });
  delete o.fa; s.profileCalendar!.date = '2024-10-18';
  expect(migrateProfileOffseasonStep(s)).toEqual({ problem: 'declaration-window-already-overtaken' });
  o.faDone = true; o.step = PROFILE_OFFSEASON_STEPS.indexOf('retention');
  expect(migrateProfileOffseasonStep(s)).toEqual({ step: offseasonSteps(s).indexOf('retention') });
  o.step = PROFILE_OFFSEASON_STEPS.length;
  expect(migrateProfileOffseasonStep(s)).toEqual({ step: offseasonSteps(s).length });
});

it('opens a declaration period before the draft even when its first negotiation round falls after the draft', () => {
  const s = earlyState();
  s.postseason = [{ games: [{ date: '2024-10-17' }] }] as unknown as LeagueState['postseason'];
  s.profileCalendar = { year: 2024, date: '2024-10-17', closedThrough: '2024-10-17', completed: [] };
  initializeProfileOffseason(s);
  const dates = s.profileCalendar.freeAgency!;
  expect(dates.declarationOpensOn).toBe('2024-10-18');
  expect(dates.negotiationsOpenOn > '2024-10-22').toBe(true);
  s.offseason!.step = offseasonSteps(s).indexOf('freeAgency');
  advanceOffseason(s);
  expect(s.pending?.kind).toBe('draftPick');
  expect(s.profileCalendar.date).toBe('2024-10-22');
  expect(s.offseason!.fa).toMatchObject({ openedOn: dates.negotiationsOpenOn, round: 0 });
  expect(Object.values(s.offseason!.fa!.talks).every((talk) => talk.profileDeclaration?.declaredOn === '2024-10-18')).toBe(true);
});
