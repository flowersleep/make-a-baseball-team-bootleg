/* Club-content foundation (docs/CLUB-CONTENT-HANDOFF.md): the catalogs hold together, the pure rules behave, and
   nothing contradicts the game as it is (facilities.ts, spending.ts, combine/staff, clubmove.ts). Nothing here touches
   the simulation; the golden file is not involved. */
import { describe, expect, it } from 'vitest';
import { FACILITY_KINDS, facilitySpec } from '../src/league/facilities';
import { SPEND } from '../src/league/spending';
import { BUILDINGS, EFFECT_CAPS, SYNERGIES, buildingDef } from '../src/content/campus/catalog';
import { levelsOf } from '../src/content/campus/levels';
import { fromFacilities, legacyCoverage } from '../src/content/campus/legacy';
import { activeSynergies, busy, campusEffects, openWorks, place, placeProblem, starterCampus, touches, upgrade, upgradeProblem, upkeepOf } from '../src/content/campus/layout';
import { pick, project, turn } from '../src/content/iso/iso';
import { CITY_PROJECTS, cityEffects, cityLayout, cityOpen, cityProblem, startProject } from '../src/content/city/districts';
import { EQUIPMENT, analystsFor, canRead, installProblem, scopesOf } from '../src/content/data/equipment';
import { SAVANT_VIEWS, viewOpen } from '../src/content/savant/views';
import { INVESTMENTS, dividendFor } from '../src/content/finance/investments';
import { answer, demand, winterOffers } from '../src/content/front/offers';
import { BOARD_EVENTS, DEADLINE, EXHIBITS, POLICIES, eventsFor, openOffers, reelOf, relationGraph, tradeShock } from '../src/content/systems/systems';

const unique = (ids: string[]) => new Set(ids).size === ids.length;

describe('campus keeps the game\'s facilities', () => {
  it('has a building for every facility kind, with the game\'s own prices and level counts', () => {
    for (const [kind, id] of legacyCoverage()) expect(id, kind).not.toBeNull();
    for (const kind of FACILITY_KINDS) {
      const def = BUILDINGS.find((b) => b.legacy === kind)!;
      const levels = levelsOf(def);
      expect(levels.map((l) => [l.cost, l.upkeep, l.build])).toEqual(facilitySpec(kind).levels.map((l) => [l.cost, l.upkeep, l.build]));
    }
    // The game's ballpark improvements are parts of the park, not plots.
    for (const k of ['premium', 'scoreboard', 'turf', 'concessions', 'remodel']) expect(BUILDINGS.find((b) => b.legacy === k)!.attach).toBe('ballpark');
  });

  it('migrates a save\'s facilities and works without moving an effect', () => {
    const c = fromFacilities({ indoor: 2, gym: 1, premium: 2, futuresPark: 1, analytics: 1 }, [{ kind: 'futuresPark', level: 2, opens: 2031 }]);
    const fx = campusEffects(c, 2030);
    expect(fx['growth.all']).toBeCloseTo(0.06 + 0.02);
    expect(fx['growth.young']).toBeCloseTo(0.05);
    expect(fx['injury.chance']).toBeCloseTo(-0.06);
    expect(fx.premiumRevenue).toBeCloseTo(0.12);
    expect(campusEffects(openWorks(c, 2031), 2031)['growth.young']).toBeCloseTo(0.1);
    // The work under way blocks another, as facilityOptions does.
    expect(busy(c, 2031)).toBe(true);
    expect(placeProblem(c, { building: 'pitchLab', site: 'stadium', x: 9, y: 1, turned: false }, 2031)).toBe('busy');
  });

  it('places by the rules, one work at a time, and caps the sums', () => {
    expect(unique(BUILDINGS.map((b) => b.id))).toBe(true);
    expect(BUILDINGS.filter((b) => !b.attach).length).toBeGreaterThanOrEqual(34);
    for (const s of SYNERGIES) { buildingDef(s.a); buildingDef(s.b); }
    let s = starterCampus();
    expect(placeProblem(s, { building: 'pitchLab', site: 'stadium', x: 0, y: 0, turned: false }, 2030)).toBe('offSite');
    expect(placeProblem(s, { building: 'pitchLab', site: 'stadium', x: 10, y: 1, turned: false }, 2030)).toBe('notOwned');
    expect(placeProblem(s, { building: 'pitchLab', site: 'stadium', x: 5, y: 3, turned: false }, 2030)).toBe('occupied');
    expect(placeProblem(s, { building: 'futuresPark', site: 'stadium', x: 1, y: 6, turned: false }, 2030)).toBe('wrongSite');
    expect(placeProblem(s, { building: 'premium', site: 'stadium', x: 1, y: 6, turned: false }, 2030)).toBe('part');
    expect(placeProblem(s, { building: 'hotel', site: 'stadium', x: 9, y: 6, turned: false }, 2030)).toBe('needs');
    expect(placeProblem(s, { building: 'pitchLab', site: 'stadium', x: 1, y: 3, turned: false }, 2010, { history: true })).toBe('era');
    s = place(s, { building: 'pitchLab', site: 'stadium', x: 1, y: 3, turned: false }, 2030);
    expect(placeProblem(s, { building: 'rehab', site: 'stadium', x: 2, y: 3, turned: false }, 2030)).toBe('busy');
    s = place(s, { building: 'rehab', site: 'stadium', x: 2, y: 3, turned: false }, 2031);
    expect(touches(s.placements[2]!, s.placements[3]!)).toBe(true);
    expect(activeSynergies(s, 2031).map((x) => `${x.a}+${x.b}`)).toEqual(['pitchLab+rehab']);
    expect(campusEffects(s, 2031)['injury.length']).toBeCloseTo(-0.08 - 0.03);
    s = place(s, { building: 'motionLab', site: 'stadium', x: 1, y: 4, turned: false }, 2032);
    // Two seasons of work beside the pitch lab halve its effect in 2032; the rehab centre (the game's) loses nothing.
    expect(campusEffects(s, 2032)['growth.pitching']).toBeCloseTo(0.015);
    expect(campusEffects(s, 2032)['injury.length']).toBeCloseTo(-0.11);
    expect(campusEffects(s, 2033)['newPitch.success']).toBe(8 + 4);
    expect(upgradeProblem(s, 'rehab', 2033)).toBe('busy');
    expect(upgradeProblem(s, 'rehab', 2034)).toBeNull();
    s = upgrade(s, 'rehab', 2034);
    expect(upgradeProblem(s, 'gym', 2034)).toBe('unknown');
    expect(upkeepOf(openWorks(s, 2034))).toBe(6_000 + 8_000 + facilitySpec('rehab').levels.reduce((t, l) => t + l.upkeep, 0));
    // A full campus stays under the caps.
    const fx = campusEffects({ ...s, parts: { turf: 1 } }, 2040);
    for (const [k, cap] of Object.entries(EFFECT_CAPS)) { const v = fx[k as keyof typeof fx]; if (v !== undefined) expect(cap! < 0 ? v >= cap! : v <= cap!).toBe(true); }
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
  });
});

describe('the city map rests on independence and the city investments', () => {
  it('opens only for an independent club and shares the winter slot and the fade', () => {
    expect(cityOpen({})).toBe(false);
    expect(cityOpen({ independent: 2032 })).toBe(true);
    const s = { independent: 2032, cityYear: 2033, cityCount: 2, goodwill: 40, projects: [] };
    expect(cityProblem(s, 'plaza', 2033)).toBe('thisWinter');
    expect(cityProblem(s, 'station', 2034)).toBe('goodwill');
    const { state, popularity } = startProject(s, 'shuttle', 2034, SPEND.city.fade);
    expect(state.cityCount).toBe(3);
    expect(state.cityYear).toBe(2034);
    expect(popularity).toBeCloseTo(0.01 * SPEND.city.fade ** 2);
    expect(cityEffects({ ...state, projects: [{ id: 'plaza', readyIn: 2031 }] }, 2031)).toEqual({ footfall: 1500, concessionRevenue: 0.03 });
    expect(cityLayout('seoul')).toEqual(cityLayout('seoul'));
    expect(unique(CITY_PROJECTS.map((p) => p.id))).toBe(true);
  });
});

describe('data never hides what the game shows', () => {
  it('gates only new data, by year and by analysts', () => {
    const ids = EQUIPMENT.map((e) => e.id);
    expect(unique(ids)).toBe(true);
    for (const e of EQUIPMENT) for (const n of e.needs) expect(EQUIPMENT.find((x) => x.id === n)!.tier).toBeLessThan(e.tier);
    for (const v of SAVANT_VIEWS) if (v.gate.kind === 'equipment') { expect(ids).toContain(v.gate.id); expect(v.needs?.length, v.id).toBeGreaterThan(0); }
    expect(SAVANT_VIEWS.filter((v) => v.gate.kind !== 'equipment').every((v) => viewOpen(v, []))).toBe(true);
    expect(installProblem([], 'parkRadar', 4)).toBe('needs');
    expect(installProblem(['portableTracker'], 'parkRadar', 0)).toBe('staff');
    expect(installProblem(['portableTracker'], 'parkRadar', 1, { season: 2012 })).toBe('era');
    expect(installProblem(['portableTracker'], 'parkRadar', 1)).toBeNull();
    expect(analystsFor(2, 72)).toBe(10);
    // A tier opens as a whole: the same prerequisites and the same history year for every device of a tier, so the
    // optical tracking and the markerless motion capture always unlock together.
    for (const t of [1, 2, 3, 4] as const) {
      const tier = EQUIPMENT.filter((e) => e.tier === t);
      expect(new Set(tier.map((e) => e.needs.join())).size, `tier ${t}`).toBe(1);
      expect(new Set(tier.map((e) => e.from)).size, `tier ${t}`).toBe(1);
    }
    const upTo = (t: number) => EQUIPMENT.filter((e) => e.tier <= t);
    const staffOf = (t: number) => upTo(t).reduce((n, e) => n + e.staff, 0);
    // The front office runs tiers 1–2, a level-1 data centre all of tier 3, a level-2 one the platform too.
    expect(staffOf(2)).toBeLessThanOrEqual(analystsFor(0, 0));
    expect(staffOf(3)).toBeLessThanOrEqual(analystsFor(1, 0));
    expect(staffOf(4)).toBeLessThanOrEqual(analystsFor(2, 0));
    // Owning all of tier 2, both tier-3 devices can be installed one after the other with a level-1 data centre.
    const tier2 = upTo(2).map((e) => e.id);
    const a1 = analystsFor(1, 0);
    expect(installProblem(tier2, 'opticalTracking', a1)).toBeNull();
    expect(installProblem(tier2, 'motionCapture', a1)).toBeNull();
    expect(installProblem([...tier2, 'opticalTracking'], 'motionCapture', a1)).toBeNull();
    expect(installProblem([...tier2, 'opticalTracking', 'motionCapture'], 'globalFeed', a1)).toBeNull();
    expect(installProblem(['portableTracker', 'parkRadar'], 'opticalTracking', a1)).toBe('needs');
    expect(installProblem(tier2, 'motionCapture', a1, { season: 2017 })).toBe('era');
    expect(installProblem(tier2, 'opticalTracking', a1, { season: 2018 })).toBeNull();
    expect([...scopesOf(['portableTracker', 'parkRadar', 'opticalTracking'])].sort()).toEqual(['homeGames', 'league', 'own']);
    expect(canRead([], 'amateur')).toBe(false);
  });
});

describe('money, offers and the six systems', () => {
  it('keeps investments clear of what spending.ts already sells', () => {
    expect(unique(INVESTMENTS.map((i) => i.id))).toBe(true);
    expect(INVESTMENTS.length).toBeGreaterThanOrEqual(22);
    expect(INVESTMENTS.some((i) => /stake|지분 10%/.test(i.id + i.label) && i.kind !== 'stake')).toBe(false);
    expect(INVESTMENTS.find((i) => i.id === 'clubJet')!.replaces).toBe('charter');
    expect(dividendFor(100, 30_000, 10_000)).toBe(150);
  });

  it('makes offers from the standings, none while blocked, none of the owner for an independent club', () => {
    const inputs = { standing: { board: 60, fans: 70, industry: 90 }, tenure: 5, titles: 2, postseasons: 4, clubs: [{ id: 'a', need: 1 }, { id: 'b', need: 0.9 }, { id: 'c', need: 0.1 }] };
    expect(demand(inputs)).toBeGreaterThan(0.7);
    let draws = 0;
    expect(winterOffers(inputs, () => { draws++; return 0.1; }).map((o) => o.club)).toEqual(['a', 'b']);
    expect(draws).toBe(3);
    draws = 0;
    expect(winterOffers({ ...inputs, blocked: true }, () => { draws++; return 0; })).toEqual([]);
    expect(draws).toBe(0);
    expect(answer({ board: null, fans: 50, industry: 50 }, 'decline').board).toBeNull();
    expect(answer({ board: 98, fans: 50, industry: 50 }, 'decline').board).toBe(100);
  });

  it('holds the six systems together without tactics or owner money', () => {
    expect(unique(POLICIES.map((p) => p.id)) && unique(BOARD_EVENTS.map((e) => e.id)) && unique(EXHIBITS.map((e) => e.id))).toBe(true);
    expect(POLICIES.map((p) => p.id)).not.toContain('smallBall');
    expect(BOARD_EVENTS.map((e) => e.id)).not.toContain('dividend');
    expect(eventsFor(true).every((e) => !e.owner)).toBe(true);
    for (const p of POLICIES) if (p.needs?.building) buildingDef(p.needs.building);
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

describe('the detailed map stays light', () => {
  it('draws the campus and the city in every view and time within a budget of canvas operations', async () => {
    const { drawScene } = await import('../src/content/iso/scene');
    const { campusWorld, cityWorld } = await import('../src/content/iso/worlds');
    let ops = 0;
    const grad = { addColorStop: () => {} };
    const g = new Proxy({}, {
      get: (_t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : k === 'measureText' ? () => ({ width: 40 }) : () => { ops++; }),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const s = starterCampus();
    const site = s.sites[0]!;
    for (const time of ['day', 'dusk', 'night'] as const) for (const rot of [0, 1, 2, 3]) {
      ops = 0;
      drawScene(g, campusWorld({ site, placements: [...s.placements, { building: 'pitchLab', x: 1, y: 3, work: true }], parts: { premium: 2, scoreboard: 1, turf: 1, remodel: 1 }, selected: 'ballpark', time }), { rot, tile: 34, cx: 300, cy: 200 }, { w: 600, h: 400 });
      expect(ops).toBeLessThan(30_000);
      ops = 0;
      drawScene(g, cityWorld({ districts: cityLayout('seoul'), built: new Set(['mall', 'hotel', 'station']), investments: 2, open: true, time, seed: 11 }), { rot, tile: 22, cx: 300, cy: 200 }, { w: 600, h: 400 }, 'all');
      expect(ops).toBeLessThan(40_000);
    }
  });
  it('gives every building its own look and pictogram', async () => {
    const { SIGNATURES } = await import('../src/content/iso/signatures');
    const plots = BUILDINGS.filter((b) => !b.attach && b.look !== 'ballpark');
    for (const b of plots) expect(SIGNATURES[b.id], b.id).toBeDefined();
    const icons = plots.map((b) => SIGNATURES[b.id]!.icon);
    expect(new Set(icons).size).toBe(icons.length);
    for (const zone of ['stadium', 'training', 'development', 'operations', 'community'] as const) {
      const looks = plots.filter((b) => b.zone === zone && !SIGNATURES[b.id]!.field).map((b) => `${SIGNATURES[b.id]!.body}|${SIGNATURES[b.id]!.roof}`);
      expect(new Set(looks).size, zone).toBe(looks.length);
    }
    // White pictograms need a dark enough badge (contrast with white at least 3:1).
    const { badgeColor } = await import('../src/content/iso/scene');
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      const ch = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
    };
    for (const b of plots) expect(1.05 / (lum(badgeColor(SIGNATURES[b.id]!)) + 0.05), b.id).toBeGreaterThanOrEqual(3);
  });

  it('draws a campus with every building in every view within the budget', async () => {
    const { drawScene } = await import('../src/content/iso/scene');
    const { campusWorld } = await import('../src/content/iso/worlds');
    let ops = 0;
    const grad = { addColorStop: () => {} };
    const g = new Proxy({}, {
      get: (_t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : k === 'measureText' ? () => ({ width: 40 }) : () => { ops++; }),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const plots = BUILDINGS.filter((b) => !b.attach && b.look !== 'ballpark');
    const site = { id: 'all', kind: 'stadium' as const, w: 24, d: 16, rows: Array.from({ length: 16 }, () => 'o'.repeat(24)) };
    let x = 0, y = 0;
    const placements = plots.map((b) => { if (x + b.w > 24) { x = 0; y += 3; } const p = { building: b.id, x, y }; x += b.w + 1; return p; });
    for (const time of ['day', 'night'] as const) for (const rot of [0, 1, 2, 3]) {
      ops = 0;
      drawScene(g, campusWorld({ site, placements, time, text: (t) => t }), { rot, tile: 30, cx: 400, cy: 260 }, { w: 800, h: 520 }, 'all');
      expect(ops).toBeLessThan(45_000);
    }
  });
});
