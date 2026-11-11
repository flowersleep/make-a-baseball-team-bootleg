import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import { Market } from '../src/ui/Market';
import { applyLocale } from '../src/i18n/runtime';
import { t } from '../src/i18n';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { developmentClass } from '../src/leagues/us/player-supply';
import { createProfileMinorSigning } from '../src/league/profile-service-contracts';
import type { UserClub } from '../src/league/state';

// Exercise the existing Market -> Release composition. Child-only tests cannot detect
// a correct MLB component accidentally hidden behind the NPB development-contract flag.
vi.mock('preact/hooks', () => ({
  useState: (value: unknown) => [typeof value === 'function' ? value() : value, vi.fn()],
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
const named = (tree: unknown, name: string) => nodes(tree).find(n => typeof n.type === 'function' && n.type.name === name);
let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(async () => { await applyLocale('ko', false); setEra(null); restore(); });
function fixture() {
  const s = createHistoryState('mlb-common-market');
  s.year = 2026; s.phase = 'offseason';
  const home = s.teams[0]!.id;
  s.profileCalendar = { year: 2026, date: '2026-12-01', completed: [] };
  s.user = { teamId: home, firstTeamYear: 2026, fund: 70_000, payrollBudget: 125_000,
    ledger: [], log: [], settings: { financePlan: 'standard' } } as unknown as UserClub;
  const p = developmentClass('mlb-common-market-player', 2026, 0)[0]!;
  p.teamId = home; p.status = 'active'; p.origin.kind = 'foreign';
  const signing = createProfileMinorSigning(s, p, home, '2026-01-15', 0);
  p.contract = signing.contract; p.profileMinorPayroll = signing.minorPayroll;
  s.players = { [p.id]: p }; s.pool = [];
  s.rosters[home] = { active: [], futures: [p.id], third: [] };
  return { s, p };
}

it.each(['ko', 'en', 'ja'] as const)('mounts MLB recruitment in the common market with no Korean conversion or nationality tab (%s)', async locale => {
  await applyLocale(locale, false);
  const { s, p } = fixture(), before = JSON.stringify(s), act = vi.fn();
  // Old foreign-tab links fall back to the same recruitment screen.
  const market = Market({ league: s, onAct: act, onPlayer: vi.fn(), intent: { view: 'foreign' } });
  expect(nodes(market).filter(n => n.type === 'button').some(n => n.props.children === t('ui.market.market.c49c1d92'))).toBe(false);
  expect(named(market, 'Foreign')).toBeUndefined();
  const release = named(market, 'Release')!;
  const tree = (release.type as Function)(release.props);
  for (const name of ['HeldRookieRights', 'ProfileRule5Returns', 'ProfileMlbDfaWaivers', 'ProfileInternationalMarket']) {
    expect(named(tree, name), name).toBeDefined();
  }
  expect(nodes(tree).some(n => n.type === 'p' && n.props.children === t('port.mlb.market.guide'))).toBe(true);
  const owned = nodes(tree).filter(n => typeof n.type === 'function' && n.type.name === 'PickList').at(-1)!;
  expect(owned.props.players.map((row: { id: string }) => row.id)).toContain(p.id);
  const action = owned.props.action(p) as Node;
  expect(action.props.children).toBe(t('ui.market.release.e16b5dd5'));
  expect(JSON.stringify(s)).toBe(before);
  expect(act).not.toHaveBeenCalled();
});
