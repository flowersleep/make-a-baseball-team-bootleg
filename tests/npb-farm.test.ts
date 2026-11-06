import { expect, it } from 'vitest';
import { NPB_CLUBS } from '../src/rules/profiles/npb-clubs';
import { NPB_FARM_BASE_GROUPS, NPB_FARM_EXPANDED_COUNTS, npbFarmGroups } from '../src/rules/profiles/npb-farm';
import type { NpbFarmGroupId } from '../src/rules/profiles/npb-farm';

const baseIds = NPB_CLUBS.map((club) => club.id);
const expandedIds = [...baseIds, 'user-club', 'cpu-club'];

it('preserves the official twelve affiliated farm placements with no farm-only clubs', () => {
  const groups = npbFarmGroups(baseIds);
  expect(groups).toEqual([
    { id: 'east', teamIds: ['npb-c05', 'npb-p04', 'npb-p05', 'npb-p06'] },
    { id: 'central', teamIds: ['npb-c01', 'npb-c03', 'npb-c06', 'npb-p03'] },
    { id: 'west', teamIds: ['npb-c02', 'npb-c04', 'npb-p01', 'npb-p02'] },
  ]);
  expect(Object.keys(NPB_FARM_BASE_GROUPS).sort()).toEqual([...baseIds].sort());
  expect(groups.flatMap((group) => group.teamIds).sort()).toEqual([...baseIds].sort());
});

it('adds exactly one explicitly assigned East and Central affiliate for the approved 5/5/4 expansion', () => {
  const assignments = { 'user-club': 'east', 'cpu-club': 'central' } as const;
  const groups = npbFarmGroups(expandedIds, assignments);
  for (const group of groups) expect(group.teamIds).toHaveLength(NPB_FARM_EXPANDED_COUNTS[group.id]);
  expect(groups[0]!.teamIds.at(-1)).toBe('user-club');
  expect(groups[1]!.teamIds.at(-1)).toBe('cpu-club');
  expect(groups[2]).toEqual(npbFarmGroups(baseIds)[2]);
  expect(npbFarmGroups([...expandedIds].reverse(), assignments)).toEqual(groups);
  const swapped = npbFarmGroups(expandedIds, { 'user-club': 'central', 'cpu-club': 'east' });
  expect(swapped[0]!.teamIds.at(-1)).toBe('cpu-club');
  expect(swapped[1]!.teamIds.at(-1)).toBe('user-club');
});

it('requires explicit assignments and rejects geography choices that conflict with fixed group quotas', () => {
  expect(() => npbFarmGroups(expandedIds)).toThrow(/explicit/);
  expect(() => npbFarmGroups(expandedIds, { 'user-club': 'east' })).toThrow(/explicit/);
  expect(() => npbFarmGroups(expandedIds, { 'user-club': 'west', 'cpu-club': 'east' })).toThrow(/East 5, Central 5 and West 4/);
  expect(() => npbFarmGroups(expandedIds, { 'user-club': 'central', 'cpu-club': 'central' })).toThrow(/East 5, Central 5 and West 4/);
  expect(() => npbFarmGroups(baseIds, { 'npb-c01': 'east' })).toThrow(/conflicts/);
});

it('rejects missing parents, duplicates, extra clubs and malformed assignment data', () => {
  expect(() => npbFarmGroups([...baseIds.slice(1), 'replacement'])).toThrow(/retain every base/);
  expect(() => npbFarmGroups([...baseIds, 'thirteenth'])).toThrow(/12 or 14/);
  expect(() => npbFarmGroups([...baseIds.slice(1), baseIds[1]!])).toThrow(/unique/);
  expect(() => npbFarmGroups([...baseIds, ' ', 'cpu-club'])).toThrow(/nonempty/);
  expect(() => npbFarmGroups(baseIds, { absent: 'east' })).toThrow(/absent/);
  expect(() => npbFarmGroups(expandedIds, { 'user-club': 'unknown' as NpbFarmGroupId, 'cpu-club': 'central' })).toThrow(/Unknown/);
  expect(() => npbFarmGroups([...baseIds, 'constructor', 'cpu-club'], { 'cpu-club': 'central' })).toThrow(/explicit/);
});

it('returns fresh group arrays without mutating input or the base grouping', () => {
  const beforeIds = [...baseIds], beforeGroups = { ...NPB_FARM_BASE_GROUPS };
  const first = npbFarmGroups(baseIds);
  first[0]!.teamIds.pop(); first.reverse();
  expect(npbFarmGroups(baseIds)[0]!.teamIds).toHaveLength(4);
  expect(baseIds).toEqual(beforeIds);
  expect(NPB_FARM_BASE_GROUPS).toEqual(beforeGroups);
});
