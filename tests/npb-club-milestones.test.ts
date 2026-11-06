import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import { setLocale, t } from '../src/i18n';
import { setEra } from '../src/league/era';
import type { LeagueState, UserClub } from '../src/league/state';
import { MyClub } from '../src/ui/MyClub';
import { profileClubMilestones } from '../src/ui/profile-club-milestones';
import labels from '../src/i18n/profiles/npb-club-milestones.json';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

const display = vi.hoisted(() => ({ ui: 'new' }));
vi.mock('preact/hooks', () => ({
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, vi.fn()],
  useEffect: () => undefined, useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn, useRef: (current: unknown) => ({ current }),
}));
vi.mock('../src/ui/useDisplay', () => ({ useUi: () => display.ui, useDark: () => false }));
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
function fixture(prep: boolean): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState, team = s.teams[0]!;
  team.founded = 2026;
  s.user = { teamId: team.id, firstTeamYear: prep ? 2028 : 2027, fund: 1_000_000, payrollBudget: 1_000_000, ledger: [], log: [],
    settings: { name: 'T', short: 'T', color: '#123456', cityId: 'shizuoka', parentType: 'midsize', parentName: 'T', stadium: 'existing', promotion: prep ? 'futures' : 'immediate', difficulty: 'normal', scenario: null } } as UserClub;
  return s;
}
function renderedSteps(s: LeagueState, ui: string): string[] {
  display.ui = ui;
  const club = MyClub({ league: s, onPlayer: vi.fn(), onAct: vi.fn() });
  const view = nodes(club).find((node) => typeof node.type === 'function' && node.type.name === (ui === 'new' ? 'NextOverview' : 'Overview'))!;
  const rendered = (view.type as (props: Record<string, any>) => unknown)(view.props);
  const list = nodes(rendered).find((node) => node.type === 'ol' && node.props.class === 'stepper')!;
  return nodes(list.props.children).filter((node) => node.type === 'li').map(text);
}
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); setLocale('ko'); });
afterEach(() => { setEra(null); setLocale('ko'); vi.unstubAllEnvs(); });

it.each(['ko', 'en', 'ja'] as const)('shows founding-year 12/2 distribution before the preparation season in both UI layouts (%s)', (locale) => {
  setLocale(locale);
  for (const prep of [false, true]) {
    const s = fixture(prep), before = JSON.stringify(s);
    const expected = profileClubMilestones(s)!;
    expect(expected.map((step) => step.year)).toEqual(prep ? [2026, 2026, 2026, 2027, 2028] : [2026, 2026, 2026, 2027]);
    expect(expected[2]!.label).toBe(labels.distribution[locale].replace('{date}', '2026-12-02'));
    for (const ui of ['old', 'new']) {
      const steps = renderedSteps(s, ui);
      expect(steps).toHaveLength(expected.length);
      expected.forEach((step, index) => { expect(steps[index]).toContain(String(step.year)); expect(steps[index]).toContain(step.label); });
      expect(steps.join(' ')).not.toContain(t('ui.myClub.steps.label.0b486138'));
    }
    expect(JSON.stringify(s)).toBe(before);
  }
});

it("uses a persisted distribution year after the clock advances and does not use another club's old distribution", () => {
  const s = fixture(true), team = s.teams[0]!;
  s.year = 2027;
  s.profileDistribution = { year: 2026, clubs: [], newcomers: [team.id, 'companion'], protected: {}, round: 1, turn: 0, used: [], picks: [], done: true };
  team.founded = 2025;
  expect(profileClubMilestones(s)![2]).toEqual({ year: 2026, label: '분배 드래프트 (2026-12-02)' });
  s.profileDistribution.newcomers = ['other', 'companion'];
  expect(profileClubMilestones(s)![2]).toEqual({ year: 2025, label: '분배 드래프트 (2025-12-02)' });
});

it('leaves legacy KBO milestones to the unchanged callers without altering state', () => {
  const s = fixture(true); s.league = 'kbo'; setEra(null);
  const before = JSON.stringify(s);
  expect(profileClubMilestones(s)).toBeNull();
  expect(JSON.stringify(s)).toBe(before);
});
