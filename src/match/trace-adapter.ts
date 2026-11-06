import type { ResolvedTrace, TraceFielder, TraceMove } from '../league/engine/types';

const POSITION: Record<TraceFielder['pos'], string> = { P: '-2', C: '0', '1B': '1', '2B': '2', '3B': '3', SS: '4', LF: '5', CF: '6', RF: '7' };
export interface RunnerMotion {
  id: string; name: string; from: number; to: number; out: boolean;
  sourceFrom: TraceMove['from']; sourceTo: TraceMove['to'];
}

/** No identities, substitutions, fielder choices or runner endpoints are inferred here. */
export function tracePresentation(trace: ResolvedTrace, phase: 'before' | 'after', nameOf: (id: string) => string) {
  const state = trace[phase], defense = phase === 'after' ? trace.defenseAfter ?? trace.defense : trace.defense;
  const defNames: Record<string, string> = {}, defIds: Record<string, string> = {};
  const runNames: Record<number, string> = {}, runIds: Record<number, string> = {};
  for (const player of defense) { defNames[POSITION[player.pos]] = nameOf(player.id); defIds[POSITION[player.pos]] = player.id; }
  state.bases.forEach((id, i) => { if (id) { runNames[i + 1] = nameOf(id); runIds[i + 1] = id; } });
  const runs: RunnerMotion[] = [];
  let batter: RunnerMotion | undefined;
  const canAnimate = trace.kind !== 'placedRunner' && trace.kind !== 'substitution';
  if (canAnimate) {
    const motion = (move: TraceMove): RunnerMotion => {
      const from = move.from === 'batter' ? 0 : move.from;
      // The engine does not record the tag location. An out removes this runner without guessing a path.
      const attempt = move.attemptedTo;
      const to = move.to === 'home' ? 4 : move.to === 'out' ? (attempt === 'home' ? 4 : attempt ?? from) : move.to;
      return { id: move.id, name: nameOf(move.id), from, to, out: move.to === 'out', sourceFrom: move.from, sourceTo: move.to };
    };
    trace.before.bases.forEach((id, i) => {
      if (!id) return;
      const move = trace.moves.find(m => m.id === id);
      runs.push(move ? motion(move) : { id, name: nameOf(id), from: i + 1, to: i + 1, out: false, sourceFrom: (i + 1) as 1 | 2 | 3, sourceTo: (i + 1) as 1 | 2 | 3 });
    });
    const move = trace.moves.find(m => m.from === 'batter');
    if (move) batter = motion(move);
  }
  return {
    state, defNames, defIds, runNames, runIds, runs, batter, canAnimate,
    fielder: trace.fielder ? POSITION[trace.fielder.pos] : null,
    fielderName: trace.fielder ? nameOf(trace.fielder.id) : '',
    fielderId: trace.fielder?.id,
  };
}
