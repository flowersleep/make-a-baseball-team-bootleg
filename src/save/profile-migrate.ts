import type { LeagueState } from '../league/state';
import { withEra } from '../league/era';
import { migrateProfileOffseasonStep } from '../league/profile-offseason';
import { isLeagueId, profileOf, type LeagueId } from '../rules/profile';

export interface ProfileMigrationInfo { league: LeagueId; from: string; to: string }
type Step = ProfileMigrationInfo & { apply: (state: LeagueState) => boolean };

/** Explicit routes only. A different/unknown profile version never falls through to KBO migration. */
const STEPS: readonly Step[] = [{
  league: 'npb', from: 'npb-2026-v1', to: 'npb-2026-v2',
  apply(state) {
    if (state.offseason) {
      const cursor = withEra(state, () => migrateProfileOffseasonStep(state));
      if ('problem' in cursor) return false;
      state.offseason.step = cursor.step;
    }
    // A v1 single-league vote could delete the derived side maps. Restore them only from the
    // independently saved founding assignments, never by guessing from rank, city or player names.
    if (state.twelve && (!state.leagueSides || !state.twelve.leagues || state.twelve.format !== 'two')) {
      const assignments = state.profileAssignments?.leagues;
      if (!assignments || !Array.isArray(state.teams) || state.teams.some((team) => !['central', 'pacific'].includes(assignments[team.id]!))) return false;
      const sides = Object.fromEntries(state.teams.map((team) => [team.id, assignments[team.id] === 'central' ? 'dream' as const : 'magic' as const]));
      if (Object.values(sides).filter((side) => side === 'dream').length !== state.teams.length / 2) return false;
      state.leagueSides = { sides, playoffs: 'npb' };
      state.twelve.leagues = { ...sides };
      state.twelve.format = 'two';
    }
    // Votes and changed-rule history remain on disk. The v2 profile no longer applies unsupported
    // Korean board rules. Resume a save waiting at that now-unavailable optional decision.
    if (state.pending?.kind === 'board') {
      state.pending = null;
      if (state.offseason) state.offseason.boardHeld = true;
    }
    return true;
  },
}, {
  league: 'npb', from: 'npb-2026-v2', to: 'npb-2026-v3',
  // New default parks/weather apply to future simulation only. Keep every recorded result,
  // pending event, saved stadium edit and ledger entry; never reconstruct old park snapshots.
  apply: () => true,
}];

function pathFor(raw: unknown): Step[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const { league, leagueVersion } = raw as { league?: unknown; leagueVersion?: unknown };
  if (!isLeagueId(league) || league === 'kbo' || typeof leagueVersion !== 'string') return null;
  let target: string;
  try { target = profileOf(league).version; } catch { return null; }
  if (leagueVersion === target) return null;
  const path: Step[] = [], seen = new Set<string>();
  let version = leagueVersion;
  while (version !== target) {
    if (seen.has(version)) return null;
    seen.add(version);
    const step = STEPS.find((item) => item.league === league && item.from === version);
    if (!step) return null;
    path.push(step); version = step.to;
  }
  return path;
}

/** The caller validates the new state before accepting it. Failure cannot mutate the source snapshot. */
export function migrateLeagueSnapshot(raw: unknown): { state: LeagueState; info: ProfileMigrationInfo } | null {
  const path = pathFor(raw);
  if (!path?.length) return null;
  const state = structuredClone(raw) as LeagueState;
  try {
    for (const step of path) { if (!step.apply(state)) return null; state.leagueVersion = step.to; }
  } catch { return null; } // Malformed/irrecoverable dated checkpoints cannot partially migrate.
  return { state, info: { league: path[0]!.league, from: path[0]!.from, to: path.at(-1)!.to } };
}
