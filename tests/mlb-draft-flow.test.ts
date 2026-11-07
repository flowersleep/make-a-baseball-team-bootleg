import { afterEach, beforeEach, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState, SeasonSummary, SeriesResult } from '../src/league/state';
import { mlbProfileDraftSlots, prepareMlbDraftPlan, runMlbDraft, mlbDraftEligible, updateMlbUnsignedAcademics } from '../src/league/profile-mlb-draft';
import { makePick, openDraft, submitDraftPick } from '../src/league/offseason';
import { runProfileCalendarEvents } from '../src/league/profile-calendar-events';
import { draftRightSigningProblem, expireDraftRights, signDraftRight } from '../src/league/profile-draft-rights';
import { autoAnnual, checkAnnual, resolveAnnual, rookieBonusDecision } from '../src/league/userclub';
import { advanceProfileMarketRound, initializeProfileOffseason, prepareProfileOffseasonStep, profileOffseasonSteps } from '../src/league/profile-offseason';
import type { FaMarket } from '../src/league/fa';
import { createMlbDraftPayrollCache } from '../src/league/profile-mlb-draft-rights';
import { createProfileCashRuntime } from '../src/league/profile-cash-runtime';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });

/** Synthetic administrative fixture: no season-performance claim or generated match result. */
function fixture(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.seed = 'mlb-sequential-flow'; s.league = 'mlb'; s.leagueVersion = MLB_PROFILE.version;
  s.phase = 'regular'; s.teams = MLB_PROFILE.clubs(); s.players = {};
  s.rosters = Object.fromEntries(s.teams.map((team) => [team.id, { active: [], futures: [], third: [] }]));
  s.majorRoster = { reserve: Object.fromEntries(s.teams.map((team) => [team.id, []])) };
  s.profileCalendar = { year: 2026, date: '2026-07-11', completed: [] };
  const ids = s.teams.map((team) => team.id), ps = ids.slice(-12), series: SeriesResult[] = [];
  const add = (round: SeriesResult['round'], high: string, low: string) => series.push({ round, high, low, highWins: 4, lowWins: 0, winner: high, games: [] });
  add('wildcard', ps[2]!, ps[5]!); add('wildcard', ps[3]!, ps[4]!);
  add('wildcard', ps[8]!, ps[11]!); add('wildcard', ps[9]!, ps[10]!);
  add('semipo', ps[0]!, ps[3]!); add('semipo', ps[1]!, ps[2]!);
  add('semipo', ps[6]!, ps[9]!); add('semipo', ps[7]!, ps[8]!);
  add('po', ps[0]!, ps[1]!); add('po', ps[6]!, ps[7]!); add('ks', ps[0]!, ps[6]!);
  s.history = [{ year: 2025, table: ids.map((teamId, i) => ({ teamId, w: 50 + i, l: 112 - i, t: 0, pct: (50 + i) / 162, gb: 0, rs: 0, ra: 0, rank: 30 - i })), series, champion: ps[0], totals: { bat: {}, pit: {}, games: 2430 } } as SeasonSummary];
  return s;
}

function userClub(teamId: string, firstTeamYear = 2026): NonNullable<LeagueState['user']> {
  return { teamId, fund: 100_000, payrollBudget: 125_000, ledger: [], firstTeamYear,
    settings: { name: 'Test', short: 'Test', color: '#112233', cityId: 'mlb-portland', parentType: 'midsize', parentName: 'Test',
      stadium: 'existing', promotion: 'immediate', difficulty: 'easy', scenario: null } };
}

it('persists a prior-season lottery once and does not replace it with July standings or a reroll after load', () => {
  const s = fixture(), plan = prepareMlbDraftPlan(s, 2026), bytes = JSON.stringify(plan);
  expect(plan.sourceSeason).toBe(2025); expect(plan.picks).toHaveLength(600);
  expect(plan.lottery.entries).toHaveLength(18);
  const loaded = JSON.parse(JSON.stringify(s)) as LeagueState;
  loaded.scores = [{ id: 'unrelated', date: '2026-07-10', home: s.teams[0]!.id, away: s.teams[1]!.id, hs: 99, as: 0 }];
  expect(JSON.stringify(prepareMlbDraftPlan(loaded, 2026))).toBe(bytes);
  expect(prepareMlbDraftPlan(s, 2026)).toBe(plan);
  expect(() => openDraft(s, 2026, mlbProfileDraftSlots(s, 2026).slice(1))).toThrow(/saved lottery/);
  expect(Object.keys(s.players)).toHaveLength(0);
});

it('runs July 11 and 12 on the common calendar, preserves unsigned prospects, and contracts without adding forty-man places', () => {
  const s = fixture();
  expect(runProfileCalendarEvents(s, '2026-07-11')).toBe(true);
  const d = s.profileCalendar!.draft!;
  expect(d.sequential!.supply.newEligible).toBeGreaterThanOrEqual(900);
  expect(d.next).toBe(120); expect(d.slots[d.next]!.scheduledOn).toBe('2026-07-12');
  expect(s.profileCalendar!.completed).not.toContain('draft:2026');
  const firstDay = Object.values(s.profileDraftRights!);
  expect(firstDay).toHaveLength(120);
  expect(firstDay.every((right) => right.selectedOn === '2026-07-11')).toBe(true);
  const snapshot = JSON.parse(JSON.stringify(s)) as LeagueState;
  snapshot.profileCalendar!.date = '2026-07-12';
  expect(runProfileCalendarEvents(snapshot, '2026-07-12')).toBe(true);
  expect(snapshot.profileCalendar!.draft!.next).toBe(600);
  expect(snapshot.profileCalendar!.draft!.sequential!.phase).toBe('done');
  expect(snapshot.profileCalendar!.completed.filter((key) => key === 'draft:2026')).toHaveLength(1);
  const rights = Object.values(snapshot.profileDraftRights!);
  expect(rights).toHaveLength(600);
  expect(rights.filter((right) => right.selectedOn === '2026-07-12')).toHaveLength(480);
  const signed = rights.filter((right) => right.state === 'signed');
  expect(signed.length).toBeGreaterThan(0);
  for (const right of signed) {
    const p = snapshot.players[right.id]!;
    expect(p.contract!.major).toMatchObject({ kind: 'minor', signedOn: right.signedOn });
    expect(p.proSince).toBe(2026); expect(p.service.creditedSeasons).toBe(0);
    expect(snapshot.rosters[right.teamId]!.third).toContain(p.id);
    expect(snapshot.majorRoster!.reserve[right.teamId]).not.toContain(p.id);
  }
  expect(snapshot.profileCalendar!.draft!.pool.length).toBeGreaterThan(0);
  expect(snapshot.profileCalendar!.draft!.pool.every((id) => snapshot.players[id]?.status === 'amateur')).toBe(true);
  const before = JSON.stringify(snapshot);
  expect(runProfileCalendarEvents(snapshot, '2026-07-12')).toBe(true);
  expect(JSON.stringify(snapshot)).toBe(before);
});

it('keeps manual selection and the original automatic bonus-response route on current-year minor contracts', () => {
  const s = fixture(), slots = mlbProfileDraftSlots(s, 2026), d = openDraft(s, 2026, slots);
  const teamId = slots[0]!.teamId;
  s.user = userClub(teamId);
  s.profileCalendar!.draft = d;
  const eligible = mlbDraftEligible(s, d), p = s.players[eligible[0]!]!;
  submitDraftPick(s, d, p);
  expect(d.next).toBe(1); expect(p.teamId).toBeNull(); expect(p.contract).toBeNull();
  const decision = rookieBonusDecision(s, d)!;
  expect(decision.kind).toBe('rookieBonus');
  const input = autoAnnual(s, decision)!;
  expect(checkAnnual(s, decision, input)).toBeNull();
  const counter = resolveAnnual(s, decision, input);
  if (counter) resolveAnnual(s, counter, autoAnnual(s, counter)!);
  const right = s.profileDraftRights![p.id]!;
  expect(right.state === 'signed' || !!right.refusedOn).toBe(true);
  if (right.state === 'signed') {
    expect(p.contract!.salaries[0]!.season).toBe(2026);
    expect(p.contract!.major!.signedOn).toBe('2026-07-11');
    expect(s.user!.ledger).toHaveLength(1);
    const after = JSON.stringify(s);
    expect(signDraftRight(s, right, '2026-07-11')).toBe(false);
    expect(JSON.stringify(s)).toBe(after);
  }
});

it('keeps a shared signing batch identical to independent payroll forecasts after successive admissions', () => {
  const source = fixture(), draft = openDraft(source, 2026, mlbProfileDraftSlots(source, 2026));
  for (let count = 0; count < 65; count++) {
    const id = mlbDraftEligible(source, draft)[0]!;
    makePick(source, draft, source.players[id]!);
    const right = source.profileDraftRights![id]!;
    right.agreedBonus = right.bonus;
  }
  const plain = structuredClone(source), batched = structuredClone(source);
  const forecasts = createMlbDraftPayrollCache();
  for (const id of Object.keys(source.profileDraftRights!)) {
    const expected = signDraftRight(plain, plain.profileDraftRights![id]!, '2026-07-11');
    expect(signDraftRight(batched, batched.profileDraftRights![id]!, '2026-07-11', forecasts)).toBe(expected);
  }
  expect(Object.values(batched.profileDraftRights!).filter(right => right.state === 'signed')).toHaveLength(65);
  expect(JSON.stringify(batched)).toBe(JSON.stringify(plain));
});

it('rechecks remaining cash after each successful signing within one batch', () => {
  const source = fixture(), date = '2026-07-11';
  const cash = (bonusFor: (club: string) => number) => createProfileCashRuntime('signing-batch', date,
    source.teams.map(({ id }) => ({ id: `opening:${id}`, clubId: id, openedOn: date,
      amountCents: Math.round(bonusFor(id) * 100_000) + 100,
      source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'test' } as const })));
  source.profileCash = cash(() => 100_000);
  const draft = openDraft(source, 2026, mlbProfileDraftSlots(source, 2026));
  for (let count = 0; count < 65; count++) {
    const id = mlbDraftEligible(source, draft)[0]!;
    makePick(source, draft, source.players[id]!);
    const right = source.profileDraftRights![id]!;
    right.agreedBonus = right.bonus;
  }
  const rights = Object.values(source.profileDraftRights!);
  source.profileCash = cash(club => rights.find(right => right.teamId === club)!.bonus);
  const plain = structuredClone(source), batched = structuredClone(source), forecasts = createMlbDraftPayrollCache();
  for (const right of rights) {
    const expected = signDraftRight(plain, plain.profileDraftRights![right.id]!, date);
    expect(signDraftRight(batched, batched.profileDraftRights![right.id]!, date, forecasts)).toBe(expected);
  }
  expect(Object.values(batched.profileDraftRights!).filter(right => right.state === 'signed')).toHaveLength(30);
  expect(Object.values(batched.profileCash!.cash.clubs).every(club => club.balanceCents === 100)).toBe(true);
  expect(JSON.stringify(batched)).toBe(JSON.stringify(plain));
});

it('does not mutate a returning amateur when later candidate generation fails', () => {
  const s = fixture(), slots = mlbProfileDraftSlots(s, 2026);
  openDraft(s, 2026, slots);
  const row = Object.values(s.profileAmateurs!.prospects).find(row => row.academic?.initialYearsRemaining)!;
  row.createdYear = 2025;
  row.academic!.createdYear = 2025;
  row.academic!.intendsCollege = true;
  row.academic!.enrollment = null;
  const before = JSON.stringify(s);
  // Reopening the same supply collides only after the returning-player enrollment pass.
  expect(() => openDraft(s, 2026, slots)).toThrow('Duplicate MLB prospect generation');
  expect(JSON.stringify(s)).toBe(before);
  expect(row.academic!.enrollment).toBeNull();
});

it('refuses a late unprocessed round without cursor mutation instead of backdating it', () => {
  const s = fixture(), d = openDraft(s, 2026, mlbProfileDraftSlots(s, 2026));
  s.profileCalendar!.date = '2026-07-12';
  const before = JSON.stringify(s), next = d.next;
  expect(() => runMlbDraft(s, d, { choose: () => null, commit: () => { throw new Error('unexpected'); }, bonuses: () => null })).toThrow(/overtaken/);
  expect(d.next).toBe(next); expect(JSON.stringify(s)).toBe(before);
});

it('applies July rights deadlines and preserves rejected/expired candidates for future academic reassessment', () => {
  const s = fixture(), d = openDraft(s, 2026, mlbProfileDraftSlots(s, 2026));
  const id = mlbDraftEligible(s, d).find((id) => s.profileAmateurs!.prospects[id]!.academic!.initialYearsRemaining > 0)!;
  makePick(s, d, s.players[id]!);
  const right = s.profileDraftRights![id]!;
  expect(right.expiresOn).toBe('2026-07-27');
  right.agreedBonus = right.bonus;
  expect(draftRightSigningProblem(s, right, '2026-07-10')).toBe('rights');
  expect(draftRightSigningProblem(s, right, '2026-07-28')).toBe('rights');
  expireDraftRights(s, '2026-07-28');
  expect(right.state).toBe('expired'); expect(s.players[id]!.status).toBe('amateur');
  const record = s.profileAmateurs!.prospects[id]!, original = structuredClone(s.players[id]!.hidden);
  record.academic!.intendsCollege = true;
  updateMlbUnsignedAcademics(s, '2026-08-31');
  expect(record.academic!.enrollment).toBeNull();
  const reloaded = structuredClone(s);
  updateMlbUnsignedAcademics(s, '2026-09-01');
  updateMlbUnsignedAcademics(reloaded, '2026-09-01');
  expect(record.academic!.enrollment).toEqual({ date: '2026-09-01', basis: 'Q-rem-Sept1' });
  expect(s.players[id]!.hidden).toEqual(original);
  expect(JSON.stringify(s)).toBe(JSON.stringify(reloaded));
  const newCohort = structuredClone(s.profileAmateurs!.prospects);
  newCohort[id]!.academic!.enrollment = null;
  s.profileAmateurs!.prospects = newCohort;
  updateMlbUnsignedAcademics(s, '2026-09-02');
  expect(newCohort[id]!.academic!.enrollment).toEqual({ date: '2026-09-01', basis: 'Q-rem-Sept1' });
});

it('records only lottery history during H1 simulated years and nothing in the fast-history years', () => {
  const s = fixture();
  s.profileHistory = { kind: 'simulated', throughYear: 2026 };
  expect(runProfileCalendarEvents(s, '2026-07-11')).toBe(true);
  expect(s.profileMlbDraftPlans![2026]!.sourceSeason).toBe(2025);
  expect(s.profileCalendar!.draft).toBeUndefined(); expect(s.profileDraftRights).toBeUndefined();
  expect(Object.keys(s.players)).toHaveLength(0);
  const fast = fixture(); fast.profileHistory = { kind: 'fast', throughYear: 2026 };
  expect(runProfileCalendarEvents(fast, '2026-07-11')).toBe(true);
  expect(fast.profileMlbDraftPlans).toBeUndefined(); expect(Object.keys(fast.players)).toHaveLength(0);
});

it('keeps expansion priority after the six lottery selections in R1 and first in rounds 2–20 until a completed major season exists', () => {
  const s = fixture();
  const user = { ...s.teams[0]!, id: 'expansion-user', founded: 2026 }, cpu = { ...s.teams[1]!, id: 'expansion-cpu', founded: 2026 };
  s.teams.push(user, cpu);
  s.rosters[user.id] = { active: [], futures: [], third: [] }; s.rosters[cpu.id] = { active: [], futures: [], third: [] };
  s.user = userClub(user.id, 2027);
  s.twelve = { teamId: cpu.id } as LeagueState['twelve'];
  const plan = prepareMlbDraftPlan(s, 2026);
  expect(plan.picks).toHaveLength(640);
  expect(plan.picks.slice(6, 8).map((pick) => pick.teamId)).toEqual([user.id, cpu.id]);
  for (let round = 2; round <= 20; round++) expect(plan.picks.filter((pick) => pick.round === round).slice(0, 2).map((pick) => pick.teamId)).toEqual([user.id, cpu.id]);
  expect(plan.lottery.entries).toHaveLength(18);
});

it('keeps accepted rights unsigned at the full organization cap, without claiming a forty-man place or spending cash', () => {
  const s = fixture(), d = openDraft(s, 2026, mlbProfileDraftSlots(s, 2026));
  const id = mlbDraftEligible(s, d)[0]!; makePick(s, d, s.players[id]!);
  const right = s.profileDraftRights![id]!; right.agreedBonus = right.bonus;
  // The admission check must stop at the organization cap before requesting payroll data.
  s.rosters[right.teamId]!.third = Array.from({ length: 175 }, (_, i) => `owned-${i}`);
  const before = JSON.stringify(s);
  expect(draftRightSigningProblem(s, right, '2026-07-11')).toBe('roster');
  expect(signDraftRight(s, right, '2026-07-11')).toBe(false);
  expect(JSON.stringify(s)).toBe(before);
  expect(s.majorRoster!.reserve[right.teamId]).toEqual([]);
});

it('interrupts one winter market before November protection and Rule 5, preserving its next round through save/load', () => {
  const s = fixture();
  s.phase = 'offseason'; s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  s.postseason = [{ round: 'ks', games: [{ date: '2026-10-31' }] }] as unknown as LeagueState['postseason'];
  s.profileCalendar = { year: 2026, date: '2026-11-01', completed: ['draft:2026'] };
  initializeProfileOffseason(s);
  expect(s.profileCalendar.sequentialFreeAgency).toMatchObject({ negotiationsOpenOn: '2026-11-06', dailyFrom: '2027-01-30' });
  expect(profileOffseasonSteps(s)).not.toContain('draft');
  const market = { year: 2026, openedOn: '2026-11-06', round: 4 } as FaMarket; // 12 days = 11/18
  expect(advanceProfileMarketRound(s, market, 'freeAgency')).toBe(false);
  prepareProfileOffseasonStep(s, 'special');
  expect(s.profileCalendar.date).toBe('2026-11-18');
  expect(advanceProfileMarketRound(s, market, 'faBeforeActiveDraft')).toBe(true);
  market.round = 9; // 37 days = 12/13, after Rule 5 12/9.
  expect(advanceProfileMarketRound(s, market, 'faBeforeActiveDraft')).toBe(false);
  prepareProfileOffseasonStep(s, 'secondDraft');
  const loaded = JSON.parse(JSON.stringify(s)) as LeagueState;
  expect(advanceProfileMarketRound(s, market, 'faFinish')).toBe(true);
  expect(advanceProfileMarketRound(loaded, structuredClone(market), 'faFinish')).toBe(true);
  expect(JSON.stringify(loaded)).toBe(JSON.stringify(s));
  expect(s.profileCalendar.date).toBe('2026-12-13');
  expect(market.round).toBe(9);
});
