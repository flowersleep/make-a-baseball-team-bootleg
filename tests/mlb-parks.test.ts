import { expect, it } from 'vitest';
import { fenceAt, refine } from '../src/league/layout';
import { MLB_BASE_IDS, mlbClubs } from '../src/rules/profiles/mlb-clubs';
import { MLB_CITIES } from '../src/rules/profiles/mlb-cities';
import { MLB_CLUB_DATA } from '../src/rules/profiles/mlb-club-data';
import { MLB_LAYOUTS, MLB_NEUTRAL, MLB_PARK_EVIDENCE, MLB_DOME_CLUBS, mlbParkLayouts, mlbNeutralParkLayout, mlbParkHasRoof } from '../src/rules/profiles/mlb-parks';
import { MLB_CLIMATE_DATA, MLB_WEATHER } from '../src/rules/profiles/mlb-weather';
import source from '../src/rules/profiles/mlb-park-data.json';

it('covers exactly the thirty home venues with metre geometry from the five 2026 source samples', () => {
  expect(Object.keys(MLB_LAYOUTS).sort()).toEqual([...MLB_BASE_IDS].sort());
  expect(Object.keys(MLB_PARK_EVIDENCE).sort()).toEqual([...MLB_BASE_IDS].sort());
  expect(new Set(Object.values(MLB_LAYOUTS).map((layout) => JSON.stringify(layout))).size).toBe(30);
  const metre = (feet: number) => Math.round(feet * 0.3048 * 10) / 10;
  for (const row of source.parks) {
    expect(row.distFeet).toHaveLength(5); expect(row.wallFeet).toHaveLength(5);
    const layout = MLB_LAYOUTS[row.id]!;
    expect(layout).toEqual({ dist: row.distFeet.map(metre), wall: row.wallFeet.map(metre) });
    expect(layout.dist.every((value) => Number.isFinite(value) && value >= 85 && value <= 140)).toBe(true);
    expect(layout.wall.every((value) => Number.isFinite(value) && value > 0 && value <= 15)).toBe(true);
    const evidence = MLB_PARK_EVIDENCE[row.id]!;
    expect(evidence.referenceSeason).toBe(2026); expect(evidence.venueId).toBe(row.venueId);
    expect(evidence.distanceEvidence[1]).toBe('published-gap-at-model-angle');
    expect(evidence.distanceEvidence[3]).toBe('published-gap-at-model-angle');
    expect(evidence.sourceUrls.every((url) => /^https:\/\/(baseballsavant|statsapi)\.mlb\.com\//.test(url))).toBe(true);
  }
});

it('uses current source geometry instead of stale venue fieldInfo or deepest-point substitutions', () => {
  expect(MLB_LAYOUTS['mlb-det']!.dist[2]).toBe(125.6); // 412 ft, not the old API's 420 ft.
  expect(MLB_LAYOUTS['mlb-sea']!.dist[2]).toBe(122.2); // 401 ft, not the old API's 405 ft.
  expect(MLB_LAYOUTS['mlb-bos']).toEqual({ dist: [94.2, 105.2, 118.3, 115.2, 91.1], wall: [11.3, 11.3, 5.2, 1.2, 1.2] });
  expect(MLB_LAYOUTS['mlb-kc']!.dist).toEqual([99.1, 117, 125, 117, 99.4]);
  // A sourced 3 ft wall is preserved, not silently raised to the editor's 1 m minimum.
  expect(MLB_LAYOUTS['mlb-laa']!.wall[0]).toBe(0.9); expect(MLB_LAYOUTS['mlb-lan']!.wall[4]).toBe(0.9);
  expect(fenceAt(MLB_LAYOUTS['mlb-sf']!, 45).wall).toBeCloseTo(7.3, 10);
});

it('keeps one immutable cache table and expansion default while editable copies remain independent', () => {
  expect(mlbParkLayouts()).toBe(mlbParkLayouts()); expect(MLB_CLUB_DATA.layouts()).toBe(MLB_LAYOUTS);
  expect(mlbNeutralParkLayout()).toBe(MLB_NEUTRAL); expect(MLB_CLUB_DATA.neutralLayout()).toBe(MLB_NEUTRAL);
  expect(Object.isFrozen(MLB_LAYOUTS)).toBe(true);
  for (const layout of [...Object.values(MLB_LAYOUTS), MLB_NEUTRAL]) {
    expect(Object.isFrozen(layout)).toBe(true); expect(Object.isFrozen(layout.dist)).toBe(true); expect(Object.isFrozen(layout.wall)).toBe(true);
    const before = JSON.stringify(layout), editable = refine(layout); editable.dist[0] = 99; editable.wall[0] = 4;
    expect(JSON.stringify(layout)).toBe(before);
  }
  expect(MLB_NEUTRAL).toEqual({ dist: [100, 116, 122, 116, 100], wall: [3, 3, 3, 3, 3] });
  expect(MLB_LAYOUTS.new).toBeUndefined(); expect(MLB_LAYOUTS.rival).toBeUndefined();
});

it('sets the eight sourced covered parks without deriving a roof from an editable name', () => {
  expect(MLB_DOME_CLUBS).toEqual(['mlb-ari', 'mlb-hou', 'mlb-mia', 'mlb-mil', 'mlb-sea', 'mlb-tb', 'mlb-tex', 'mlb-tor']);
  for (const club of mlbClubs()) expect(club.stadium.size === 'dome').toBe(mlbParkHasRoof(club.id));
  const club = mlbClubs().find((team) => team.id === 'mlb-tb')!; club.stadium.name = 'User edited';
  expect(club.stadium.size).toBe('dome'); expect(MLB_CLIMATE_DATA.domeClubIds).toBe(MLB_DOME_CLUBS);
  expect(mlbParkHasRoof('new')).toBe(false); expect(mlbParkHasRoof('rival')).toBe(false);
});

it('provides complete geographic metadata while explicitly disabling weather schedule changes', () => {
  expect(MLB_WEATHER).toBeNull(); expect(MLB_CLUB_DATA.weather).toBe(MLB_CLIMATE_DATA);
  expect(Object.keys(MLB_CLIMATE_DATA.clubZones).sort()).toEqual([...MLB_BASE_IDS].sort());
  expect(Object.keys(MLB_CLIMATE_DATA.cityZones).sort()).toEqual(MLB_CITIES.map((city) => city.id).sort());
  for (const zone of [...Object.values(MLB_CLIMATE_DATA.clubZones), ...Object.values(MLB_CLIMATE_DATA.cityZones), MLB_CLIMATE_DATA.defaultZone]) {
    expect(MLB_CLIMATE_DATA.zones[zone]).toEqual({ rain: 1, heat: 1, snow: 1 });
  }
});
