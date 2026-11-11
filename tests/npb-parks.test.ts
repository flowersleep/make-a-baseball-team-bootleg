import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { layoutOf, layoutEffects, checkLayout } from '../src/league/layout';
import { NPB_CLUBS, npbClubs } from '../src/rules/profiles/npb-clubs';
import { NPB_CLUB_DATA } from '../src/rules/profiles/npb-club-data';
import { NPB_LAYOUTS, NPB_NEUTRAL, NPB_PARK_EVIDENCE } from '../src/rules/profiles/npb-parks';
import { KBO_LAYOUTS } from '../src/rules/profiles/kbo-parks';
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

it('uses twelve complete, distinct profile references and labels every invented geometry point', () => {
  const ids = NPB_CLUBS.map((club) => club.id).sort();
  expect(Object.keys(NPB_LAYOUTS).sort()).toEqual(ids); expect(Object.keys(NPB_PARK_EVIDENCE).sort()).toEqual(ids);
  expect(new Set(Object.values(NPB_LAYOUTS).map((layout) => JSON.stringify(layout))).size).toBeGreaterThan(8);
  for (const id of ids) {
    expect(checkLayout(NPB_LAYOUTS[id]!)).toBeNull();
    expect(NPB_PARK_EVIDENCE[id]!.distanceEvidence).toHaveLength(5); expect(NPB_PARK_EVIDENCE[id]!.wallEvidence).toHaveLength(5);
  }
  expect(NPB_LAYOUTS['npb-c03']).toEqual({ dist: [100, 110, 122, 110, 100], wall: [3.6, 3.6, 3.6, 3.6, 3.6] });
  expect(NPB_LAYOUTS['npb-p04']!.dist).toEqual([100.1, 110, 122, 112, 100.1]);
  expect(NPB_PARK_EVIDENCE['npb-p04']!.wallEvidence[2]).toBe('game-assumption');
  expect(NPB_PARK_EVIDENCE['npb-p01']!.wallEvidence.every((kind) => kind === 'game-assumption')).toBe(true);
  expect(NPB_LAYOUTS['npb-c04']!.dist[0]).not.toBe(NPB_LAYOUTS['npb-c04']!.dist[4]);
  expect(NPB_LAYOUTS['npb-p06']!.dist[0]).not.toBe(NPB_LAYOUTS['npb-p06']!.dist[4]);
});

it('keeps the immutable layout singleton and honors edits and the two fictional expansion defaults', () => {
  expect(NPB_CLUB_DATA.layouts()).toBe(NPB_CLUB_DATA.layouts()); expect(Object.isFrozen(NPB_LAYOUTS)).toBe(true);
  const base = npbClubs()[0]!;
  expect(layoutOf(base)).toBe(NPB_LAYOUTS[base.id]);
  const edit = { dist: [99, 114, 121, 113, 98], wall: [4, 3, 3, 3, 4] };
  expect(layoutOf({ ...base, stadium: { ...base.stadium, layout: edit } })).toBe(edit);
  for (const id of ['user-expansion-park', 'ai-expansion-park']) {
    expect(layoutOf({ ...base, id })).toBe(NPB_NEUTRAL);
  }
  const original = JSON.stringify(NPB_LAYOUTS), effect = layoutEffects(NPB_LAYOUTS['npb-c03']!);
  expect(Object.values(effect).every(Number.isFinite)).toBe(true);
  setEra(null); expect(Object.values(layoutEffects(KBO_LAYOUTS.lg!)).every(Number.isFinite)).toBe(true);
  setEra({ league: 'npb' }); expect(layoutEffects(NPB_LAYOUTS['npb-c03']!)).toEqual(effect);
  expect(JSON.stringify(NPB_LAYOUTS)).toBe(original);
});
