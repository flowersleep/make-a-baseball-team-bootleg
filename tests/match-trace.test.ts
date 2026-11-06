import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { ResolvedTrace } from '../src/league/engine/types';
import { pitchFeed } from '../src/league/pitchfeed';
import { tracePresentation } from '../src/match/trace-adapter';
import { plateStart } from '../src/match/view-model';
import { loadSave } from './helpers';

const names: Record<string, string> = { p: '박투수', c: '최포수', ss: '서유격', r1: '김일루', r2: '이이루', r3: '삼루주자', b: '박타자', pr: '대주자', np: '새투수' };
const name = (id: string) => names[id] ?? `보관된 선수 ${id}`;
const baseTrace = (): ResolvedTrace => ({
  kind: 'pa', inning: 3, top: true,
  defense: [{ id: 'p', pos: 'P' }, { id: 'c', pos: 'C' }, { id: 'ss', pos: 'SS' }],
  before: { outs: 1, bases: ['r1', 'r2', null], score: [0, 0] },
  after: { outs: 1, bases: ['b', null, 'r1'], score: [1, 0] },
  moves: [{ id: 'r2', from: 2, to: 'home' }, { id: 'r1', from: 1, to: 3 }, { id: 'b', from: 'batter', to: 1 }],
});

describe('actual source trace to Kaspena presentation', () => {
  it('maps actual identities, defensive positions and endpoints without mutating the observation', () => {
    const trace = baseTrace(), original = structuredClone(trace);
    const before = tracePresentation(trace, 'before', name), after = tracePresentation(trace, 'after', name);
    expect(before.runIds).toEqual({ 1: 'r1', 2: 'r2' });
    expect(after.runIds).toEqual({ 1: 'b', 3: 'r1' });
    expect(after.runNames).toEqual({ 1: '박타자', 3: '김일루' });
    expect(after.defIds).toEqual({ '-2': 'p', 0: 'c', 4: 'ss' });
    expect(after.fielder).toBeNull();
    expect(after.runs.map(r => [r.id, r.from, r.to, r.name])).toEqual([['r1', 1, 3, '김일루'], ['r2', 2, 4, '이이루']]);
    expect(after.batter).toMatchObject({ id: 'b', name: '박타자', from: 0, to: 1, sourceFrom: 'batter', sourceTo: 1 });
    expect(trace).toEqual(original);
  });

  it('only moves a caught runner toward a source-recorded attempted base; unspecified out locations remain unknown', () => {
    const trace = baseTrace();
    trace.moves = [{ id: 'r1', from: 1, to: 'out' }, { id: 'b', from: 'batter', to: 'out' }];
    const dp = tracePresentation(trace, 'after', name);
    expect(dp.runs[0]).toMatchObject({ id: 'r1', from: 1, to: 1, out: true, sourceTo: 'out' });
    expect(dp.runs[1]).toMatchObject({ id: 'r2', from: 2, to: 2, out: false });
    expect(dp.batter).toMatchObject({ id: 'b', from: 0, to: 0, out: true });
    trace.kind = 'steal';
    trace.moves = [{ id: 'r1', from: 1, to: 'out', attemptedTo: 2 }];
    expect(tracePresentation(trace, 'after', name).runs[0]).toMatchObject({ id: 'r1', from: 1, to: 2, out: true, sourceTo: 'out' });
  });

  it('uses phase-correct pinch runner and defensive replacement IDs without inventing a running route', () => {
    const trace = baseTrace();
    trace.kind = 'substitution'; trace.before.bases = ['r1', null, null]; trace.after.bases = ['pr', null, null]; trace.moves = [];
    trace.defenseAfter = [{ id: 'np', pos: 'P' }, ...trace.defense.filter(p => p.pos !== 'P')];
    expect(tracePresentation(trace, 'before', name).defIds['-2']).toBe('p');
    const after = tracePresentation(trace, 'after', name);
    expect(after.defIds['-2']).toBe('np');
    expect(after.runNames[1]).toBe('대주자'); expect(after.runs).toEqual([]); expect(after.canAnimate).toBe(false);
    trace.kind = 'placedRunner'; trace.before.bases = [null, null, null]; trace.after.bases = [null, 'r2', null];
    const placed = tracePresentation(trace, 'after', name);
    expect(placed.runIds).toEqual({ 2: 'r2' }); expect(placed.runs).toEqual([]); expect(placed.batter).toBeUndefined();
  });

  it('keeps the complete home-run route and actual caught-steal/out identities through pure animation', () => {
    const context = { window: {} as any };
    runInNewContext(readFileSync(new URL('../src/match/vendor/field_anim.js', import.meta.url), 'utf8'), context);
    const animation = context.window.KaspenaPresentation.fieldAnim;
    const trace = baseTrace(); trace.moves = [{ id: 'b', from: 'batter', to: 'home' }, { id: 'r1', from: 1, to: 'home' }, { id: 'r2', from: 2, to: 'home' }];
    const adapter = tracePresentation(trace, 'after', name);
    const plan = { noBall: true, runs: adapter.runs, batTo: adapter.batter!.to, batBox: [-2, 0, 1.4], fpos: null };
    expect(animation.runPath(0, plan.batTo)).toEqual([0, 1, 2, 3, 4].map(n => n === 0 || n === 4 ? animation.standAt(n) : animation.baseXZ(n)));
    const end = animation.stateAt(plan, 1, () => [0, 0, 0]);
    expect(end.ball).toBeNull(); expect(end.fielders).toEqual({}); expect(end.bat).toEqual([0, 0, 0]);
    expect(end.runners.map((r: any) => [r.id, r.at])).toEqual([['r1', [0, 0, 0]], ['r2', [0, 0, 0]]]);
    plan.runs = [{ ...adapter.runs[0]!, to: 2, out: true }];
    const caught = animation.stateAt(plan, 1, () => [0, 0, 0]).runners[0];
    expect(caught.id).toBe('r1'); expect(caught.at).toEqual(animation.standAt(2)); expect(caught.opacity).toBeCloseTo(0);
  });

  it('inserts observed actions before/after existing plays while retaining reconstructed pitch RNG and original play indexes', () => {
    const s = loadSave(), id = Object.keys(s.pbp!).find(key => s.pbp![key]!.some(e => e.k === 'pa'))!;
    const baseline = pitchFeed(s, id)!, log = s.pbp![id]!, n = log.findIndex(e => e.k === 'pa'), ev = log[n]!;
    if (ev.k !== 'pa') throw new Error('fixture has no plate appearance');
    const observed = baseTrace(); observed.kind = 'steal'; observed.inning = ev.i; observed.top = ev.top;
    observed.before = { outs: 0, bases: ['r1', null, null], score: [0, 0] };
    observed.after = { outs: 0, bases: [null, 'r1', null], score: [0, 0] };
    observed.moves = [{ id: 'r1', from: 1, to: 2 }];
    const pa = baseTrace(); pa.inning = ev.i; pa.top = ev.top; pa.before = structuredClone(observed.after);
    pa.after = { outs: ev.outs, bases: ev.bases.map((on, index) => on ? `base-${index + 1}` : null) as [string|null,string|null,string|null], score: [...ev.score] };
    const terminal = structuredClone(observed); terminal.kind = 'wildPitch'; terminal.before = structuredClone(pa.after); terminal.after.score = [ev.score[0] + 1, ev.score[1]];
    ev.trace = { version: 1, before: [observed], play: pa, after: [terminal] };
    const stateBefore = JSON.stringify(s), frames = pitchFeed(s, id)!;
    const oldPitches = baseline.filter(f => f.kind === 'pitch').map(f => [f.play, f.loc, f.pitch]);
    expect(frames.filter(f => f.kind === 'pitch').map(f => [f.play, f.loc, f.pitch])).toEqual(oldPitches);
    const events = frames.filter(f => f.play === n && f.kind === 'event');
    expect(events.map(f => f.trace!.kind)).toEqual(['steal', 'wildPitch']);
    expect(events[0]!.bases).toEqual([false, true, false]); expect(events[1]!.score).toEqual(terminal.after.score);
    expect(frames.find(f => f.play === n && f.kind === 'up')!.tracePhase).toBe('before');
    expect(frames.find(f => f.play === n && f.kind === 'result')!.tracePhase).toBe('after');
    for (const event of events) expect(plateStart(frames, frames.indexOf(event))).toBe(frames.indexOf(event));
    expect(JSON.stringify(s)).toBe(stateBefore);
  });
});
