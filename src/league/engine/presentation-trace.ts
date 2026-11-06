import type { ResolvedTrace, TraceBase, TraceFielder, TraceState } from './types';

/** A side-channel recorder. It reads snapshots and explicit scored/retired identities only. */
export interface TraceDraft {
  kind: ResolvedTrace['kind'];
  inning: number;
  top: boolean;
  defense: TraceFielder[];
  before: TraceState;
  batter?: string;
  scored: string[];
  retired: Set<string>;
  attempted?: Map<string, TraceBase | 'home'>;
  fielder?: TraceFielder;
}

export function finishTrace(draft: TraceDraft, after: TraceState): ResolvedTrace {
  const moves: ResolvedTrace['moves'] = [];
  const resolve = (id: string, from: 'batter' | TraceBase) => {
    const base = after.bases.indexOf(id);
    const to = draft.scored.includes(id) ? 'home' : draft.retired.has(id) ? 'out' : base >= 0 ? (base + 1) as TraceBase : null;
    if (to !== null && to !== from) moves.push({ id, from, to, ...(to === 'out' && draft.attempted?.has(id) ? { attemptedTo: draft.attempted.get(id)! } : {}) });
  };
  // Lead runners before trailing runners; this is a list of resolved transitions, not timing.
  for (const base of [3, 2, 1] as const) {
    const id = draft.before.bases[base - 1];
    if (id) resolve(id, base);
  }
  if (draft.batter) resolve(draft.batter, 'batter');
  return { kind: draft.kind, inning: draft.inning, top: draft.top, defense: draft.defense,
    before: draft.before, after, moves, ...(draft.fielder ? { fielder: draft.fielder } : {}) };
}
