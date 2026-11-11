import { afterEach, describe, expect, it, vi } from 'vitest';
const gate = vi.hoisted(() => ({ enabled: true }));
vi.mock('../src/content/flags', () => ({ clubContentEnabled: () => gate.enabled }));
import { actCampus, campusActionProblem, campusExtras, campusNewUpkeep, syncCampus, viewCampus } from '../src/league/club-campus';
import { facilityOptions, startFacility, openFacilities } from '../src/league/facilities';
import { contentMoney } from '../src/content/money';
import { validCampus } from '../src/content/campus/validate';
import { leaseUpkeep } from '../src/content/campus/land';
import type { LeagueState } from '../src/league/state';
import { withEra, setEra } from '../src/league/era';
import { profileOf, registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';

function state() {
  return { year: 2030, era: 0, phase: 'offseason', offseason: { year: 2030 },
    user: { teamId: 'user', fund: 1e8, ledger: [], settings: {}, facilities: { gym: 1 } } } as unknown as LeagueState;
}
const pitch = { op: 'build', building: 'pitchLab', site: 'stadium', x: 9, y: 1, turned: false } as const;
afterEach(() => { setEra(null); gate.enabled = true; });

describe('campus approved runtime behind C8 gate', () => {
  it('leaves old state untouched while disabled and rejects write actions', () => {
    gate.enabled = false;
    const s = state(), before = JSON.stringify(s);
    syncCampus(s);
    expect(campusActionProblem(s,pitch)).toBe('disabled');
    expect(() => actCampus(s,pitch)).toThrow();
    expect(campusExtras(s)).toEqual({});
    expect(JSON.stringify(s)).toBe(before);
  });
  it('shares one construction slot and opens new buildings at the stated season', () => {
    const s = state(); actCampus(s,pitch);
    expect(s.user!.fund).toBe(1e8-70000);
    expect(s.user!.ledger[0]).toMatchObject({ amount: -70000, capital: true });
    expect(campusExtras(s)['growth.pitching'] ?? 0).toBe(0);
    expect(campusNewUpkeep(s)).toEqual({ ballpark: 0, training: 0 });
    expect(facilityOptions(s).every(row => row.blocked)).toBe(true);
    expect(() => startFacility(s,'premium')).toThrow();
    openFacilities(s,2031); s.year = 2031; s.offseason!.year = 2031;
    expect(campusExtras(s)['growth.pitching']).toBe(.03);
    expect(campusNewUpkeep(s).ballpark).toBe(6000);
    startFacility(s,'premium');
    expect(campusActionProblem(s,{ ...pitch, building: 'visionLab' })).toBe('busy');
  });
  it('reserves empty original facility plots and preserves levels through rearrangement and damage', () => {
    const s = state();
    expect(campusActionProblem(s,{ ...pitch, x: 1, y: 3 })).toBe('reserved');
    actCampus(s,{ op: 'move', building: 'gym', site: 'stadium', x: 9, y: 1, turned: false });
    expect(campusActionProblem(s,{ ...pitch, building: 'visionLab', x:3, y:6 })).toBe('reserved');
    const fund = s.user!.fund;
    startFacility(s,'gym'); openFacilities(s,2031);
    expect(s.user!.campus!.placements.find(p => p.building === 'gym')).toMatchObject({ x: 9, y: 1, level: 2 });
    expect(fund-s.user!.fund).toBe(800000);
    s.year = 2031; s.user!.facilities!.gym = 1; syncCampus(s);
    expect(s.user!.campus!.placements.find(p => p.building === 'gym')?.level).toBe(1);
    expect(validCampus(s.user!.campus)).toBe(true);
  });
  it('buys land once and uses L5 without renewal or duplicate rent after returning it', () => {
    const s = state();
    actCampus(s,{op:'buy',site:'stadium',x:10,y:1});
    expect(s.user!.fund).toBe(1e8-7000);
    expect(() => actCampus(s,{op:'buy',site:'stadium',x:10,y:1})).toThrow();
    actCampus(s,{op:'lease',site:'stadium',x:9,y:6});
    expect(leaseUpkeep(s.user!.campus!,2030)).toBe(0);
    expect(leaseUpkeep(s.user!.campus!,2031)).toBe(350);
    actCampus(s,{...pitch,building:'cafe',x:9,y:6});
    expect(campusActionProblem(s,{op:'return',site:'stadium',x:9,y:6})).toBe('land');
    openFacilities(s,2031);s.year=2031;s.offseason!.year=2031;
    actCampus(s,{...pitch,op:'move',building:'cafe',x:10,y:1});
    actCampus(s,{op:'return',site:'stadium',x:9,y:6});
    expect(leaseUpkeep(s.user!.campus!,2031)).toBe(350);
    expect(leaseUpkeep(s.user!.campus!,2032)).toBe(0);
    expect(validCampus(JSON.parse(JSON.stringify(s.user!.campus)))).toBe(true);
  });
  it.each(['kbo','npb','mlb'] as const)('converts new prices and rent with %s currency', league => {
    const restore = league === 'kbo' ? () => {} : registerProfileForTest(league === 'npb' ? NPB_PROFILE : MLB_PROFILE);
    try { withEra({league,era:0}, () => {
      const c=profileOf(league).currency;
      expect(contentMoney(70000)).toBe((c.roundStored ?? Math.round)(70000/.14*c.storagePerUSD));
      const s=state();actCampus(s,pitch);
      expect(s.user!.ledger[0]!.amount).toBe(-contentMoney(70000));
      expect(validCampus(s.user!.campus)).toBe(true);
    }); } finally { restore(); }
  });
  it('rejects malformed coordinates, overlapping buildings and invalid leases after JSON loading', () => {
    const campus=viewCampus(state());
    expect(validCampus(campus)).toBe(true);
    for(const change of [
      (c: typeof campus) => {c.placements[0]!.x=Infinity;},
      (c: typeof campus) => {c.placements[1]!.x=4;c.placements[1]!.y=2;},
      (c: typeof campus) => {c.leases=[{cell:'stadium:1,1',from:2031}];},
      (c: typeof campus) => {c.parts={fake:1};},
    ]) {const copy=structuredClone(campus);change(copy);expect(validCampus(copy)).toBe(false);}
  });
});
