import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import type { LeagueState } from '../src/league/state';
import { pitchFeed } from '../src/league/pitchfeed';
import { leagueId, setEra, withEra } from '../src/league/era';
import { layoutOf } from '../src/league/layout';
import { setLocale } from '../src/i18n';
import { loadLocale } from '../src/i18n/runtime';
import { MatchRelay } from '../src/match/MatchRelay';
import { FieldStage } from '../src/match/FieldStage';
import { relayDomesticBox, relayFacts, relayPitchState, relayText } from '../src/match/relay-context';

const screen = vi.hoisted(() => ({ at: 0 }));
vi.mock('preact/hooks', () => ({
  useState: (initial: unknown) => [initial === 0 ? screen.at : typeof initial === 'function' ? initial() : initial, vi.fn()],
  useEffect: () => undefined, useMemo: (fn: () => unknown) => fn(),
  useRef: (current: unknown) => ({ current }),
}));
// Inspect the actual MatchRelay component boundary without loading WebGL or starting timers.
vi.mock('../src/match/FieldStage', () => ({ FieldStage: () => null }));
vi.mock('../src/match/renderer', () => ({ renderer: () => { throw new Error('Unexpected renderer work in the component-boundary test'); } }));
vi.mock('../src/ui/display', () => ({ markWatched: vi.fn() }));

function fixture(): { id: string; state: LeagueState; source: Record<string, unknown> } {
  const saved = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/npb-exhibition-relay.json.gz', import.meta.url))).toString('utf8'));
  // This focused recorded-box fixture omits season totals. C7 must render no season caption;
  // supply the empty required state container, without inventing any player's statistics.
  saved.state.lines = {};
  return saved;
}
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

beforeAll(async () => { await Promise.all([loadLocale('en'), loadLocale('ja')]); });
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra(null); setLocale('ko'); screen.at = 0; });
afterEach(() => { setEra(null); setLocale('ko'); vi.unstubAllEnvs(); });

it('projects only the selected actual exhibition box and preserves every underlying saved object', () => {
  const { id, state: s, source } = fixture(), before = JSON.stringify(s), box = s.exhibition!.boxes[id]!;
  expect(source).toMatchObject({ sha256: 'a07b7281b30398a281edd7c57a595474bdd469077c58ba36e41feaf5f59cc662', globalBoxCount: 0, exhibitionBoxCount: 7, exhibitionScoreCount: 7, pbpGameCount: 1 });
  expect(id).toBe('2027-ex-0-3'); expect(Object.keys(s.boxes!)).toEqual([]);
  expect(box).toMatchObject({ home: 'new', away: 'npb-p01', date: '2027-03-14', rhe: [[12, 13, 0], [0, 5, 2]] });
  expect(relayDomesticBox(s, id)).toBe(box);
  const projected = relayPitchState(s, id);
  expect(projected).not.toBe(s); expect(Object.keys(projected.boxes!)).toEqual([id]);
  expect(projected.boxes![id]).toBe(box); expect(projected.exhibition).toBe(s.exhibition);
  expect(projected.pbp).toBe(s.pbp); expect(projected.players).toBe(s.players); expect(projected.teams).toBe(s.teams);
  expect(JSON.stringify(s)).toBe(before);
  const global = { ...s, boxes: { [id]: box } };
  expect(relayPitchState(global, id)).toBe(global);
  const other = { ...box, id: 'unrequested-game' }, archived = { ...box, id: 'archived-game' };
  const multiple = { ...s, boxes: { [archived.id]: archived }, exhibition: { ...s.exhibition!, boxes: { [id]: box, [other.id]: other } } };
  const single = relayPitchState(multiple, id);
  expect(Object.keys(single.boxes!).sort()).toEqual([archived.id, id].sort());
  expect(single.boxes![archived.id]).toBe(archived); expect(multiple.boxes).toEqual({ [archived.id]: archived });
  expect(relayPitchState(s, 'missing-game')).toBe(s);
  const unknownHome = { ...s, exhibition: { ...s.exhibition!, boxes: { [id]: { ...box, home: 'unrecorded-national-side' } } } };
  expect(relayDomesticBox(unknownHome, id)).toBeUndefined(); expect(relayPitchState(unknownHome, id)).toBe(unknownHome);
  const kbo = { ...s, league: 'kbo' as const };
  expect(relayDomesticBox(kbo, id)).toBeUndefined(); expect(relayPitchState(kbo, id)).toBe(kbo);
});

it('runs the frozen pitch feed with the actual home park while keeping pitches, results, traces and source RNG inputs unchanged', () => {
  const { id, state: s } = fixture(), before = JSON.stringify(s);
  const legacy = withEra(s, () => pitchFeed(s, id))!;
  const projected = relayPitchState(s, id), frames = withEra(s, () => pitchFeed(projected, id))!;
  const home = s.teams.find((team) => team.id === s.exhibition!.boxes[id]!.home)!;
  const expectedLayout = withEra(s, () => layoutOf(home));
  expect(legacy.length).toBeGreaterThan(0); expect(legacy.every((frame) => frame.park === undefined)).toBe(true);
  expect(frames).toHaveLength(legacy.length); expect(frames.every((frame) => frame.park === expectedLayout)).toBe(true);
  // Park-aware hit distance is an intended display correction; pitches/text/results/trace must stay identical.
  const stable = (items: typeof frames) => items.map(({ park: _park, hit: _hit, ...frame }) => frame);
  expect(stable(frames)).toEqual(stable(legacy));
  expect(frames.at(-1)!.score).toEqual([12, 0]);
  expect(relayFacts(s, id, frames.at(-1)!, true)).toMatchObject({ currentParkOnly: true, terminal: 'complete' });
  expect(withEra(s, () => pitchFeed(relayPitchState(s, id), id))).toEqual(frames);
  expect(JSON.stringify(s)).toBe(before); expect(leagueId()).toBe('kbo');
  // Existing global-box games keep the exact state object and the original feed output.
  const ordinary = { ...s, boxes: { [id]: s.exhibition!.boxes[id]! } };
  expect(relayPitchState(ordinary, id)).toBe(ordinary);
  expect(withEra(ordinary, () => pitchFeed(relayPitchState(ordinary, id), id))).toEqual(withEra(ordinary, () => pitchFeed(ordinary, id)));
});

it.each(['ko', 'en', 'ja'] as const)('passes actual exhibition park/capacity/colors and the recorded terminal label through MatchRelay (%s)', (locale) => {
  const { id, state: s } = fixture(), box = s.exhibition!.boxes[id]!;
  const home = s.teams.find((team) => team.id === box.home)!, away = s.teams.find((team) => team.id === box.away)!;
  // A display-only edited-park variant makes an accidental fallback observable. The fixture bytes stay original.
  home.stadium.layout = { dist: [96, 114, 126, 118, 101], wall: [2, 3, 4, 5, 6] };
  const before = JSON.stringify(s); setLocale(locale);
  const frames = withEra(s, () => pitchFeed(relayPitchState(s, id), id))!;
  screen.at = frames.length - 1;
  const tree = MatchRelay({ league: s, id, away: away.short, home: home.short, ours: true });
  const all = nodes(tree), field = all.find((node) => node.type === FieldStage)!;
  expect(field).toBeDefined(); expect(field.props.frame.park).toBe(home.stadium.layout);
  expect(field.props.capacity).toBe(35000); expect(field.props.homeColor).toBe('#0f6e8c'); expect(field.props.awayColor).toBe('#91587c');
  expect(all.find((node) => node.props.class === 'match-team home')!.props.style['--club-color']).toBe(home.color);
  expect(all.find((node) => node.props.class === 'match-team')!.props.style['--club-color']).toBe(away.color);
  expect(text(all.find((node) => node.props.class === 'match-inning'))).toContain(relayText('complete', locale));
  expect(text(tree)).toContain(relayText('currentPark', locale));
  expect(JSON.stringify(s)).toBe(before); expect(leagueId()).toBe('kbo');
});
