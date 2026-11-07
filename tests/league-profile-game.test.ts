import { afterEach, expect, it } from 'vitest';
import { rng } from '../src/draftroom';
import { setEra } from '../src/league/era';
import { simulateGame } from '../src/league/engine/game';
import type { BatterIn, FieldPos, GameIn, PlayEvent, TeamIn } from '../src/league/engine/types';
import { matchInputs } from '../src/league/manager';
import { gameRules, type GameRuleContext } from '../src/rules/game';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { registerProfileForTest } from '../src/rules/profile';
import { loadSave } from './helpers';

afterEach(() => setEra(null));
const context: GameRuleContext = { year: 2026, homeId: 'a', awayId: 'b', phase: 'regular' };
const profile = { ...KBO_PROFILE, id: 'npb' as const, game: (c: GameRuleContext) => ({ maxInnings: 12, ties: c.phase !== 'postseason', designatedHitter: c.homeId === 'a' || c.year >= 2027, ghostRunner: { from: 10, base: 2 as const, scope: 'regular' as const } }) };
const positions: FieldPos[] = ['CF', 'SS', '2B', '1B', '3B', 'LF', 'RF', 'DH', 'C'];
const bat = (id: string, pos: FieldPos, grade = 50): BatterIn => ({ id, pos, bats: 'R', contact: grade, power: grade, eye: grade, speed: grade, defense: grade });
function team(id: string, dh = true): TeamIn {
  const starter = { id: `${id}-sp`, throws: 'R' as const, stuff: 55, command: 55, breaking: 55, stamina: 50, pitchLimit: 65 };
  const bullpen = Array.from({ length: 8 }, (_, i) => ({ ...starter, id: `${id}-rp${i}`, pitchLimit: 30, role: 'LR' as const }));
  const pitcherBatters = Object.fromEntries([starter, ...bullpen].map((p) => [p.id, bat(p.id, 'P', 25)]));
  return { teamId: id, lineup: positions.map((pos, i) => pos === 'DH' && !dh ? pitcherBatters[starter.id]! : bat(`${id}-b${i}`, pos)), starter, bullpen,
    bench: [{ ...bat(`${id}-ph`, 'DH', 75), defenseAt: {} }], ...(!dh ? { pitcherBatters } : {}) };
}
const input = (dh = true): GameIn => ({ gameId: 'profile-game', home: team('h', dh), away: team('a', dh), maxInnings: 11, park: 1 });

it('resolves home-league/year DH and regular-only or all-game automatic runners lazily', () => {
  const restore = registerProfileForTest(profile);
  try {
    setEra({ league: 'npb' });
    expect(gameRules(context)).toEqual({ maxInnings: 12, designatedHitter: true, ghostFrom: 10, ghostBase: 2 });
    expect(gameRules({ ...context, homeId: 'b' }).designatedHitter).toBe(false);
    expect(gameRules({ ...context, homeId: 'b', year: 2027 }).designatedHitter).toBe(true);
    expect(gameRules({ ...context, phase: 'postseason' })).toEqual({ maxInnings: null, designatedHitter: true });
    const nested = registerProfileForTest({ ...profile, game: () => ({ maxInnings: 12, ties: true, designatedHitter: true, ghostRunner: { from: 10, base: 3, scope: 'all' } }) });
    try { expect(gameRules({ ...context, phase: 'postseason', decisive: true })).toEqual({ maxInnings: null, designatedHitter: true, ghostFrom: 10, ghostBase: 3 }); } finally { nested(); }
  } finally { restore(); }
  setEra(null);
  expect(gameRules(context)).toEqual({ maxInnings: 11, designatedHitter: true });
});

it('honours profile inning limits, ties and automatic-runner placement in actual engine records', () => {
  const game = input();
  game.rules = { maxInnings: 12, designatedHitter: true, ghostFrom: 10, ghostBase: 3 };
  const log: PlayEvent[] = [];
  const tie = simulateGame(game, () => 0.99, log);
  expect(tie.innings).toBe(12);
  expect(tie.result).toBe('tie');
  const placements = log.flatMap((e) => [...(e.trace?.before ?? []), ...(e.trace?.after ?? [])]).filter((t) => t.kind === 'placedRunner');
  expect(placements.length).toBeGreaterThan(0);
  expect(placements.every((t) => t.after.bases[2] !== null && t.after.bases[0] === null && t.after.bases[1] === null)).toBe(true);
  // An explicitly configured standalone input (the frozen detailed-US adapter) keeps precedence when no profile
  // rules were supplied, even while another league profile is active.
  const restore = registerProfileForTest(profile);
  try {
    setEra({ league: 'npb' });
    expect(simulateGame({ ...input(), maxInnings: 9 }, () => 0.99).innings).toBe(9);
    let checked = false;
    for (let i = 0; i < 100 && !checked; i++) {
      const seed = `profile-decided-${i}`;
      if (simulateGame({ ...input(), maxInnings: 9 }, rng(seed)).result !== 'tie') continue;
      const out = simulateGame({ ...input(), rules: { maxInnings: null, designatedHitter: true } }, rng(seed));
      expect(out.result).not.toBe('tie'); expect(out.innings).toBeGreaterThan(9); checked = true;
    }
    expect(checked).toBe(true);
  } finally { restore(); }
});

it('keeps pitcher batting slots through relief and pinch hitters, with nine distinct fielders in traces', () => {
  let pinchPitcher = 0, relieverPA = 0;
  for (let i = 0; i < 50; i++) {
    const g = () => ({ ...input(false), rules: { maxInnings: 12, designatedHitter: false } });
    const log: PlayEvent[] = [];
    const out = simulateGame(g(), rng(`profile-no-dh-${i}`), log);
    expect(simulateGame(g(), rng(`profile-no-dh-${i}`))).toEqual(out);
    for (const side of [out.home, out.away]) {
      expect(new Set(side.batting.map((b) => b.id)).size).toBe(side.batting.length);
      expect(side.batting.some((b) => b.pos === 'DH')).toBe(false);
      expect(side.batting.reduce((sum, b) => sum + b.r, 0)).toBe(side.runs);
      relieverPA += side.batting.filter((b) => b.id.includes('-rp')).reduce((sum, b) => sum + b.pa, 0);
    }
    for (const event of log) {
      if (event.k === 'sub' && event.pos === 'P') {
        pinchPitcher++;
        const after = log.slice(log.indexOf(event) + 1).filter((e) => e.k === 'pitch' || e.k === 'pa');
        // If the game continues to the team's next defensive inning, it must replace the removed pitcher.
        expect(after.every((e) => (e.k !== 'pitch' && e.k !== 'pa') || e.p !== event.out)).toBe(true);
      }
      for (const trace of [...(event.trace?.before ?? []), ...(event.trace?.play ? [event.trace.play] : []), ...(event.trace?.after ?? [])]) {
        expect(trace.defense.filter((f) => f.pos === 'P')).toHaveLength(1);
        expect(trace.defense).toHaveLength(9);
        expect(new Set(trace.defense.map((f) => f.id)).size).toBe(9);
      }
    }
  }
  expect(pinchPitcher).toBeGreaterThan(0);
  expect(relieverPA).toBeGreaterThan(0);
  expect(() => simulateGame({ ...input(), rules: { maxInnings: 12, designatedHitter: false } }, rng('missing'))).toThrow(/Pitcher batting/);
});

it('builds a no-DH lineup from existing roster players and restores DH in the next rules year', () => {
  const s = loadSave('2.0.76');
  const [home, away] = s.teams.slice(0, 2);
  const restore = registerProfileForTest({ ...profile, game: (c) => ({ maxInnings: 12, ties: true, designatedHitter: c.year >= 2027 }) });
  try {
    s.league = 'npb'; s.year = 2026; setEra(s);
    const play = () => matchInputs(s, `${s.year}-04-01`, { teamId: home!.id }, { teamId: away!.id });
    const without = play();
    for (const side of [without.home!, without.away!]) {
      expect(side).not.toBeNull();
      expect(side.lineup).toHaveLength(9);
      expect(side.lineup.filter((b) => b.pos === 'P').map((b) => b.id)).toEqual([side.starter.id]);
      expect(side.lineup.some((b) => b.pos === 'DH')).toBe(false);
      expect(side.pitcherBatters?.[side.starter.id]).toBe(side.lineup.find((b) => b.pos === 'P'));
    }
    s.year = 2027; setEra(s);
    for (const side of Object.values(play())) {
      expect(side!.lineup.some((b) => b.pos === 'DH')).toBe(true);
      expect(side!.pitcherBatters).toBeUndefined();
    }
  } finally { restore(); }
});


it('ends explicit seven-inning farm games at seven and starts their automatic runner in inning eight', () => {
  const seven = { ...input(), regulationInnings: 7 as const, rules: { maxInnings: 7, designatedHitter: true } };
  const end = simulateGame(seven, () => 0.99);
  expect(end.innings).toBe(7);
  expect(end.home.lineScore).toHaveLength(7); expect(end.away.lineScore).toHaveLength(7);
  const log: PlayEvent[] = [];
  const extra = simulateGame({ ...input(), regulationInnings: 7, rules: { maxInnings: 8, designatedHitter: true, ghostFrom: 8, ghostBase: 2 } }, () => 0.99, log);
  expect(extra.innings).toBe(8);
  const placements = log.flatMap(event => [...(event.trace?.before ?? []), ...(event.trace?.after ?? [])]).filter(trace => trace.kind === 'placedRunner');
  expect(placements).toHaveLength(2);
  expect(placements.every(trace => trace.after.bases[1] !== null && trace.after.bases[0] === null && trace.after.bases[2] === null)).toBe(true);
});
