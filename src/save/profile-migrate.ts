import type { LeagueState } from '../league/state';
import { isProfileFinancePristineStart, profileFastFinanceBounds } from '../league/profile-finance-validation';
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
}, {
  league: 'mlb', from: 'mlb-2026-v1', to: 'mlb-2026-v2',
  apply(state) {
    // Only an untouched empty bootstrap has no contract/history facts to recover. Populated v1
    // snapshots lack explicit agreement terms; never infer them from mixed historical salary rows.
    const initialKeys = new Set(['sim', 'seed', 'league', 'leagueVersion', 'era', 'year', 'phase', 'teams',
      'players', 'rosters', 'schedule', 'next', 'scores', 'lines', 'arms', 'rotation', 'injuries', 'away',
      'countedThrough', 'postseason', 'history', 'international', 'user', 'pending', 'offseason', 'futures']);
    if (Object.keys(state).some(key => !initialKeys.has(key)) || state.phase !== 'offseason' || state.next !== 0 ||
      state.user !== null || state.pending !== null || state.offseason !== null || state.futures !== null || state.countedThrough !== null) return false;
    for (const key of ['players', 'lines', 'arms', 'rotation', 'injuries', 'away'] as const) {
      if (!state[key] || typeof state[key] !== 'object' || Array.isArray(state[key]) || Object.keys(state[key]).length) return false;
    }
    for (const key of ['schedule', 'scores', 'postseason', 'history', 'international'] as const) {
      if (!Array.isArray(state[key]) || state[key].length) return false;
    }
    return state.teams.length === 30 && new Set(state.teams.map(team => team.id)).size === 30 &&
      Object.keys(state.rosters).length === 30 && state.teams.every(team => {
        const roster = state.rosters[team.id];
        return roster && Object.keys(roster).length === 3 && ['active', 'futures', 'third'].every(key =>
          Array.isArray(roster[key as keyof typeof roster]) && roster[key as keyof typeof roster].length === 0);
      });
  },
}, {
  league: 'mlb', from: 'mlb-2026-v2', to: 'mlb-2026-v3',
  apply(state) {
    const bounds = profileFastFinanceBounds(state.era ?? 0);
    return isProfileFinancePristineStart(state, bounds.firstYear, bounds.lastFastYear,
      Object.keys(profileOf('mlb').founding?.baseLeagues ?? {}));
  },
}, {
  league: 'npb', from: 'npb-2026-v3', to: 'npb-2026-v4',
  // Calibration affects future games and quotes. Never replay completed games or
  // replace the user's existing contracts, money, pending decision or roster.
  apply: () => true,
}, {
  league: 'mlb', from: 'mlb-2026-v3', to: 'mlb-2026-v4',
  apply: () => true,
}, {
  league: 'npb', from: 'npb-2026-v4', to: 'npb-2026-v5',
  // Upstream 2.0.84 changes the common game engine. Keep all already-played facts.
  apply: () => true,
}, {
  league: 'mlb', from: 'mlb-2026-v4', to: 'mlb-2026-v5',
  apply: () => true,
}, {
  // Club content affects future choices only. Keep every played game and signed obligation.
  league: 'npb', from: 'npb-2026-v5', to: 'npb-2026-v6',
  apply: () => true,
}, {
  league: 'mlb', from: 'mlb-2026-v5', to: 'mlb-2026-v6',
  apply: () => true,
}, {
  // Upstream 2.0.85-2.0.90 changes the common FA, returnee and foreign-player code. Keep all already-played facts.
  league: 'npb', from: 'npb-2026-v6', to: 'npb-2026-v7',
  apply: () => true,
}, {
  league: 'mlb', from: 'mlb-2026-v6', to: 'mlb-2026-v7',
  apply: () => true,
}, {
  // The real past is written when a league is made (real-history.ts); a saved league keeps the history it has.
  league: 'npb', from: 'npb-2026-v7', to: 'npb-2026-v8',
  apply: () => true,
}, {
  league: 'mlb', from: 'mlb-2026-v7', to: 'mlb-2026-v8',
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

/** Metadata-only lookup. An available route is not proof that a full snapshot can migrate. */
export const hasProfileMigrationRoute = (raw: unknown): boolean => !!pathFor(raw)?.length;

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
