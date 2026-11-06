import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { pitchFeed, type PitchFrame } from '../src/league/pitchfeed';
import { fastballOf, repertoire } from '../src/league/pitches';
import { LAYOUTS, fenceAt } from '../src/league/layout';
import { baseMask, completedPlays, parkFor, RESULT } from '../src/match/view-model';
import original from './fixtures/match-relay-original.json';
import { loadSave } from './helpers';

describe('Kaspena presentation, source simulation', () => {
  it('preserves the original frame text, pitch coordinates, RNG sequence and state', () => {
    const s = loadSave(), before = JSON.stringify(s);
    for (const fixture of original) {
      const frames = pitchFeed(s, fixture.id)!;
      const withoutMetadata = frames.map(({ pitch, countBefore, ...frame }) => frame);
      const hash = createHash('sha256').update(JSON.stringify(withoutMetadata)).digest('hex');
      expect(hash).toBe(fixture.sha256);
      expect(pitchFeed(s, fixture.id)).toEqual(frames);
    }
    expect(JSON.stringify(s)).toBe(before);
  });

  it('only displays pitches already owned by that source pitcher', () => {
    const s = loadSave();
    for (const fixture of original) {
      for (const f of pitchFeed(s, fixture.id)!) {
        if (f.kind !== 'pitch') { expect(f.pitch).toBeUndefined(); continue; }
        const ev = s.pbp![fixture.id]![f.play]!;
        expect(ev.k).toBe('pa');
        if (ev.k !== 'pa') continue;
        const player = s.players[ev.p]!;
        expect([fastballOf(player), ...repertoire(player).map(p => p.type)]).toContain(f.pitch!.type);
        expect(f.pitch?.provenance).toBe('reconstructed');
        expect(f.countBefore!.balls).toBeLessThanOrEqual(3);
        expect(f.countBefore!.strikes).toBeLessThanOrEqual(2);
        expect(f.text).toContain(f.pitch!.label);
      }
    }
  });

  it('does not rewind completed plate appearances when commentary follows', () => {
    const s = loadSave(), frames = pitchFeed(s, original[0]!.id)!;
    for (let at = 0; at < frames.length; at++) {
      const frame = frames[at]!;
      if (frame.kind === 'result') expect(completedPlays(frames, at)).toBe(frame.play + 1);
      if (frame.kind === 'talk' && frames[at - 1]?.kind === 'result') expect(completedPlays(frames, at)).toBe(frame.play + 1);
    }
    expect(baseMask([true, false, true])).toBe(5);
    expect(RESULT).toMatchObject({ '2B': 'H2', DP: 'GDP', SH: 'SAC', E: 'ERR' });
  });

  it('preserves every source fence point instead of approximating it with a target park', () => {
    const context = { window: {} as { KaspenaPresentation?: { parkGeometry: { fenceDist: (shape: unknown, a: number) => number; wallH: (shape: unknown, a: number) => number } } } };
    runInNewContext(readFileSync(new URL('../src/match/vendor/park_geometry.js', import.meta.url), 'utf8'), context);
    const geometry = context.window.KaspenaPresentation!.parkGeometry;
    for (const layout of Object.values(LAYOUTS)) {
      const shape = parkFor(layout, 30000).shape;
      for (let angle = -45; angle <= 45; angle += 0.5) {
        expect(geometry.fenceDist(shape, angle)).toBeCloseTo(fenceAt(layout, angle).dist, 10);
        expect(geometry.wallH(shape, angle)).toBeCloseTo(fenceAt(layout, angle).wall, 10);
      }
    }
  });
});
