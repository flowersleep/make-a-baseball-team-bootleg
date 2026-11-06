import type { PitchFrame } from '../league/pitchfeed';
import type { PlayResult } from '../league/engine/types';
import { fenceAt, type ParkLayout } from '../league/layout';

/** Presentation-only translation. Persistent source identifiers and outcomes stay unchanged. */
export const RESULT = {
  HR: 'HR', '3B': 'H3', '2B': 'H2', '1B': 'H1', BB: 'BB', HBP: 'HBP', K: 'K',
  DP: 'GDP', SF: 'SF', SH: 'SAC', E: 'ERR', OUT: 'OUT',
} satisfies Record<PlayResult, string>;

export const baseMask = (bases: readonly boolean[]) => bases.reduce((n, on, i) => n | (on ? 1 << i : 0), 0);

export function plateStart(frames: readonly PitchFrame[], at: number): number {
  for (let n = at; n >= 0; n--) if (frames[n]?.kind === 'up' || frames[n]?.kind === 'change' || frames[n]?.kind === 'event') return n;
  return 0;
}

/** A commentary frame after a result must not rewind the parent score. */
export function completedPlays(frames: readonly PitchFrame[], at: number): number {
  const current = frames[at];
  if (!current) return 0;
  const complete = frames.slice(0, at + 1).some((f) => f.play === current.play && f.kind === 'result');
  return current.play + (complete ? 1 : 0);
}

/** Every fence point is retained; Kaspena's renderer queries the source interpolation. */
export function parkFor(layout: ParkLayout, capacity: number) {
  return {
    capacity,
    shape: {
      lf: fenceAt(layout, -45).dist, lc: fenceAt(layout, -22.5).dist, cf: fenceAt(layout, 0).dist,
      rc: fenceAt(layout, 22.5).dist, rf: fenceAt(layout, 45).dist,
      fh: [-45, 0, 45].map((angle) => fenceAt(layout, angle).wall),
      sourceLayout: { dist: [...layout.dist], wall: [...layout.wall] },
      // Inherited Kaspena presentation rule; this is a visual stand approximation, not source stadium data.
      decks: capacity >= 34000 ? 2 : 1,
      cap: capacity, id: 0,
      // Roof is intentionally omitted: the source has no roof data, and the viewing camera removes roofs.
    },
  };
}

export const CALL_LABEL = {
  ball: '볼', strike: '루킹 스트라이크', swing: '헛스윙', foul: '파울', play: '인플레이', hbp: '몸에 맞는 공',
} as const;
