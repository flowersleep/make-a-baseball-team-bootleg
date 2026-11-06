/* Club-content foundation (docs/CLUB-CONTENT-HANDOFF.md): the catalogs hold together and the pure rules behave.
   Nothing here touches the simulation; the golden file is not involved. */
import { describe, expect, it } from 'vitest';
import { BUILDINGS, SYNERGIES, buildingDef } from '../src/content/campus/catalog';
import { activeSynergies, campusEffects, placeProblem, place, starterCampus, touches, upkeepOf } from '../src/content/campus/layout';
import { pick, project, turn } from '../src/content/iso/iso';
import { CITY_PROJECTS, cityEffects, cityLayout, cityOpen, cityProblem } from '../src/content/city/districts';
import { EQUIPMENT, canRead, installProblem, scopesOf } from '../src/content/data/equipment';
import { SAVANT_VIEWS, viewOpen } from '../src/content/savant/views';
import { INVESTMENTS, dividendFor } from '../src/content/finance/investments';
import { answer, demand, winterOffers } from '../src/content/front/offers';
import { BOARD_EVENTS, DEADLINE, EXHIBITS, POLICIES, openOffers, reelOf, relationGraph, tradeShock } from '../src/content/systems/systems';

const unique = (ids: string[]) => new Set(ids).size === ids.length;

describe('campus', () => {
  it('has a unique catalog whose synergies name real buildings', () => {
    expect(unique(BUILDINGS.map((b) => b.id))).toBe(true);
    expect(BUILDINGS.length).toBeGreaterThanOrEqual(35);
    for (const s of SYNERGIES) { expect(() => buildingDef(s.a)).not.toThrow(); expect(() => buildingDef(s.b)).not.toThrow(); }
    for (const b of BUILDINGS) expect(b.levels.length).toBeGreaterThan(0);
  });

  it('places by the rules and sums effects, halving beside work in progress', () => {
    let s = starterCampus();
    expect(placeProblem(s, { building: 'ballpark', site: 'stadium', x: 0, y: 0, turned: false })).toBe('duplicate');
    expect(placeProblem(s, { building: 'pitchLab', site: 'stadium', x: 0, y: 0, turned: false })).toBe('offSite');
    expect(placeProblem(s, { building: 'pitchLab', site: 'stadium', x: 10, y: 1, turned: false })).toBe('notOwned');
    expect(placeProblem(s, { building: 'pitchLab', site: 'stadium', x: 5, y: 3, turned: false })).toBe('occupied');
    expect(placeProblem(s, { building: 'futuresPark', site: 'stadium', x: 1, y: 6, turned: false })).toBe('wrongSite');
    s = place(s, { building: 'pitchLab', site: 'stadium', x: 1, y: 3, turned: false }, 2030);
    s = place(s, { building: 'rehab', site: 'stadium', x: 2, y: 3, turned: false }, 2030);
    expect(touches(s.placements[2]!, s.placements[3]!)).toBe(true);
    expect(activeSynergies(s, 2031).map((x) => `${x.a}+${x.b}`)).toEqual(['pitchLab+rehab']);
    expect(campusEffects(s, 2031)['injury.length']).toBeCloseTo(-0.15);
    s = place(s, { building: 'motionLab', site: 'stadium', x: 1, y: 4, turned: false }, 2031);
    // The motion lab is two seasons of work: the pitch lab beside it gives half in 2032.
    expect(campusEffects(s, 2032)['growth.pitching']).toBeCloseTo(0.02);
    expect(campusEffects(s, 2033)['newPitch.success']).toBe(10 + 5);
    expect(upkeepOf(s)).toBe(6_000 + 5_000 + 8_000);
  });

  it('draws a turned map whose picking finds the cell back', () => {
    const view = { rot: 0, tile: 40, cx: 300, cy: 200 };
    for (const rot of [0, 1, 2, 3]) {
      const v = { ...view, rot };
      const [tx, ty] = turn(3.5, 2.5, 12, 10, rot);
      const tw = rot % 2 ? 10 : 12, td = rot % 2 ? 12 : 10;
      const [sx, sy] = project(tx, ty, 0, tw, td, v);
      expect(pick(sx, sy, { w: 12, d: 10 }, v)).toEqual([3, 2]);
    }
    expect(pick(-1000, -1000, { w: 12, d: 10 }, view)).toBeNull();
  });
});

describe('city', () => {
  it('opens at full ownership and sums ready projects', () => {
    expect(cityOpen({ stake: 0.9 })).toBe(false);
    const s = { stake: 1, goodwill: 40, projects: [{ id: 'plaza', readyIn: 2031 }, { id: 'shuttle', readyIn: 2033 }] };
    expect(cityProblem(s, 'station')).toBe('goodwill');
    expect(cityProblem({ ...s, stake: 0.5 }, 'plaza')).toBe('closed');
    expect(cityEffects(s, 2031)).toEqual({ footfall: 1500, concessionRevenue: 0.04 });
    expect(cityLayout('seoul')).toEqual(cityLayout('seoul'));
    expect(unique(CITY_PROJECTS.map((p) => p.id))).toBe(true);
  });
});

describe('data and Savant', () => {
  it('has an acyclic equipment tree and views that name owned devices', () => {
    const ids = EQUIPMENT.map((e) => e.id);
    expect(unique(ids)).toBe(true);
    for (const e of EQUIPMENT) for (const n of e.needs) expect(EQUIPMENT.find((x) => x.id === n)!.tier).toBeLessThan(e.tier);
    for (const v of SAVANT_VIEWS) if (v.gate.kind === 'equipment') expect(ids).toContain(v.gate.id);
    expect(unique(SAVANT_VIEWS.map((v) => v.id))).toBe(true);
    // Everything shown today stays open with no equipment.
    expect(SAVANT_VIEWS.filter((v) => v.gate.kind === 'base').every((v) => viewOpen(v, []))).toBe(true);
    expect(installProblem([], 'parkRadar', 4)).toBe('needs');
    expect(installProblem(['portableTracker'], 'parkRadar', 0)).toBe('staff');
    expect(installProblem(['portableTracker'], 'parkRadar', 1)).toBeNull();
    expect([...scopesOf(['portableTracker', 'parkRadar', 'opticalTracking'])].sort()).toEqual(['homeGames', 'league', 'own']);
    expect(canRead([], 'amateur')).toBe(false);
  });
});

describe('money, offers and the six systems', () => {
  it('keeps investments well formed', () => {
    expect(unique(INVESTMENTS.map((i) => i.id))).toBe(true);
    expect(INVESTMENTS.length).toBeGreaterThanOrEqual(20);
    expect(dividendFor(100, 30_000, 10_000)).toBe(150);
    expect(dividendFor(100, 9_000, 10_000)).toBe(90);
  });

  it('makes offers from the standings with a fixed number of draws', () => {
    const inputs = { standing: { board: 60, fans: 70, industry: 90 }, tenure: 5, titles: 2, postseasons: 4, clubs: [{ id: 'a', need: 1 }, { id: 'b', need: 0.9 }, { id: 'c', need: 0.1 }] };
    expect(demand(inputs)).toBeGreaterThan(0.7);
    let draws = 0;
    const offers = winterOffers(inputs, () => { draws++; return 0.1; });
    expect(draws).toBe(3);
    expect(offers.map((o) => o.club)).toEqual(['a', 'b']);
    expect(winterOffers({ ...inputs, tenure: 1, titles: 0, postseasons: 0, standing: { board: 10, fans: 10, industry: 10 } }, () => 0.5)).toEqual([]);
    expect(answer({ board: 98, fans: 50, industry: 50 }, 'decline').board).toBe(100);
  });

  it('holds the six systems together', () => {
    expect(unique(POLICIES.map((p) => p.id)) && unique(BOARD_EVENTS.map((e) => e.id)) && unique(EXHIBITS.map((e) => e.id))).toBe(true);
    for (const p of POLICIES) if (p.needs?.building) expect(() => buildingDef(p.needs!.building!)).not.toThrow();
    for (const p of POLICIES) if (p.needs?.equipment) expect(EQUIPMENT.map((e) => e.id)).toContain(p.needs.equipment);
    const offers = [{ id: 'x', from: 'lg', round: 0, give: [], want: [] }, { id: 'y', from: 'kt', round: 3, give: [], want: [] }];
    expect(openOffers(offers, DEADLINE.ttl, new Set()).map((o) => o.id)).toEqual([]);
    expect(openOffers(offers, 3, new Set()).map((o) => o.id)).toEqual(['y']);
    const reel = reelOf([
      { gameId: 'g1', date: '2030-05-01', wpa: 0.4, kind: 'homeRun', postseason: false, mine: true },
      { gameId: 'g2', date: '2030-10-20', wpa: 0.3, kind: 'walkOff', postseason: true, mine: true },
      { gameId: 'g3', date: '2030-06-01', wpa: 0.9, kind: 'homeRun', postseason: false, mine: false },
    ], 2);
    expect(reel.map((m) => m.gameId)).toEqual(['g2', 'g1']);
    const edges = relationGraph({ family: [{ a: 'p1', b: 'p2', tie: 'brother' }], rivals: [], mentors: [{ senior: 'p1', junior: 'p3' }], together: [{ a: 'p1', b: 'p4', seasons: 8 }] });
    expect(edges.map((e) => e.tie)).toEqual(['brother', 'mentor', 'friend']);
    expect(tradeShock(edges, 'p1', new Set(['p2', 'p3', 'p4']))).toBeCloseTo(-(1 + 0.7 + 0.8));
  });
});
