import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import { Decision } from '../src/ui/Decision';
import { ProfileRule5Returns } from '../src/ui/ProfileRule5Returns';
import { setLocale, t } from '../src/i18n';
import { applyLocale } from '../src/i18n/runtime';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { developmentClass } from '../src/leagues/us/player-supply';
import { createProfileMinorSigning, initializeProfileServiceEstimate } from '../src/league/profile-service-contracts';
import { createProfileContractTerm } from '../src/league/profile-contract-term';
import { createProfileCashRuntime, closeProfileCashDay } from '../src/league/profile-cash-runtime';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { addCalendarDays } from '../src/league/profile-calendar';
import { observeProfilePayroll, finishProfileCashDay, syncProfileCashMirror } from '../src/league/profile-cash-state';
import { answerProfileRule5Return, canAcceptProfileRule5Return, observeProfileRule5Trials, processProfileRule5Returns,
  profileRule5ReturnProblem, requestProfileRule5Return } from '../src/league/profile-rule5-return';
import { pendingMlbDfa, settleProfileMlbDfa } from '../src/league/profile-mlb-dfa';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { profileTradeProblem } from '../src/league/profile-trade';
import { profileRule5RequiresActive } from '../src/league/profile-mlb-rule5-roster';
import { profileRule5ReturnSaveProblem } from '../src/league/profile-rule5-return-validation';
import { checkDecision, resolveDecision } from '../src/league/expansion';
import { loadSave } from './helpers';
import type { LeagueState } from '../src/league/state';

// Inspect real button handlers; layout is verified separately in the browser fixture.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], at: 0 }));
vi.mock('preact/hooks', () => ({
  useState: (initial: unknown) => {
    const n = hooks.at++;
    if (!(n in hooks.slots)) hooks.slots[n] = typeof initial === 'function' ? initial() : initial;
    return [hooks.slots[n], (value: unknown) => { hooks.slots[n] = typeof value === 'function' ? value(hooks.slots[n]) : value; }];
  },
  useMemo: (fn: () => unknown) => fn(), useEffect: () => undefined,
  useCallback: (fn: unknown) => fn, useRef: (current: unknown) => ({ current }),
}));
vi.mock('../src/ui/useDisplay', () => ({ useUi: () => 'new' }));
type Node = VNode<Record<string, any>>;
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
const button = (tree: unknown, label: string) => nodes(tree).find(n => n.type === 'button' && n.props.children === label)!;

let restore: () => void, base: LeagueState;
const id = 'rule5-return-player';
let original: string, selecting: string;
beforeAll(() => {
  restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' });
  const s = createHistoryState('rule5-return-flow');
  s.teams = s.teams.slice(0, 2); [original, selecting] = s.teams.map(t => t.id) as [string, string];
  s.players = {}; s.rosters = Object.fromEntries(s.teams.map(t => [t.id, { active: [], futures: [], third: [] }]));
  s.majorRoster = { reserve: { [original]: [], [selecting]: [id] } };
  s.year = 2027; s.phase = 'regular'; s.offseason = null;
  s.user = { ...loadSave('2.0.76').user!, teamId: original, fund: 70_000, firstTeamYear: 2027 };
  s.twelve = { teamId: selecting } as NonNullable<LeagueState['twelve']>;
  s.profileMlbInternational = { 2027: { year: 2027, openedOn: '2027-01-15', completed: [], pools: {}, prospects: {}, refused: {}, signings: {} } };
  s.profileCalendar = { year: 2027, date: '2027-01-01', completed: [] };
  s.profileCash = createProfileCashRuntime('return-test', '2026-01-01', s.teams.map(t => ({
    id: `opening:${t.id}`, clubId: t.id, openedOn: '2026-01-01', amountCents: 7_000_000_000,
    source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'test-only' },
  })));
  const calendar = createProfileMajorPayCalendar(2026);
  const plans = Object.fromEntries(s.teams.map(t => [t.id, { phase: 'major' as const, plan: 'standard' as const }]));
  for (let date = '2026-01-01'; date <= '2026-12-31'; date = addCalendarDays(date, 1)) {
    closeProfileCashDay(s.profileCash, date, [{ playerId: id, contractRef: 'prior-minor', teamId: date < '2026-12-09' ? original : selecting,
      level: 'AAA', firstSignedOn: '2020-07-15', contractKind: 'minor', majorAnnual: 0, minorAnnual: 0,
      minorWeekly: 0, majorSalaryGuaranteed: false, employment: 'training' }], plans, () => calendar);
  }
  const p = developmentClass('rule5-return-player-template', 2026, 0).find(p => p.position)!;
  p.id = id; p.teamId = selecting; p.status = 'active'; p.career = [];
  const signing = createProfileMinorSigning(s, p, selecting, '2020-07-15', 0);
  p.profileMinorPayroll = { ...signing.minorPayroll, level: 'AAA' };
  p.contract = { teamId: selecting, kind: 'standard', signedIn: 2027, signingBonus: 0,
    salaries: [{ season: 2027, amount: 780 }], major: { kind: 'major', signedOn: '2027-01-01', majorSalaryGuaranteed: false,
      minorAnnualMinimum: 127.1, minorWeekly: 0, basis: 'C1-T1-C2',
      term: createProfileContractTerm({ signedOn: '2027-01-01', salaries: [{ season: 2027, amount: 780 }], signingBonus: 0 }) } };
  initializeProfileServiceEstimate(s, p, 2026);
  s.players[id] = p; s.rosters[selecting]!.active = [id];
  s.profileMlbRule5Holds = { [id]: { from: original, to: selecting, selectedOn: '2026-12-09', originalWeekly: 0 } };
  syncProfileCashMirror(s);
  base = s;
});
beforeEach(() => { setEra({ league: 'mlb' }); setLocale('ko'); hooks.slots = []; hooks.at = 0; });
afterAll(() => { setEra(null); setLocale('ko'); restore(); });

function finish(s: LeagueState, through: string) {
  for (let date = addCalendarDays(s.profileCash!.through!, 1); date <= through; date = addCalendarDays(date, 1)) {
    s.profileCalendar!.date = date;
    finishProfileCashDay(s, date); observeProfileRule5Trials(s, date); settleProfileMlbDfa(s, date);
    s.profileCalendar!.closedThrough = date;
  }
}
function offered() {
  const s = structuredClone(base);
  finish(s, '2027-03-07');
  expect(s.profileMlbRule5Holds![id]!.trialDates).toHaveLength(15);
  expect(profileRule5ReturnProblem(s, id)).toBeNull();
  requestProfileRule5Return(s, id);
  const row = s.profileMlbDfa!.at(-1)!;
  expect(row.status).toBe('pending'); expect(pendingMlbDfa(s, id)).toBe(true);
  finish(s, row.bulletin.claimsCloseOn);
  expect(row.status).toBe('return-offered'); expect(pendingMlbDfa(s, id)).toBe(true);
  s.profileCalendar!.date = addCalendarDays(row.bulletin.claimsCloseOn, 1);
  return s;
}

it('requires observed training days, excludes injuries and never infers a December-to-spring trial', () => {
  const s = structuredClone(base);
  s.profileCalendar!.date = '2027-03-08';
  const before = JSON.stringify(s);
  expect(() => requestProfileRule5Return(s, id)).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  s.profileCalendar!.date = '2027-01-01';
  finish(s, '2027-02-20');
  expect(s.profileMlbRule5Holds![id]!.trialDates).toBeUndefined();
  s.injuries[id] = { until: '2027-02-23', days: 3, part: 'test', onList: false };
  finish(s, '2027-02-23');
  expect(s.profileMlbRule5Holds![id]!.trialDates).toBeUndefined();
  delete s.injuries[id]; finish(s, '2027-03-09');
  expect(s.profileMlbRule5Holds![id]!.trialDates).toHaveLength(14);
  expect(profileRule5ReturnProblem(s, id)).not.toBeNull();
});

it('pauses for the original user club and retains the contract while dividing later payroll', () => {
  const s = offered(), contract = structuredClone(s.players[id]!.contract);
  expect(processProfileRule5Returns(s, s.profileCalendar!.date)).toBe(false);
  expect(s.pending).toEqual({ kind: 'rule5Return', id });
  expect(checkDecision(s, { kind: 'rule5Return', accept: true })).toBeNull();
  const before = s.profileCash!.cash.clubs[original]!.balanceCents;
  resolveDecision(s, { kind: 'rule5Return', accept: true });
  expect(s.pending?.kind).not.toBe('rule5Return');
  expect(s.players[id]!.teamId).toBe(original);
  expect(s.players[id]!.contract).toEqual({ ...contract, teamId: original });
  expect(s.profileCash!.cash.clubs[original]!.balanceCents).toBe(before - 5_000_000);
  expect(s.majorRoster!.reserve[original]).not.toContain(id);
  expect(pendingMlbDfa(s, id)).toBe(false);
  expect(profileRule5RequiresActive(s, id, s.profileCalendar!.date)).toBe(false);
  const observed = observeProfilePayroll(s, s.profileCalendar!.date).find(row => row.playerId === id)!;
  expect(observed.rule5Share).toMatchObject({ originalClub: original, returningClub: selecting, baseline: { kind: 'minorUPC', originalWeeklyUSD: 0 } });
  finish(s, '2027-04-15');
  expect(Object.keys(s.profileCash!.payroll[2027]!.players[id]!.totals)).toEqual(expect.arrayContaining([`${original}:minor`, `${selecting}:minor`]));
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
  expect(profileRule5ReturnSaveProblem(JSON.parse(JSON.stringify(s)))).toBeNull();
  expect(profileTradeProblem(s, original, selecting, [id], [])).not.toBeNull();
});

it('declining leaves the player and salary with the returning club and ends only the Rule 5 restriction', () => {
  const s = offered(), before = JSON.stringify(s.profileCash);
  answerProfileRule5Return(s, id, false);
  expect(s.players[id]!.teamId).toBe(selecting);
  expect(s.profileMlbRule5Holds![id]!.returnNotice!.outcome).toBe('declined');
  expect(s.profileMlbRule5Holds![id]!.salaryShare).toBeUndefined();
  expect(profileRule5RequiresActive(s, id, s.profileCalendar!.date)).toBe(false);
  expect(JSON.stringify(s.profileCash)).toBe(before);
  expect(() => answerProfileRule5Return(s, id, true)).toThrow();
});

it('uses the coming season for a winter return budget after a club has signed next-year contracts', () => {
  const s = offered();
  s.user!.teamId = selecting; syncProfileCashMirror(s);
  const next = structuredClone(s.players[id]!);
  next.id = 'next-year-signing'; next.teamId = original;
  next.contract!.teamId = original;
  next.contract!.major!.signedOn = '2027-12-01';
  next.contract!.salaries = [{ season: 2028, amount: 780 }];
  next.contract!.major!.term = createProfileContractTerm({ signedOn: '2027-12-01', salaries: next.contract!.salaries, signingBonus: 0 });
  s.players[next.id] = next; s.rosters[original]!.active.push(next.id); s.majorRoster!.reserve[original]!.push(next.id);
  s.offseason = { year: 2027, step: 8 } as NonNullable<LeagueState['offseason']>;
  s.profileCalendar!.date = '2027-12-15';
  s.profileMlbRule5Holds![id]!.returnNotice!.offeredOn = '2027-12-15';
  const before = JSON.stringify(s);
  expect(canAcceptProfileRule5Return(s, id)).toBe(true);
  expect(JSON.stringify(s)).toBe(before);
});

it('rejects an unaffordable acceptance without changing players, records or either cash account', () => {
  const s = offered();
  s.profileCash!.cash.clubs[original]!.unpaidCents = s.profileCash!.cash.clubs[original]!.balanceCents;
  const before = JSON.stringify(s);
  expect(canAcceptProfileRule5Return(s, id)).toBe(false);
  expect(() => answerProfileRule5Return(s, id, true)).toThrow();
  expect(JSON.stringify(s)).toBe(before);
});

it('checks the saved trial, cleared waiver, explicit answer and actual return payment together', () => {
  const s = offered();
  expect(profileRule5ReturnSaveProblem(s)).toBeNull();
  const restored = JSON.parse(JSON.stringify(s)) as LeagueState;
  answerProfileRule5Return(restored, id, true);
  expect(profileRule5ReturnSaveProblem(restored)).toBeNull();
  for (const corrupt of [
    (copy: LeagueState) => copy.profileMlbRule5Holds![id]!.trialDates!.pop(),
    (copy: LeagueState) => { copy.profileMlbDfa!.at(-1)!.status = 'pending'; },
    (copy: LeagueState) => { copy.profileMlbRule5Holds![id]!.returnNotice!.resolvedOn = '2027-03-20'; },
    (copy: LeagueState) => {
      const payment = copy.profileCash!.cash.operations[copy.profileMlbRule5Holds![id]!.salaryShare!.receiptId]!.request;
      if (payment.kind === 'payment') payment.amountCents--;
    },
    (copy: LeagueState) => { copy.profileMlbRule5Holds![id]!.salaryShare!.originalClub = selecting; },
  ]) {
    const copy = structuredClone(restored); corrupt(copy);
    expect(profileRule5ReturnSaveProblem(copy)).not.toBeNull();
  }
  const legacy = structuredClone(base);
  delete legacy.profileMlbRule5Holds![id]!.originalWeekly;
  expect(profileRule5ReturnSaveProblem(legacy)).toBeNull();
  expect(legacy.profileMlbRule5Holds![id]!.trialDates).toBeUndefined();
});

it('lets CPU original clubs accept with available room and decline when cash cannot cover the fee', () => {
  for (const affordable of [true, false]) {
    const s = offered();
    s.user!.teamId = selecting; syncProfileCashMirror(s);
    if (!affordable) s.profileCash!.cash.clubs[original]!.unpaidCents = s.profileCash!.cash.clubs[original]!.balanceCents;
    expect(processProfileRule5Returns(s, s.profileCalendar!.date)).toBe(true);
    expect(s.profileMlbRule5Holds![id]!.returnNotice).toMatchObject({ by: 'cpu', outcome: affordable ? 'accepted' : 'declined' });
    expect(s.players[id]!.teamId).toBe(affordable ? original : selecting);
  }
});

it('renders explicit return responses in all three languages and disables an unaffordable acceptance', async () => {
  const s = offered(); s.pending = { kind: 'rule5Return', id };
  const before = JSON.stringify(s), submit = vi.fn();
  for (const locale of ['ko', 'en', 'ja'] as const) {
    await applyLocale(locale, false); hooks.at = 0;
    if (locale !== 'ko') expect(t('port.mlb.return.accept')).not.toMatch(/[가-힣]/);
    const tree = Decision({ league: s, onSubmit: submit, onPlayer: vi.fn() });
    expect(submit).not.toHaveBeenCalled();
    button(tree, t('port.mlb.return.accept')).props.onClick();
    expect(submit).toHaveBeenLastCalledWith({ kind: 'rule5Return', accept: true });
    button(tree, t('port.mlb.return.decline')).props.onClick();
    expect(submit).toHaveBeenLastCalledWith({ kind: 'rule5Return', accept: false });
    submit.mockClear();
  }
  expect(JSON.stringify(s)).toBe(before);
  s.profileCash!.cash.clubs[original]!.unpaidCents = s.profileCash!.cash.clubs[original]!.balanceCents;
  hooks.at = 0;
  const tree = Decision({ league: s, onSubmit: submit, onPlayer: vi.fn() });
  expect(button(tree, t('port.mlb.return.accept')).props.disabled).toBe(true);
  expect(button(tree, t('port.mlb.return.decline')).props.disabled).not.toBe(true);
});

it('offers the held-player return action only after the observed trial and before a pending procedure', () => {
  const s = structuredClone(base), act = vi.fn();
  s.user!.teamId = selecting; syncProfileCashMirror(s);
  const render = () => ProfileRule5Returns({ league: s, onPlayer: vi.fn(), onAct: act });
  expect(button(render(), t('port.mlb.return.request')).props.disabled).toBe(true);
  finish(s, '2027-03-07');
  expect(button(render(), t('port.mlb.return.request')).props.disabled).toBe(false);
  button(render(), t('port.mlb.return.request')).props.onClick();
  expect(act).toHaveBeenCalledWith({ kind: 'rule5ReturnRequest', id });
  requestProfileRule5Return(s, id);
  expect(button(render(), t('port.mlb.return.request')).props.disabled).toBe(true);
});
