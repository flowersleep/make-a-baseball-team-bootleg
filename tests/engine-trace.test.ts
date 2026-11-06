import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { rng } from '../src/draftroom';
import { simulateGame } from '../src/league/engine/game';
import { simulateGame as originalGame } from './reference/game-before';
import type { FieldPos, GameIn, PlayEvent, ResolvedTrace, TeamIn } from '../src/league/engine/types';
import { parseSave, serializeSave } from '../src/save/format';

const POS: FieldPos[] = ['CF', 'SS', '2B', '1B', '3B', 'LF', 'RF', 'DH', 'C'];
function team(id: string, variant: number): TeamIn {
  const grade = [48, 57, 42, 64][variant % 4]!;
  return {
    teamId: id,
    smallBall: variant % 3 === 0,
    lineup: POS.map((pos, i) => ({ id: `${id}-b${i}`, bats: i % 4 === 0 ? 'S' : i % 3 === 0 ? 'L' : 'R',
      contact: grade + i % 3, power: grade - 5 + i % 5, eye: grade + 3,
      speed: variant % 2 ? 28 : 78, defense: 35 + (i % 3) * 10, range: 40, hands: variant % 3 === 0 ? 20 : 45,
      arm: 65, lead: 45, frame: 55, pos, pull: i % 5 - 2, lift: i % 3 - 1, edge: i % 3 - 1 })),
    starter: { id: `${id}-sp`, throws: variant % 2 ? 'L' : 'R', stuff: grade, command: variant % 3 === 0 ? 25 : grade,
      breaking: grade, stamina: 50, pitchLimit: 75, lift: variant % 3 - 1 },
    bullpen: (['CL', 'SU', 'HL', 'LO', 'MU', 'LR'] as const).map((role, i) => ({ id: `${id}-rp${i}`, throws: i % 2 ? 'L' : 'R',
      stuff: grade, command: grade - 5, breaking: grade, stamina: 40, pitchLimit: 28, role })),
    bench: [
      { id: `${id}-ph`, bats: 'L', contact: 75, power: 75, eye: 75, speed: 35, defense: 35, pos: 'DH', defenseAt: { '1B': 35, LF: 35, RF: 35 } },
      { id: `${id}-pr`, bats: 'R', contact: 30, power: 30, eye: 30, speed: 85, defense: 50, pos: 'DH', defenseAt: { CF: 50, LF: 50, RF: 50 } },
      { id: `${id}-glove`, bats: 'R', contact: 30, power: 30, eye: 30, speed: 50, defense: 85, pos: 'DH', defenseAt: { SS: 85, '2B': 82, '3B': 80 } },
      { id: `${id}-c2`, bats: 'R', contact: 30, power: 30, eye: 30, speed: 30, defense: 60, pos: 'DH', defenseAt: { C: 60 } },
    ],
  };
}
function setup(seed: number) {
  let mainDraws = 0, ballDraws = 0;
  const main = rng(`trace-main-${seed}`), ball = rng(`trace-ball-${seed}`);
  const g: GameIn = { gameId: `trace-${seed}`, home: team('H', seed % 6), away: team('A', (seed + 2) % 6),
    maxInnings: seed % 7 === 0 ? null : 11, park: 0.95 + (seed % 5) * 0.04,
    ...(seed % 3 !== 0 ? { balls: () => { ballDraws++; return ball(); } } : {}),
    ...(seed % 5 === 0 ? { ghostFrom: seed % 10 === 0 ? 1 : 10, threeBatter: true } : {}),
    ...(seed % 4 === 0 ? { layout: { dist: [98, 110, 121, 112, 99], wall: [3, 3, 3, 3, 3] }, framing: 0.5 } : {}),
  };
  return { g, random: () => { mainDraws++; return main(); }, draws: () => ({ mainDraws, ballDraws }) };
}
const segments = (log: PlayEvent[]) => log.flatMap((ev) => [...(ev.trace?.before ?? []), ...(ev.trace?.play ? [ev.trace.play] : []), ...(ev.trace?.after ?? [])]);
const strip = (log: PlayEvent[]) => log.map(({ trace: _trace, ...event }) => event);
let example: PlayEvent[] = [];

describe('additive engine presentation trace', () => {
  it('preserves original results, every statistic, log indices and both RNG streams across 120 representative seeds', () => {
    const coverage: Record<string, number> = {};
    let totalSegments = 0, totalMoves = 0, fielderTraces = 0, terminalTraces = 0, tracedBytes = 0, originalBytes = 0;
    for (let seed = 0; seed < 120; seed++) {
      const current = setup(seed), baseline = setup(seed), silent = setup(seed);
      const log: PlayEvent[] = [], before: PlayEvent[] = [];
      const out = simulateGame(current.g, current.random, log);
      expect(out, `outcome seed ${seed}`).toEqual(originalGame(baseline.g, baseline.random, before));
      expect(strip(log), `original events seed ${seed}`).toEqual(before);
      expect(current.draws(), `RNG counts seed ${seed}`).toEqual(baseline.draws());
      expect(simulateGame(silent.g, silent.random), `logging on/off seed ${seed}`).toEqual(out);
      expect(silent.draws()).toEqual(current.draws());
      expect(log.length).toBe(before.length);
      if (seed === 1) example = log;
      const all = segments(log);
      const ids = new Set([...out.home.batting, ...out.away.batting].map(x => x.id));
      totalSegments += all.length;
      tracedBytes += gzipSync(JSON.stringify(log)).byteLength;
      originalBytes += gzipSync(JSON.stringify(before)).byteLength;
      terminalTraces += log.reduce((n, e) => n + (e.trace?.after?.length ?? 0), 0);
      for (const ev of log) {
        if (ev.k === 'pa') {
          const tr = ev.trace?.play;
          expect(tr?.kind).toBe('pa');
          expect(tr?.after.bases.map(Boolean)).toEqual(ev.bases);
          expect(tr?.after.outs).toBe(ev.outs);
          expect(tr?.after.score).toEqual(ev.score);
          expect(tr?.defense.find(x => x.pos === 'P')?.id).toBe(ev.p);
          coverage[`result:${ev.res}`] = (coverage[`result:${ev.res}`] ?? 0) + 1;
        }
        if (ev.k === 'pitch') {
          expect(ev.trace?.play?.kind).toBe('substitution');
          expect(ev.trace?.play?.defense.find(x => x.pos === 'P')?.id).toBe(ev.out);
          expect(ev.trace?.play?.defenseAfter?.find(x => x.pos === 'P')?.id).toBe(ev.p);
          coverage.pitchingChange = (coverage.pitchingChange ?? 0) + 1;
        }
        if (ev.k === 'sub') coverage[`sub:${ev.sub}`] = (coverage[`sub:${ev.sub}`] ?? 0) + 1;
      }
      for (const tr of all) {
        coverage[tr.kind] = (coverage[tr.kind] ?? 0) + 1;
        totalMoves += tr.moves.length;
        if (tr.fielder) { fielderTraces++; expect(tr.defense).toContainEqual(tr.fielder); }
        if (!current.g.balls) expect(tr.fielder).toBeUndefined();
        expect(tr.defense.some(x => String(x.pos) === 'DH')).toBe(false);
        for (const move of tr.moves) {
          expect(ids.has(move.id)).toBe(true);
          if (move.from !== 'batter') expect(tr.before.bases[move.from - 1]).toBe(move.id);
          if (typeof move.to === 'number') expect(tr.after.bases[move.to - 1]).toBe(move.id);
          else expect(tr.after.bases).not.toContain(move.id);
          if (move.attemptedTo !== undefined) {
            expect(tr.kind).toBe('steal'); expect(move.from).toBe(1); expect(move.to).toBe('out'); expect(move.attemptedTo).toBe(2);
            coverage.caughtStealing = (coverage.caughtStealing ?? 0) + 1;
          }
        }
        expect(tr.moves.filter(m => m.to === 'home').length).toBe(tr.after.score[0] + tr.after.score[1] - tr.before.score[0] - tr.before.score[1]);
        expect(tr.moves.filter(m => m.to === 'out').length).toBe(tr.after.outs - tr.before.outs);
      }
      expect(all.flatMap(tr => tr.moves).filter(m => m.to === 'home').length).toBe(out.home.runs + out.away.runs);
      expect(all.flatMap(tr => tr.moves).filter(m => m.to === 'out').length).toBe([...out.home.pitching, ...out.away.pitching].reduce((n, p) => n + p.outs, 0));
      // Final resolved state transfers through structured clone without Set/Map or object aliases.
      expect(structuredClone(log)).toEqual(log);
    }
    for (const key of ['pa', 'steal', 'caughtStealing', 'wildPitch', 'placedRunner', 'substitution', 'sub:PR', 'sub:PH', 'sub:DEF', 'result:DP', 'result:SH', 'result:HR', 'result:E']) expect(coverage[key], key).toBeGreaterThan(0);
    writeFileSync('../audits/engine_trace_parity.json', JSON.stringify({ seeds: 120, outcome_stats_equal: true, original_events_equal_after_removing_trace: true,
      log_indices_unchanged: true, main_and_batted_ball_rng_draws_equal: true, logged_and_unlogged_outcomes_equal: true,
      totalSegments, totalMoves, fielderTraces, terminalTraces, coverage, compressedTraceLogBytes: tracedBytes, compressedOriginalLogBytes: originalBytes }, null, 2));
  });

  it('records terminal caught-stealing and walk-off wild-pitch actions without adding log events', () => {
    const witnesses: Record<string, { seed: number; trace: ResolvedTrace }> = {};
    for (let seed = 120; seed < 8120 && Object.keys(witnesses).length < 2; seed++) {
      const current = setup(seed);
      const log: PlayEvent[] = [];
      const out = simulateGame(current.g, current.random, log);
      for (const tr of log.at(-1)?.trace?.after ?? []) {
        if (tr.kind !== 'steal' && tr.kind !== 'wildPitch') continue;
        if (witnesses[tr.kind]) continue;
        const original = setup(seed), oldLog: PlayEvent[] = [];
        expect(out).toEqual(originalGame(original.g, original.random, oldLog));
        expect(strip(log)).toEqual(oldLog);
        expect(current.draws()).toEqual(original.draws());
        if (tr.kind === 'steal') expect(tr.moves).toContainEqual(expect.objectContaining({ from: 1, to: 'out', attemptedTo: 2 }));
        if (tr.kind === 'wildPitch') expect(tr.moves.some(m => m.to === 'home')).toBe(true);
        witnesses[tr.kind] = { seed, trace: tr };
      }
    }
    expect(Object.keys(witnesses).sort()).toEqual(['steal', 'wildPitch']);
    writeFileSync('../audits/engine_trace_terminal_witnesses.json', JSON.stringify(witnesses, null, 2));
  });

  it('preserves optional trace through the unchanged source SaveFile and preserves old logs without fabricated trace', () => {
    const save = parseSave(gunzipSync(readFileSync('tests/fixtures/save-2.0.41.json.gz')).toString('utf8'));
    const state = save.snapshot!.state as { pbp?: Record<string, PlayEvent[]> };
    const oldLog = Object.values(state.pbp ?? {}).find(x => x.length);
    if (oldLog) expect(oldLog.every(ev => !ev.trace)).toBe(true);
    (state.pbp ??= {})['trace-persistence'] = example;
    const loaded = parseSave(serializeSave(save));
    expect((loaded.snapshot!.state as typeof state).pbp!['trace-persistence']).toEqual(example);
    expect(example.some(ev => ev.trace)).toBe(true);
  });
});
