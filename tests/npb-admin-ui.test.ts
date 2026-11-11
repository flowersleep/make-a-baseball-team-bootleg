import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import type { DecisionInput } from '../src/league/expansion';
import type { LeagueState, UserClub } from '../src/league/state';
import { setEra } from '../src/league/era';
import { setLocale, t } from '../src/i18n';
import { Decision, omission } from '../src/ui/Decision';
import { developmentReviewInput, developmentReviewChoices, profileAdminText, profileMoneyLabel } from '../src/ui/profile-admin';
import { noteProfileDevelopmentStart, openProfileDevelopmentRights } from '../src/league/profile-development-rights';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { runProfileCalendarEvents } from '../src/league/profile-calendar-events';
import { currentProfileDraft } from '../src/league/profile-calendar';
import { openSecondDraft, secondSubmissionDecision } from '../src/league/seconddraft';
import messages from '../src/i18n/profiles/npb-decisions.json';
import { HeldRookieRights, ProfileWaivers } from '../src/ui/ProfileMarketAdmin';
import { apply } from '../src/league/actions';
import { postProfileWaiver } from '../src/league/profile-waivers';
import type { ProfileDraftRight } from '../src/league/profile-draft-rights';
import { Market } from '../src/ui/Market';
import { noteProfileFreeContract } from '../src/league/profile-development';
import { FaMarket } from '../src/ui/FaMarket';
import { openMarket } from '../src/league/fa';
import { ensureNumbers } from '../src/league/numbers';

// Inspect real component VNodes and invoke their form handlers without installing a DOM/renderer.
// Browser layout and the real hook lifecycle are covered by the stage-6 desktop check.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], at: 0, ui: 'new' }));
vi.mock('preact/hooks', () => ({
  useState: (initial: unknown) => {
    const n = hooks.at++;
    if (!(n in hooks.slots)) hooks.slots[n] = typeof initial === 'function' ? initial() : initial;
    return [hooks.slots[n], (value: unknown) => { hooks.slots[n] = typeof value === 'function' ? value(hooks.slots[n]) : value; }];
  },
  useMemo: (fn: () => unknown) => fn(), useEffect: () => undefined,
  useCallback: (fn: unknown) => fn, useRef: (current: unknown) => ({ current }),
}));
vi.mock('../src/ui/useDisplay', () => ({ useUi: () => hooks.ui }));
type Node = VNode<Record<string, any>>;
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(text).join(' ');
  return value && typeof value === 'object' && 'props' in value ? text((value as Node).props.children) : '';
}
const named = (tree: unknown, name: string) => nodes(tree).find((n) => typeof n.type === 'function' && n.type.name === name)!;
const primary = (tree: unknown) => nodes(tree).find((n) => n.type === 'button' && n.props.class === 'primary')!;
function render(s: LeagueState, submit = vi.fn()) { hooks.at = 0; return Decision({ league: s, onPlayer: vi.fn(), onSubmit: submit }); }
function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const home = s.teams[0]!.id;
  s.user = { teamId: home, firstTeamYear: 2026, fund: 1_000_000, payrollBudget: 1_000_000, ledger: [], log: [],
    settings: { name: 'T', short: 'T', color: '#123456', cityId: 'shizuoka', parentType: 'midsize', parentName: 'T', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null } } as UserClub;
  s.profileCalendar = { year: 2026, date: '2026-10-30', completed: [] };
  return s;
}
beforeEach(() => { hooks.slots = []; hooks.at = 0; hooks.ui = 'new'; vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); setLocale('ko'); });
afterEach(() => { setEra(null); setLocale('ko'); vi.unstubAllEnvs(); });

it('renders development review unanswered, then submits an explicit currency-scaled offer through the real form handlers', () => {
  const s = fixture(), id = s.rosters[s.user!.teamId]!.third[0]!, p = s.players[id]!;
  p.proSince = 2024; p.contract!.salaries = [{ season: 2026, amount: 240 }];
  noteProfileDevelopmentStart(s, p, '2026-01-01', 2026, true);
  const right = openProfileDevelopmentRights(s, 2026, '2026-10-30').find((r) => r.id === id)!;
  s.pending = { kind: 'developmentRights', year: 2026, ids: [id] };
  const submit = vi.fn(), initial = render(s, submit);
  expect(primary(initial).props.disabled).toBe(true);
  const row = named(initial, 'PlayerTable').props.control(p);
  nodes(row).find((n) => n.type === 'select')!.props.onChange({ currentTarget: { value: 'development' } });
  let tree = render(s, submit);
  const annual = nodes(named(tree, 'PlayerTable').props.control(p)).find((n) => n.type === 'input')!;
  annual.props.onInput({ currentTarget: { value: 'invalid' } });
  expect(primary(render(s, submit)).props.disabled).toBe(true);
  annual.props.onInput({ currentTarget: { value: String(right.ask / 10000) } });
  tree = render(s, submit); expect(primary(tree).props.disabled).toBe(false);
  primary(tree).props.onClick();
  expect(submit).toHaveBeenCalledWith({ kind: 'developmentRights', offers: { [id]: { kind: 'development', annual: right.ask } } });
  expect(right.userReviewedOn).toBeUndefined(); // Rendering/editing never binds an offer.
});

it('preserves explicit no-offer versus unanswered rows, including recommendations round-trip', () => {
  const d = { kind: 'developmentRights' as const, year: 2026, ids: ['one', 'two'] };
  expect(developmentReviewInput(d, { one: 'none' }).offers).toEqual({ one: null });
  const input = { kind: 'developmentRights' as const, offers: { one: null, two: { kind: 'registered' as const, annual: 12345 } } };
  expect(developmentReviewInput(d, developmentReviewChoices(input))).toEqual(input);
});

it('fills the complete D-value recommendation through the existing recommendation and submit buttons', () => {
  const s = fixture(), id = s.rosters[s.user!.teamId]!.third[0]!, p = s.players[id]!;
  p.proSince = 2024; p.contract!.salaries = [{ season: 2026, amount: 240 }];
  noteProfileDevelopmentStart(s, p, '2026-01-01', 2026, true);
  const right = openProfileDevelopmentRights(s, 2026, '2026-10-30').find((r) => r.id === id)!;
  s.pending = { kind: 'developmentRights', year: 2026, ids: [id] };
  const submit = vi.fn(), tree = render(s, submit);
  nodes(tree).find((n) => n.type === 'button' && text(n) === t('ui.decision.decision.abd43abb'))!.props.onClick();
  const recommended = render(s, submit); expect(primary(recommended).props.disabled).toBe(false);
  primary(recommended).props.onClick();
  expect(submit).toHaveBeenCalledOnce(); expect(Object.keys(submit.mock.calls[0]![0].offers)).toEqual([id]);
  expect(right.userReviewedOn).toBeUndefined();
});

it('renders the October calendar draft without an offseason container and exposes explicit pass separately from automatic selection', () => {
  const s = fixture();
  s.players = Object.fromEntries(Object.values(s.players).map((p) => { p.id = `veteran-${p.id}`; return [p.id, p]; }));
  for (const roster of Object.values(s.rosters)) for (const key of ['active', 'futures', 'third'] as const) roster[key] = roster[key].map((id) => `veteran-${id}`);
  s.profileCalendar!.date = '2026-10-22'; runProfileCalendarEvents(s, '2026-10-22');
  expect(s.offseason).toBeNull(); expect(s.pending?.kind).toBe('draftPick');
  const submit = vi.fn(), tree = render(s, submit), draft = currentProfileDraft(s)!;
  expect(text(tree)).toContain(profileAdminText('nomination', { attempt: 1 }));
  const table = named(tree, 'DraftTable');
  hooks.at = 0; hooks.slots = []; expect(() => (table.type as Function)(table.props)).not.toThrow();
  expect(draft.pool.length).toBeGreaterThan(0);
  const decision = s.pending as Extract<NonNullable<LeagueState['pending']>, { kind: 'draftPick' }>;
  decision.canPass = true; hooks.slots = [];
  const pass = nodes(render(s, submit)).find((n) => n.type === 'button' && text(n) === profileAdminText('passDraft'))!;
  pass.props.onClick(); expect(submit.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'draftPick', pass: true, id: null });
});

it('renders active-draft submission candidates and never exposes a pass for a mandatory selection', () => {
  const s = fixture();
  for (const p of Object.values(s.players)) p.proSince = 2020;
  const sd = openSecondDraft(s, 2026);
  s.offseason = { year: 2026, second: sd } as LeagueState['offseason'];
  s.pending = secondSubmissionDecision(s, sd);
  expect(named(render(s), 'PlayerTable').props.players.length).toBeGreaterThan(0);
  s.pending = { kind: 'secondPick', round: 1, fee: 0, candidates: [], mustPick: true }; hooks.slots = [];
  const tree = render(s);
  expect(text(tree)).toContain(profileAdminText('mandatoryPick'));
  expect(nodes(tree).filter((n) => n.type === 'button').some((n) => text(n) === t('ui.decision.decision.2f99d7ad'))).toBe(false);
});

it('allows a zero-cut retention review and hides unilateral development conversion', () => {
  const s = fixture(), ids = s.rosters[s.user!.teamId]!.active;
  s.pending = { kind: 'roster', candidates: ids, release: 1, limit: 70, retentionYear: 2026 };
  const tree = render(s);
  expect(primary(tree).props.disabled).toBe(false);
  expect(named(tree, 'PlayerTable').props.max).toBeUndefined();
  expect(text(tree)).toContain('2026-12-02');
  expect(nodes(tree).some((n) => n.type === 'fieldset' && n.props.class === 'develop-picks')).toBe(false);
});

it('keeps original KBO omission text and supplies complete localized new administration copy', () => {
  const d = { kind: 'rookieBonus' as const, final: false, picks: [{ id: 'p', slot: 100, ask: 200 }] };
  const input: DecisionInput = { kind: 'rookieBonus', offers: { p: 0 } };
  setEra(null); expect(omission(d, input)).toBe(t('ui.decision.text.709ec7d2', { n: 1 }));
  setEra({ league: 'npb' }); expect(omission(d, input)).toBe(profileAdminText('rookieOmission', { n: 1 }));
  for (const locale of ['ko', 'en', 'ja'] as const) for (const [key, row] of Object.entries(messages)) {
    setLocale(locale); expect(row[locale].trim(), `${key}/${locale}`).not.toBe('');
    expect(profileAdminText(key as keyof typeof messages)).toBe(row[locale]);
    expect([...(row[locale].match(/\{\w+\}/g) ?? [])].sort()).toEqual([...(row.ko.match(/\{\w+\}/g) ?? [])].sort());
  }
});

function heldRight(s: LeagueState, state: 'agreed' | 'refused' | 'unagreed' = 'agreed'): ProfileDraftRight {
  const id = s.rosters[s.user!.teamId]!.futures.pop()!, p = s.players[id]!;
  p.teamId = null; p.contract = null;
  const right: ProfileDraftRight = { id, teamId: s.user!.teamId, draftYear: 2026, selectedOn: '2026-10-22', overall: 1, round: 1,
    kind: 'registered', pathway: 'ordinary', expiresOn: '2027-03-31', state: 'held', bonus: 1000,
    ...(state === 'unagreed' ? {} : { agreedBonus: 1000 }), ...(state === 'refused' ? { refusedOn: '2026-11-04' } : {}) };
  s.profileDraftRights = { [id]: right }; s.profileCalendar!.date = '2026-12-02';
  return right;
}

it('shows held rights, budget/deadline/reason and retries only an existing agreement without clearing another decision', () => {
  const s = fixture(), right = heldRight(s), onAct = vi.fn();
  s.pending = { kind: 'roster', candidates: [], release: 0, limit: 70, retentionYear: 2026 };
  const tree = HeldRookieRights({ league: s, onPlayer: vi.fn(), onAct });
  expect(text(tree)).toContain(right.expiresOn); expect(text(tree)).toContain(profileAdminText('agreed'));
  nodes(tree).find((n) => n.type === 'button' && text(n) === profileAdminText('retry'))!.props.onClick();
  expect(onAct).toHaveBeenCalledWith({ kind: 'retryDraftRight', id: right.id });
  const pending = s.pending, fund = s.user!.fund;
  apply(s, onAct.mock.calls[0]![0]); expect(right.state).toBe('signed'); expect(s.user!.fund).toBe(fund - 1000); expect(s.pending).toBe(pending);
  apply(s, { kind: 'retryDraftRight', id: right.id }); expect(s.user!.fund).toBe(fund - 1000);
});

it.each(['ko', 'en', 'ja'] as const)('keeps both rookie contract pathways closed until publication, including direct actions and reload in %s', (locale) => {
  setLocale(locale);
  for (const kind of ['registered', 'development'] as const) {
    const s = fixture(), right = heldRight(s); right.kind = kind;
    s.pending = { kind: 'roster', candidates: [], release: 0, limit: 70, retentionYear: 2026 };
    ensureNumbers(s);
    for (const date of ['2026-10-22', '2026-12-01']) {
      s.profileCalendar!.date = date;
      const tree = HeldRookieRights({ league: s, onPlayer: vi.fn(), onAct: vi.fn() });
      const button = nodes(tree).find((n) => n.type === 'button' && text(n) === profileAdminText('retry'))!;
      expect(button.props.disabled, `${kind}/${date}`).toBe(true);
      expect(text(tree)).toContain(profileAdminText('rightNotOpen', { from: '2026-12-02' }));
      const before = JSON.stringify(s);
      apply(s, { kind: 'retryDraftRight', id: right.id });
      expect(JSON.stringify(s), `${kind}/${date}`).toBe(before);
    }
    const restored = JSON.parse(JSON.stringify(s)) as LeagueState;
    restored.profileCalendar!.date = '2026-12-02';
    const tree = HeldRookieRights({ league: restored, onPlayer: vi.fn(), onAct: vi.fn() });
    expect(nodes(tree).find((n) => n.type === 'button' && text(n) === profileAdminText('retry'))!.props.disabled).toBe(false);
    const fund = restored.user!.fund, pending = restored.pending;
    apply(restored, { kind: 'retryDraftRight', id: right.id });
    expect(restored.profileDraftRights![right.id]).toMatchObject({ state: 'signed', signedOn: '2026-12-02' });
    expect(restored.user!.fund).toBe(fund - right.agreedBonus!);
    expect(restored.pending).toBe(pending);
    const signed = JSON.stringify(restored);
    apply(restored, { kind: 'retryDraftRight', id: right.id });
    expect(JSON.stringify(restored)).toBe(signed);
  }
});

it('does not reroll a refused offer or sign an unagreed/expired/unaffordable right through a direct action', () => {
  for (const status of ['refused', 'unagreed', 'expired', 'fund', 'other'] as const) {
    const s = fixture(), right = heldRight(s, status === 'refused' || status === 'unagreed' ? status : 'agreed');
    if (status === 'expired') s.profileCalendar!.date = '2027-04-01';
    if (status === 'fund') s.user!.fund = 0;
    if (status === 'other') right.teamId = s.teams[1]!.id;
    const fund = s.user!.fund;
    apply(s, { kind: 'retryDraftRight', id: right.id });
    expect(right.state, status).toBe('held'); expect(s.players[right.id]!.contract, status).toBeNull(); expect(s.user!.fund, status).toBe(fund);
  }
});

it('connects waiver claim/withdraw UI and Actions to the existing dated procedure without moving the clock', () => {
  const s = fixture(), from = s.teams[1]!.id, id = s.rosters[from]!.active[0]!, p = s.players[id]!;
  p.contract!.salaries = [{ season: 2026, amount: 440 }]; s.profileCalendar!.date = '2026-07-01';
  postProfileWaiver(s, id, '2026-07-01'); s.pending = { kind: 'roster', candidates: [], release: 0, limit: 70, retentionYear: 2026 };
  const onAct = vi.fn(), tree = ProfileWaivers({ league: s, onPlayer: vi.fn(), onAct });
  expect(text(tree)).toContain('2026-07-08'); expect(text(tree)).toContain('2026-07-04');
  nodes(tree).find((n) => n.type === 'button' && text(n) === profileAdminText('claim'))!.props.onClick();
  apply(s, onAct.mock.calls[0]![0]); expect(s.waivers![0]!.profile!.claims).toEqual([s.user!.teamId]);
  expect(p.teamId).toBe(from); expect(s.profileCalendar!.date).toBe('2026-07-01');
  const claimed = ProfileWaivers({ league: s, onPlayer: vi.fn(), onAct });
  expect(nodes(claimed).find((n) => n.type === 'button' && text(n) === profileAdminText('claimed'))!.props.disabled).toBe(true);
  s.user!.teamId = from; apply(s, { kind: 'waiverWithdraw', id });
  expect(s.waivers).toEqual([]); expect(p.teamId).toBe(from); expect(p.contract).not.toBeNull();
});

it('shows separate free-pool development contracts and a release action for owned registered players', () => {
  const s = fixture(), id = s.rosters[s.user!.teamId]!.futures.pop()!, p = s.players[id]!;
  noteProfileFreeContract(s, p, p.teamId!, '2026-11-30', 'nonrenewal'); p.teamId = null; p.contract = null; s.pool = [id]; s.profileCalendar!.date = '2026-12-02';
  const market = Market({ league: s, onPlayer: vi.fn(), onAct: vi.fn(), intent: { view: 'release' } });
  const component = named(market, 'Release'), tree = (component.type as Function)(component.props);
  const lists = nodes(tree).filter((n) => typeof n.type === 'function' && n.type.name === 'PickList');
  expect(text(lists[0]!.props.action(p))).toContain(profileAdminText('developmentSign'));
  const owned = s.players[s.rosters[s.user!.teamId]!.active[0]!]!;
  expect(text(lists[1]!.props.action(owned))).toContain(t('ui.market.release.e16b5dd5'));
});

it('uses yen input units in the FA form and omits the absent cap and military system', () => {
  const s = fixture(), p = s.players[s.rosters[s.user!.teamId]!.active[0]!]!;
  p.proSince = 2010; p.service.creditedSeasons = 8; p.service.military = 'pending'; p.scouting.current = 60;
  p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 1000 }] };
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  const market = openMarket(s, 2027); s.offseason.fa = market;
  s.pending = { kind: 'faRound', round: 0, day: 0, date: '2026-11-09' };
  hooks.ui = 'legacy';
  const tree = FaMarket({ league: s, onSubmit: vi.fn(), onPlayer: vi.fn() });
  const panel = named(tree, 'TalkPanel'); expect(panel).toBeDefined();
  hooks.slots = []; hooks.at = 0;
  const rendered = (panel.type as Function)(panel.props);
  const fields = nodes(rendered).filter((n) => typeof n.type === 'function' && n.type.name === 'MoneyField');
  expect(fields.map((n) => n.props.label)).toEqual([profileMoneyLabel('faBonus'), profileMoneyLabel('faAnnual'), profileMoneyLabel('faOptions')]);
  expect(nodes(rendered).some((n) => n.props.class === 'tag unserved')).toBe(false);
  expect(text(rendered)).not.toContain('샐러리캡');
  const onChange = vi.fn(); hooks.slots = []; hooks.at = 0;
  const inputTree = (fields[1]!.type as Function)({ ...fields[1]!.props, value: 1000, onChange });
  nodes(inputTree).find((n) => n.type === 'input')!.props.onInput({ currentTarget: { value: '0.125' } });
  expect(onChange).toHaveBeenCalledWith(1250);
  for (const locale of ['en', 'ja'] as const) { setLocale(locale); expect(profileMoneyLabel('faAnnual')).toContain(locale === 'en' ? '¥100 million' : '億円'); }
});


it('uses policy cash increments and legal foreign-player choices in the NPB trade builder', () => {
  const s = fixture(), home = s.user!.teamId, id = s.rosters[home]!.active[0]!, p = s.players[id]!;
  p.proSince = 2020; p.origin.kind = 'foreign';
  const market = Market({ league: s, onPlayer: vi.fn(), onAct: vi.fn() });
  const component = named(market, 'Trade'); hooks.slots = []; hooks.at = 0;
  const tree = (component.type as Function)(component.props);
  const out = nodes(tree).find((n) => n.type === 'label' && text(n).includes(profileAdminText('cashOut')))!;
  const values = nodes(out).filter((n) => n.type === 'option').map((n) => n.props.value);
  expect(values[0]).toBe(0); expect(values[1]).toBe(1000); expect(values.at(-1)).toBe(100000);
  const lists = nodes(tree).filter((n) => typeof n.type === 'function' && n.type.name === 'PickList');
  expect(lists[0]!.props.players.map((player: { id: string }) => player.id)).toContain(id);
});
