import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as randomSource from '../src/draftroom';
import { rng } from '../src/draftroom';
import type { Player, TeamId } from '../src/model/types';
import { ensureNumbers } from '../src/league/numbers';
import { isForeign, isPitcher } from '../src/league/players';
import { isDevelopment, orgPlayers, type LeagueState } from '../src/league/state';
import { setEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { NPB_PROFILE } from '../src/rules/profiles/npb';

const undo: (() => void)[] = [];
beforeAll(() => { undo.push(registerProfileForTest(MLB_PROFILE), registerProfileForTest(NPB_PROFILE)); });
afterAll(() => { while (undo.length) undo.pop()!(); });
afterEach(() => { vi.restoreAllMocks(); setEra(null); });

// Frozen pre-optimization assignment oracle. Keep its allocation, includes, sorting and RNG calls
// verbatim: this test compares complete state bytes and every stream/draw, not a second optimized model.
const fits = (p: Player, n: number) => (isDevelopment(p) ? n >= 100 && n <= 199 : n >= 0 && n <= 99);
function liking(p: Player, n: number): number {
  if (isDevelopment(p)) return 1;
  if (isPitcher(p)) return n >= 11 && n <= 69 ? 3 : n === 0 ? 0.2 : 1;
  if (isForeign(p)) return n >= 20 && n <= 59 ? 2 : 1;
  return n <= 10 || (n >= 20 && n <= 59) ? 2.5 : n === 0 ? 0.5 : 1;
}
function originalTeamNumbers(s: LeagueState, teamId: TeamId) {
  const team = s.teams.find((t) => t.id === teamId)!;
  const retired = new Set((team.retiredNumbers ?? []).map((x) => x.number));
  const players = orgPlayers(s, teamId);
  const taken = new Set<number>();
  // Players who already wear a valid number here keep it; the longest-serving wins a clash.
  const keep = players
    .filter((p) => p.numberTeam === teamId && p.number != null && fits(p, p.number) && !retired.has(p.number))
    .sort((a, b) => a.proSince - b.proSince || a.id.localeCompare(b.id));
  const need: Player[] = players.filter((p) => !keep.includes(p));
  for (const p of keep) {
    if (taken.has(p.number!)) need.push(p);
    else taken.add(p.number!);
  }
  for (const p of need.sort((a, b) => a.proSince - b.proSince || a.id.localeCompare(b.id))) {
    const r = rng(`${s.seed}|number|${p.id}|${teamId}|${s.year}`);
    const own = p.number;
    let n: number | undefined;
    if (own != null && fits(p, own) && !taken.has(own) && !retired.has(own)) n = own;
    else {
      const pool = (from: number) => Array.from({ length: 100 }, (_, i) => from + i).filter((x) => !taken.has(x) && !retired.has(x));
      // 1.9.9: a club with so many numbers retired that 0–99 run out gives a registered player a free three-digit one.
      const free = isDevelopment(p) ? pool(100) : pool(0).length ? pool(0) : pool(100);
      const total = free.reduce((a, x) => a + liking(p, x), 0);
      let roll = r() * total;
      n = free.find((x) => (roll -= liking(p, x)) < 0) ?? free[free.length - 1];
    }
    // 1.9.9: none left at all: no number, rather than an old one (a retired number, or a teammate's) still showing.
    if (n == null) {
      delete p.number;
      continue;
    }
    p.number = n;
    p.numberTeam = teamId;
    taken.add(n);
  }
}

function originalEnsureNumbers(s: LeagueState) {
  for (const t of s.teams) if (s.rosters[t.id]) originalTeamNumbers(s, t.id);
}

// Deliberately small administrative fixture: numbering reads only these fields. It does not generate
// games, contracts or careers. The separate forty-man list is retained to detect unrelated mutations.
function fixture(count = 175, league: 'kbo' | 'npb' | 'mlb' = 'mlb'): LeagueState {
  const players = Object.fromEntries(Array.from({ length: count }, (_, i) => {
    const id = `p${String(i).padStart(3, '0')}`;
    return [id, { id, name: id, teamId: 'a', status: 'active', proSince: 2000 + i % 11,
      role: i % 5 === 0 ? 'SP' : i % 5 === 1 ? 'RP' : i % 5 === 2 ? 'C' : i % 5 === 3 ? 'IF' : 'OF',
      origin: { kind: i % 7 === 0 ? 'foreign' : 'draft' }, contract: { kind: 'rookie' } }];
  }));
  const ids = Object.keys(players);
  return { seed: 'number-optimization-parity', year: 2026, ...(league === 'kbo' ? {} : { league }),
    teams: [{ id: 'a', retiredNumbers: [] }, { id: 'b', retiredNumbers: [] }, { id: 'without-roster' }], players,
    rosters: { a: { active: ids.slice(0, 26), futures: ids.slice(26, 54), third: ids.slice(54) }, b: { active: [], futures: [], third: [] } },
    majorRoster: { reserve: { a: ids.slice(0, 40), b: [] } }, unrelated: { marker: 'must remain byte-identical' },
  } as unknown as LeagueState;
}

function traced(fn: () => void) {
  const real = randomSource.rng;
  const streams: { seed: string; draws: number[] }[] = [];
  const spy = vi.spyOn(randomSource, 'rng').mockImplementation((seed) => {
    const next = real(seed), stream = { seed, draws: [] as number[] }; streams.push(stream);
    return () => { const value = next(); stream.draws.push(value); return value; };
  });
  try { fn(); return streams; } finally { spy.mockRestore(); }
}
const digest = (s: LeagueState) => createHash('sha256').update(JSON.stringify(s)).digest('hex');
function compare(s: LeagueState) {
  setEra(s);
  const expected = structuredClone(s);
  const originalTrace = traced(() => originalEnsureNumbers(expected));
  const actualTrace = traced(() => ensureNumbers(s));
  if (s.league !== 'mlb') expect(actualTrace).toEqual(originalTrace);
  else {
    // Cached MLB no-ops may omit independent seed-local number streams. Any
    // stream actually used still draws exactly the unoptimized sequence.
    const bySeed = new Map(originalTrace.map(row => [row.seed, row]));
    for (const row of actualTrace) expect(row).toEqual(bySeed.get(row.seed));
  }
  expect(digest(s)).toBe(digest(expected));
  expect(JSON.stringify(s)).toBe(JSON.stringify(expected));
  return { originalTrace, actualTrace };
}

describe('MLB numbering calculation optimization, unchanged legacy oracle', () => {
  it.each([40, 175, 225])('preserves complete state and used RNG stream values for %i owned players across repeated calls', (count) => {
    const s = fixture(count), reserve = JSON.stringify(s.majorRoster);
    for (let i = 0; i < 3; i++) compare(s);
    expect(JSON.stringify(s.majorRoster)).toBe(reserve);
    const assigned = Object.values(s.players).filter(p => p.number != null).map(p => p.number);
    expect(assigned.length).toBe(Math.min(200, count));
    expect(new Set(assigned).size).toBe(assigned.length);
    if (count > 200) expect(Object.values(s.players).filter(p => p.number == null)).toHaveLength(count - 200);
  });

  it('numbers the whole 175-player organization, including the 135 players outside forty-man reserve', () => {
    const s = fixture(); compare(s);
    const outside = Object.values(s.players).filter(p => !s.majorRoster!.reserve.a!.includes(p.id));
    expect(outside).toHaveLength(135);
    expect(outside.every(p => p.number != null && p.numberTeam === 'a')).toBe(true);
  });

  it('omits only seed-local discarded draws once the MLB roster is a proved no-op', () => {
    const s = fixture(225);
    compare(s); compare(s);
    expect(compare(s).actualTrace).toEqual([]);
    delete s.players.p000!.number;
    expect(compare(s).actualTrace.length).toBeGreaterThan(0);
  });

  it('preserves seniority ties, existing-number conflicts, retired numbers and both exhausted pools', () => {
    const s = fixture(225);
    for (const p of Object.values(s.players)) { p.proSince = 2020; p.number = Number(p.id.slice(1)) % 15; p.numberTeam = 'a'; }
    s.teams[0]!.retiredNumbers = Array.from({ length: 100 }, (_, number) => ({ number, playerId: `old-${number}`, name: 'retired', year: 2000 }));
    compare(s);
    expect(Object.values(s.players).filter(p => p.number != null)).toHaveLength(100);
    expect(Object.values(s.players).every(p => p.number == null || p.number >= 100)).toBe(true);
    s.teams[0]!.retiredNumbers.push(...Array.from({ length: 100 }, (_, i) => ({ number: 100 + i, playerId: `other-${i}`, name: 'retired', year: 2001 })));
    const { actualTrace } = compare(s);
    expect(Object.values(s.players).every(p => p.number === undefined)).toBe(true);
    expect(actualTrace).toHaveLength(225);
    expect(actualTrace.every(stream => stream.draws.length === 1)).toBe(true);
  });

  it('resets standard-range exhaustion for each team and each call after numbers become available', () => {
    const s = fixture(175);
    s.teams[0]!.retiredNumbers = Array.from({ length: 100 }, (_, number) => ({ number, playerId: `old-${number}`, name: 'retired', year: 2000 }));
    const moved = s.rosters.a!.third.splice(0, 40);
    s.rosters.b!.third.push(...moved);
    for (const id of moved) s.players[id]!.teamId = 'b';
    compare(s);
    expect(moved.every(id => s.players[id]!.number! < 100)).toBe(true);
    expect(orgPlayers(s, 'a').every(p => p.number == null || p.number >= 100)).toBe(true);
    s.teams[0]!.retiredNumbers = [];
    compare(s);
    expect(orgPlayers(s, 'a').filter(p => p.number != null && p.number < 100)).toHaveLength(100);
  });

  it('re-evaluates changed player traits, contracts, retired numbers, seed/year and roster membership without a stale cache', () => {
    const s = fixture(); compare(s);
    const mutate: ((state: LeagueState) => void)[] = [
      state => { state.players.p003!.contract!.kind = 'development'; state.players.p004!.contract!.kind = 'development'; },
      state => { state.players.p003!.contract!.kind = 'rookie'; },
      state => { state.players.p005!.proSince = 1980; state.players.p005!.number = state.players.p002!.number; state.players.p005!.numberTeam = 'a'; },
      state => { delete state.players.p010!.number; state.players.p010!.role = 'RP'; state.players.p011!.origin.kind = 'foreign'; state.players.p011!.numberTeam = 'other'; },
      state => { state.teams[0]!.retiredNumbers!.push({ number: state.players.p000!.number!, playerId: 'retired', name: 'Old', year: state.year }); },
      state => { state.year++; state.seed += '-next'; },
      state => { state.rosters.a!.active.reverse(); state.rosters.a!.futures.reverse(); state.rosters.a!.third.reverse(); },
      state => { const id = state.rosters.a!.active.pop()!; state.rosters.b!.third.push(id); state.players[id]!.teamId = 'b'; },
      state => { const id = state.rosters.b!.third.pop()!; state.rosters.a!.active.unshift(id); state.players[id]!.teamId = 'a'; },
      state => { const id = state.rosters.a!.third.pop()!; state.players[id]!.status = 'military'; },
      state => { const p = Object.values(state.players).find(row => row.status === 'military')!; p.status = 'active'; state.rosters.a!.futures.push(p.id); },
    ];
    for (const change of mutate) { change(s); compare(s); compare(s); }
    const loaded = JSON.parse(JSON.stringify(s)) as LeagueState;
    compare(loaded); expect(JSON.stringify(loaded)).toBe(JSON.stringify(s));
  });

  it('keeps reference membership behavior even if a malformed roster repeats the same player id', () => {
    const s = fixture();
    s.rosters.a!.third.push('p000', 'p003');
    s.players.p000!.number = 12; s.players.p000!.numberTeam = 'a';
    compare(s); compare(s);
  });

  it.each(['kbo', 'npb'] as const)('keeps the original calculation and RNG path for %s', (league) => {
    const s = fixture(175, league);
    for (let i = 0; i < 20; i++) s.players[`p${String(i).padStart(3, '0')}`]!.contract!.kind = 'development';
    compare(s); compare(s);
  });

  it('removes per-player candidate-array construction only for MLB, without timing assertions', () => {
    const s = fixture(), legacy = fixture(175, 'kbo');
    const real = Array.from;
    let candidateArrays = 0;
    const from = vi.spyOn(Array, 'from').mockImplementation(((...args: Parameters<typeof Array.from>) => {
      if ((args[0] as { length?: number }).length === 100) candidateArrays++;
      return Reflect.apply(real, Array, args);
    }) as typeof Array.from);
    try {
      setEra(s); ensureNumbers(s); expect(candidateArrays).toBe(0);
      setEra(legacy); ensureNumbers(legacy); expect(candidateArrays).toBeGreaterThan(175);
    } finally { from.mockRestore(); }
    expect(JSON.stringify(s.players)).toBe(JSON.stringify(legacy.players));
  });
});
