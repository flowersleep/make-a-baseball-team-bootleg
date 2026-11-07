import { afterEach, beforeEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { setLocale } from '../src/i18n';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { MLB_MAJOR_ROSTER, MLB_RULES, mlbRulesOfYear } from '../src/rules/profiles/mlb-rules';
import { registerProfileForTest } from '../src/rules/profile';
import { isPitcher } from '../src/league/players';
import { createMajorOwnershipIndex } from '../src/league/profile-major-ownership';
import { withMajorOwnershipScope } from '../src/league/profile-ownership-scope';
import { movePlayer } from '../src/league/market';
import { chooseActive, firstTeamSize } from '../src/league/manager';
import { canMove } from '../src/league/entry';
import { checkEntry, chooseEntry, entryCandidates, openEntries, suggestedEntry } from '../src/league/postentry';
import { createProfileContractTerm } from '../src/league/profile-contract-term';
import { loadSave } from './helpers';
import type { LeagueState } from '../src/league/state';
import { registeredIds } from '../src/league/state';
import { addMajorReserve, filterMajorActive, initializeMajorReserve, majorActiveProblem, majorOrganizationIds, majorRegistrationAvailable, majorReserveIds, majorReserveProblem, majorRosterLimits, majorRosterProblemText, selectMajorActive } from '../src/league/profile-major-roster';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

let restore: () => void;
beforeEach(() => {
  restore = registerProfileForTest({ ...NPB_PROFILE, id: 'mlb', rules: MLB_RULES, rulesOfYear: mlbRulesOfYear, registration: undefined, majorRoster: MLB_MAJOR_ROSTER });
  setEra({ league: 'mlb' });
});
afterEach(() => { setLocale('ko'); setEra(null); restore(); });

function fixture(count = 175): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.phase = 'regular'; s.year = 2026;
  const sample = Object.values(s.players)[0]!;
  const teamId = s.teams[0]!.id;
  s.players = {}; s.teams = s.teams.slice(0, 2);
  s.rosters = Object.fromEntries(s.teams.map(t => [t.id, { active: [], futures: [], third: [] }]));
  for (let i = 0; i < count; i++) {
    const p = structuredClone(sample), pitcher = i < 80;
    p.id = `mlb-roster-${String(i).padStart(3, '0')}`;
    p.teamId = teamId; p.status = 'active'; p.role = pitcher ? i % 2 ? 'SP' : 'RP' : 'IF';
    p.position = pitcher ? null : (['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const)[i % 8]!;
    p.twoWay = false;
    p.origin = { ...p.origin, kind: i % 2 ? 'foreign' : 'draftClass' };
    const grade = pitcher ? 70 : 50; // Strong arms must not crowd every future September hitter out of 40.
    const tools = { contact: grade, power: grade, eye: grade, speed: grade, defense: grade, stuff: grade, command: grade, breaking: grade, stamina: grade };
    p.scouting.tools = { ...tools }; p.scouting.futureTools = { ...tools }; p.scouting.current = grade; p.scouting.futureValue = grade;
    p.contract = { teamId, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 780 }] };
    s.players[p.id] = p;
    s.rosters[teamId]!.third.push(p.id);
  }
  return s;
}

it('keeps 175 owned contracts separate from 40 reserve members and initializes without replacing later choices', () => {
  const s = fixture(), home = s.teams[0]!.id;
  expect(registeredIds(s, home)).toHaveLength(175);
  expect(majorOrganizationIds(s, home)).toHaveLength(175);
  const reserve = initializeMajorReserve(s, home, '2026-04-01')!;
  expect(reserve).toHaveLength(40);
  expect(reserve.filter(id => !isPitcher(s.players[id]!))).toHaveLength(20);
  expect(reserve.filter(id => isPitcher(s.players[id]!))).toHaveLength(20);
  expect(reserve.slice(0, 26)).toEqual(selectMajorActive(s, home, '2026-04-01'));
  const before = structuredClone(s.majorRoster);
  s.players[reserve[0]!]!.scouting.current = 20;
  expect(initializeMajorReserve(s, home, '2026-04-02')).toEqual(reserve);
  expect(s.majorRoster).toEqual(before);
});

it('selects 26/13 and September 28/14, then restores postseason limits without nationality restrictions', () => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  const regular = selectMajorActive(s, home, '2026-08-31')!;
  expect(regular).toHaveLength(26);
  expect(regular.filter(id => isPitcher(s.players[id]!))).toHaveLength(13);
  expect(majorActiveProblem(s, home, regular, '2026-08-31', true)).toBeNull();
  const september = selectMajorActive(s, home, '2026-09-01')!;
  expect(september).toHaveLength(28);
  expect(september.filter(id => isPitcher(s.players[id]!))).toHaveLength(14);
  expect(majorActiveProblem(s, home, september, '2026-09-01', true)).toBeNull();
  expect(majorActiveProblem(s, home, regular, '2026-09-01', true)?.kind).toBe('incomplete');
  s.phase = 'postseason';
  expect(majorRosterLimits(s, '2026-10-03')).toMatchObject({ active: 26, pitchers: 13 });
  expect(majorActiveProblem(s, home, september, '2026-10-03')?.kind).toBe('active');
});

it.each([{ crossRole: false, recent: false }, { crossRole: true, recent: false }, { crossRole: false, recent: true }])('registers a pre-series injury replacement without rewriting its contract (%j)', ({ crossRole, recent }) => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  const entry = selectMajorActive(s, home, '2026-08-31')!;
  s.majorRoster!.reserve[home] = [...entry]; s.rosters[home]!.active = [...entry];
  s.phase = 'postseason'; s.user = { ...loadSave('2.0.76').user!, teamId: s.teams[1]!.id };
  const hurt = entry.find(id => isPitcher(s.players[id]!) === crossRole)!;
  if (crossRole) {
    // A manager's disciplinary decision still stands. A different eligible
    // pitcher fills the injured pitcher's place, so the petition needs a bat.
    const extraArm = Object.values(s.players).find(p => !entry.includes(p.id) && isPitcher(p))!.id;
    entry.push(extraArm); s.majorRoster!.reserve[home]!.push(extraArm);
    const absentBat = entry.find(id => !isPitcher(s.players[id]!))!;
    s.discipline = { [absentBat]: { since: '2026-09-26', until: '2026-10-06', why: 'slump' } };
  }
  s.injuries[hurt] = { until: recent ? '2026-10-06' : '2026-11-01', days: recent ? 7 : 50, onList: true, part: 'test' };
  s.postEntry = { year: 2026, domestic: { [home]: [...entry] }, foreign: { [home]: [...entry] } };
  const replacement = Object.values(s.players).find(p => !entry.includes(p.id) && !isPitcher(p))!;
  replacement.contract!.major = { kind: 'major', signedOn: '2026-01-01', majorSalaryGuaranteed: true,
    minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'C1-T1-C2', term: createProfileContractTerm({
      signedOn: '2026-01-01', salaries: replacement.contract!.salaries, signingBonus: 0 }) };
  const contract = structuredClone(replacement.contract);
  // This entry-only fixture supplies recorded ownership; it does not exercise cash settlement.
  s.profileCash = { through: '2026-09-27', payroll: { 2026: { players: { [replacement.id]: { segments: [
    { from: '2026-01-01', through: '2026-09-27', assignment: { teamId: home } },
  ] } } } } } as unknown as NonNullable<LeagueState['profileCash']>;
  expect(chooseEntry(s, home, '2026-09-30', 'wildcard')).toHaveLength(25);
  openEntries(s, [{ round: 'wildcard', high: home, low: 'absent-fixture-club', date: '2026-09-30' }], false);
  expect(s.rosters[home]!.active).toHaveLength(26);
  expect(s.rosters[home]!.active).toContain(replacement.id);
  expect(replacement.contract).toEqual(contract);
  expect(s.postEntry.injuryReplacements![home]).toEqual([{ round: 'wildcard', playerId: replacement.id, injuredId: hurt, approvedOn: '2026-09-28' }]);
  // Approval grants postseason eligibility, not just a single series slot.
  delete s.injuries[hurt];
  expect(entryCandidates(s, home, '2026-10-04', 'semipo')).toContain(replacement.id);
  openEntries(s, [{ round: 'semipo', high: home, low: 'absent-fixture-club', date: '2026-10-04' }], false);
  expect(s.rosters[home]!.active).toHaveLength(26);
  expect(s.postEntry.injuryReplacements![home]).toHaveLength(1);
});

it('uses the existing injury petition when 26 eligible players include fewer than nine pitchers', () => {
  const s = fixture(), home = s.teams[0]!.id;
  const players = Object.values(s.players), arms = players.filter(isPitcher), bats = players.filter(p => !isPitcher(p));
  const entry = [...arms.slice(0, 8), ...bats.slice(0, 18)].map(p => p.id), hurt = arms[8]!, replacement = arms[9]!;
  s.majorRoster = { reserve: { [home]: [...entry, hurt.id] } }; s.rosters[home]!.active = [...entry];
  s.phase = 'postseason'; s.user = { ...loadSave('2.0.76').user!, teamId: s.teams[1]!.id };
  s.injuries[hurt.id] = { until: '2026-11-01', days: 50, onList: true, part: 'test' };
  const eligible = [...entry, hurt.id];
  s.postEntry = { year: 2026, domestic: { [home]: eligible }, foreign: { [home]: eligible } };
  replacement.contract!.major = { kind: 'major', signedOn: '2026-01-01', majorSalaryGuaranteed: true,
    minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'C1-T1-C2', term: createProfileContractTerm({
      signedOn: '2026-01-01', salaries: replacement.contract!.salaries, signingBonus: 0 }) };
  const contract = structuredClone(replacement.contract);
  s.profileCash = { through: '2026-09-27', payroll: { 2026: { players: { [replacement.id]: { segments: [
    { from: '2026-01-01', through: '2026-09-27', assignment: { teamId: home } },
  ] } } } } } as unknown as NonNullable<LeagueState['profileCash']>;
  expect(chooseEntry(s, home, '2026-09-30', 'wildcard')).toHaveLength(26);
  expect(checkEntry(s, home, entry, '2026-09-30', 'wildcard')).not.toBeNull();
  openEntries(s, [{ round: 'wildcard', high: home, low: 'absent-fixture-club', date: '2026-09-30' }], false);
  const selected = s.rosters[home]!.active;
  expect(selected).toHaveLength(26);
  expect(selected.filter(id => isPitcher(s.players[id]!))).toHaveLength(9);
  expect(checkEntry(s, home, selected, '2026-09-30', 'wildcard')).toBeNull();
  expect(replacement.contract).toEqual(contract);
  expect(s.postEntry.injuryReplacements![home]).toHaveLength(1);
});

it('repairs an unbalanced user suggestion using eligible reserves before opening the series', () => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  const reserve = s.majorRoster!.reserve[home]!;
  s.rosters[home]!.active = [...reserve.filter(id => isPitcher(s.players[id]!)).slice(0, 6), ...reserve.filter(id => !isPitcher(s.players[id]!)).slice(0, 20)];
  s.phase = 'postseason'; s.user = { ...loadSave('2.0.76').user!, teamId: home };
  s.postEntry = { year: 2026, domestic: { [home]: reserve }, foreign: { [home]: reserve } };
  expect(checkEntry(s, home, suggestedEntry(s, home, '2026-09-30', 'wildcard'), '2026-09-30', 'wildcard')).toBeNull();
  openEntries(s, [{ round: 'wildcard', high: home, low: 'absent-fixture-club', date: '2026-09-30' }], false);
  expect(s.rosters[home]!.active.filter(id => isPitcher(s.players[id]!)).length).toBeGreaterThanOrEqual(9);
});

it('does not infer two-way qualification, promote non-reserve players, or ignore an actual training absence', () => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  const reserved = majorReserveIds(s, home)!;
  const arms = reserved.filter(id => isPitcher(s.players[id]!)).slice(0, 14);
  for (const id of arms) s.players[id]!.twoWay = true;
  expect(majorActiveProblem(s, home, arms, '2026-04-01')?.kind).toBe('pitchers');
  const outside = majorOrganizationIds(s, home)!.find(id => !reserved.includes(id))!;
  expect(majorActiveProblem(s, home, [outside], '2026-04-01')?.kind).toBe('notReserved');
  const trainee = reserved[0]!;
  s.abroad = { [trainee]: '2026-04-30' };
  expect(majorRegistrationAvailable(s, home, trainee)).toBe(false);
  expect(selectMajorActive(s, home, '2026-04-01')).not.toContain(trainee);
  delete s.abroad[trainee];
  s.demoted = { [trainee]: '2026-04-01' };
  expect(majorRegistrationAvailable(s, home, trainee)).toBe(true);
  expect(filterMajorActive(s, home, [trainee], '2026-04-02')).toEqual([trainee]);
});

it('rejects invalid or over-limit reserve batches atomically, including 176 owned players', () => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  const reserve = majorReserveIds(s, home)!;
  const outside = majorOrganizationIds(s, home)!.find(id => !reserve.includes(id))!;
  const before = JSON.stringify(s.majorRoster);
  expect(() => addMajorReserve(s, home, [outside])).toThrow();
  expect(() => addMajorReserve(s, home, ['unknown'])).toThrow();
  expect(() => addMajorReserve(s, home, [reserve[0]!, reserve[0]!])).toThrow();
  expect(JSON.stringify(s.majorRoster)).toBe(before);
  expect(majorReserveProblem(s, home, [reserve[0]!, reserve[0]!])?.kind).toBe('invalid');
  const oversized = fixture(176);
  expect(() => initializeMajorReserve(oversized, oversized.teams[0]!.id, '2026-04-01')).toThrow();
  expect(oversized.majorRoster).toBeUndefined();
});

it('requires explicit initial registration and preserves unreserved organization and salaries when adding a legal reserve member', () => {
  const s = fixture(), home = s.teams[0]!.id;
  expect(majorActiveProblem(s, home, [], '2026-04-01')?.kind).toBe('missingReserve');
  expect(() => selectMajorActive(s, home, '2026-04-01')).toThrow();
  expect(() => majorRosterLimits(s, '2026-02-30')).toThrow();
  const id = majorOrganizationIds(s, home)![0]!;
  s.majorRoster = { reserve: { [home]: [] } };
  const contract = structuredClone(s.players[id]!.contract);
  addMajorReserve(s, home, [id]);
  expect(majorReserveIds(s, home)).toEqual([id]);
  expect(s.players[id]!.contract).toEqual(contract);
  expect(majorOrganizationIds(s, home)).toHaveLength(175);
});

it('leaves KBO state untouched and supplies new roster error text in all three languages', () => {
  const s = fixture(); delete s.league; setEra(null);
  const before = JSON.stringify(s);
  expect(initializeMajorReserve(s, s.teams[0]!.id, '2026-04-01')).toBeUndefined();
  addMajorReserve(s, s.teams[0]!.id, ['does-not-exist']);
  expect(majorActiveProblem(s, s.teams[0]!.id, ['does-not-exist'], 'not-a-date')).toBeNull();
  expect(JSON.stringify(s)).toBe(before);
  for (const locale of ['ko', 'en', 'ja'] as const) {
    setLocale(locale);
    const text = majorRosterProblemText({ kind: 'pitchers', maximum: 13 });
    expect(text).toContain('13'); expect(text).not.toContain('{');
    if (locale !== 'ko') expect(text).not.toMatch(/[가-힣]/);
  }
});


it('uses the limits in the shared manager and postseason entry paths', () => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  s.schedule = [{ id: 'regular', home, away: s.teams[1]!.id, date: '2026-08-31' }]; s.next = 0;
  expect(firstTeamSize(s, home)).toBe(26);
  expect(chooseActive(s, home)).toHaveLength(26);
  expect(chooseActive(s, home).filter(id => isPitcher(s.players[id]!))).toHaveLength(13);
  s.schedule[0]!.date = '2026-09-01';
  expect(firstTeamSize(s, home)).toBe(28);
  const september = chooseActive(s, home);
  expect(september).toHaveLength(28);
  expect(september.filter(id => isPitcher(s.players[id]!))).toHaveLength(14);
  s.phase = 'postseason';
  const entry = chooseEntry(s, home, '2026-10-03', 'ks');
  expect(entry).toHaveLength(26);
  expect(checkEntry(s, home, entry, '2026-10-03', 'ks')).toBeNull();
  expect(checkEntry(s, home, september, '2026-10-03', 'ks')).not.toBeNull();
});

it('selects an MLB pitcher who returns on the first game of the series', () => {
  const s = fixture(), home = s.teams[0]!.id;
  const reserve = initializeMajorReserve(s, home, '2026-04-01')!;
  const pitchers = reserve.filter(id => isPitcher(s.players[id]!));
  s.phase = 'postseason';
  const returning = pitchers[8]!;
  for (const id of pitchers.slice(8)) {
    s.injuries[id] = { until: id === returning ? '2026-10-03' : '2026-10-04', days: 5, onList: true };
  }
  const entry = chooseEntry(s, home, '2026-10-03', 'ks');
  expect(entry).toContain(returning);
  expect(entry.filter(id => isPitcher(s.players[id]!))).toHaveLength(9);
  expect(checkEntry(s, home, entry, '2026-10-03', 'ks')).toBeNull();
  expect(checkEntry(s, home, entry, '2026-10-02', 'ks')).not.toBeNull();
});

it('allows an immediate legal recall in the common manual roster UI and rejects a non-reserve recall', () => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  s.user = { ...loadSave('2.0.76').user!, teamId: home, entry: 'manual', firstTeamYear: 2026 };
  s.schedule = [{ id: 'regular', home, away: s.teams[1]!.id, date: '2026-04-02' }]; s.next = 0;
  const active = chooseActive(s, home), recall = active.find(id => !isPitcher(s.players[id]!))!;
  s.rosters[home]!.active = active.filter(id => id !== recall);
  s.rosters[home]!.third = Object.keys(s.players).filter(id => !s.rosters[home]!.active.includes(id));
  s.demoted = { [recall]: '2026-04-01' };
  expect(canMove(s, recall, 'active')).toBeNull();
  const outside = Object.keys(s.players).find(id => !s.majorRoster!.reserve[home]!.includes(id))!;
  expect(canMove(s, outside, 'active')).not.toBeNull();
});


it('preserves an existing legal 26-pitcher/14-hitter reserve list without turning initial balance into a quota', () => {
  const s = fixture(), home = s.teams[0]!.id;
  const pitchers = Object.values(s.players).filter(isPitcher).slice(0, 26).map(p => p.id);
  const hitters = Object.values(s.players).filter(p => !isPitcher(p)).slice(0, 14).map(p => p.id);
  const existing = [...pitchers, ...hitters];
  s.majorRoster = { reserve: { [home]: [...existing] } };
  expect(majorReserveProblem(s, home, existing)).toBeNull();
  expect(initializeMajorReserve(s, home, '2026-04-01')).toEqual(existing);
  expect(initializeMajorReserve(s, home, '2026-09-01')).toEqual(existing);
  expect(s.majorRoster.reserve[home]).toEqual(existing);
  const regular = selectMajorActive(s, home, '2026-04-01')!;
  const september = selectMajorActive(s, home, '2026-09-01')!;
  expect(regular).toHaveLength(26); expect(regular.filter(id => isPitcher(s.players[id]!))).toHaveLength(13);
  expect(september).toHaveLength(28); expect(september.filter(id => isPitcher(s.players[id]!))).toHaveLength(14);
});

it('uses remaining owned players when the initial source pool cannot meet its preferred half-and-half mix', () => {
  const s = fixture(96), home = s.teams[0]!.id; // 80 pitchers, 16 hitters: legal ownership, uneven depth.
  const reserve = initializeMajorReserve(s, home, '2026-04-01')!;
  expect(reserve).toHaveLength(40);
  expect(reserve.filter(id => isPitcher(s.players[id]!))).toHaveLength(24);
  expect(reserve.filter(id => !isPitcher(s.players[id]!))).toHaveLength(16);
  expect(majorReserveProblem(s, home, reserve)).toBeNull();
});

it('shares only ownership in a roster batch while injuries and reserve choices stay live', () => {
  const s = fixture(), home = s.teams[0]!.id;
  initializeMajorReserve(s, home, '2026-04-01');
  const before = JSON.stringify(s), ownership = createMajorOwnershipIndex(s)!;
  expect(JSON.stringify(s)).toBe(before);
  const active = chooseActive(s, home, { date: '2026-04-01' });
  expect(selectMajorActive(s, home, '2026-04-01', ownership)).toEqual(selectMajorActive(s, home, '2026-04-01'));
  expect(chooseActive(s, home, { date: '2026-04-01', ownership })).toEqual(active);
  expect(majorActiveProblem(s, home, active, '2026-04-01', true, ownership)).toBeNull();
  s.injuries[active[0]!] = { until: '2026-04-10', days: 9, part: 'test bruise', onList: true };
  expect(majorActiveProblem(s, home, active, '2026-04-01', true, ownership)).toEqual(majorActiveProblem(s, home, active, '2026-04-01', true));
  expect(chooseActive(s, home, { date: '2026-04-01', ownership })).toEqual(chooseActive(s, home, { date: '2026-04-01' }));
  expect(chooseActive(s, home, { date: '2026-04-01', ownership })).not.toContain(active[0]);
  expect(selectMajorActive(s, home, '2026-04-01', ownership)).toEqual(selectMajorActive(s, home, '2026-04-01'));
  s.majorRoster!.reserve[home] = s.majorRoster!.reserve[home]!.filter(id => id !== active[1]);
  expect(majorActiveProblem(s, home, [active[1]!], '2026-04-01', false, ownership)?.kind).toBe('notReserved');
});

it('rebuilds ownership after transfers and refuses an index from another state or collection', () => {
  const s = fixture(), home = s.teams[0]!.id, away = s.teams[1]!.id;
  const reserve = initializeMajorReserve(s, home, '2026-04-01')!;
  const original = createMajorOwnershipIndex(s)!;
  s.players[reserve[0]!]!.teamId = away;
  const afterTransfer = createMajorOwnershipIndex(s)!;
  expect(majorReserveProblem(s, home, reserve, afterTransfer)).toEqual(majorReserveProblem(s, home, reserve));
  expect(majorReserveProblem(s, home, reserve, afterTransfer)?.kind).toBe('invalid');
  expect(majorReserveProblem(s, away, [reserve[0]!], afterTransfer)).toBeNull();
  const clone = structuredClone(s);
  expect(() => majorReserveProblem(clone, away, [reserve[0]!], afterTransfer)).toThrow('different state');
  s.players = { ...s.players };
  expect(() => majorReserveProblem(s, home, reserve, original)).toThrow('different state');
});

it('keeps all ownership admission outcomes equal and bypasses indexing for KBO', () => {
  for (const count of [39, 175, 176]) {
    const s = fixture(count), home = s.teams[0]!.id, ids = Object.keys(s.players);
    const ownership = createMajorOwnershipIndex(s)!;
    for (const list of [ids.slice(0, 39), ids.slice(0, 40), ids.slice(0, 41), [ids[0]!, ids[0]!], ['missing']]) {
      expect(majorReserveProblem(s, home, list, ownership)).toEqual(majorReserveProblem(s, home, list));
    }
    delete s.league;
    expect(createMajorOwnershipIndex(s)).toBeUndefined();
  }
});

it('reuses a civil-day scan only until a real transfer, action boundary or error', () => {
  const s = fixture(), home = s.teams[0]!.id, away = s.teams[1]!.id;
  const player = Object.values(s.players)[0]!, before = JSON.stringify(s);
  let initial: ReturnType<typeof createMajorOwnershipIndex>;
  withMajorOwnershipScope(s, () => {
    initial = createMajorOwnershipIndex(s);
    expect(createMajorOwnershipIndex(s)).toBe(initial);
    expect(JSON.stringify(s)).toBe(before);
    movePlayer(s, player, away);
    const moved = createMajorOwnershipIndex(s)!;
    expect(moved).not.toBe(initial);
    expect(moved.byTeam.get(home)?.has(player.id)).toBe(false);
    expect(moved.byTeam.get(away)?.has(player.id)).toBe(true);
    expect(majorReserveProblem(s, away, [player.id], moved)).toBeNull();
  });
  expect(createMajorOwnershipIndex(s)).not.toBe(initial);
  expect(() => withMajorOwnershipScope(s, () => { createMajorOwnershipIndex(s); throw new Error('aborted'); })).toThrow('aborted');
  player.teamId = home; // External changes between public actions cannot reuse the last action's scan.
  expect(createMajorOwnershipIndex(s)!.byTeam.get(home)?.has(player.id)).toBe(true);
});
