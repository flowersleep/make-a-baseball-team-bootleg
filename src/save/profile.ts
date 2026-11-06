import { k } from '../i18n';
import { isLeagueId, profileOf } from '../rules/profile';

export interface LeagueSaveProblem {
  problem: 'leagueUnavailable' | 'leagueVersion' | 'damaged';
  message: string;
}

/** Inspect before repair/migration. Unsupported league data must never enter KBO replay or be quarantined
 * as file corruption. This check deliberately leaves both the state and the active era untouched. */
export function leagueSaveProblem(raw: unknown): LeagueSaveProblem | null {
  if (!raw || typeof raw !== 'object') return null; // The normal state schema owns this error.
  const state = raw as { league?: unknown; leagueVersion?: unknown };
  if (state.league === undefined || state.league === 'kbo') {
    if (state.leagueVersion !== undefined) return { problem: 'damaged', message: k('port.profile.unexpectedVersion') };
    return null;
  }
  const unavailable = (): LeagueSaveProblem => ({ problem: 'leagueUnavailable', message: k('port.profile.saveUnavailable', { league: String(state.league) }) });
  if (!isLeagueId(state.league)) return unavailable();
  let profile;
  try { profile = profileOf(state.league); } catch { return unavailable(); }
  if (state.leagueVersion !== profile.version) return {
    problem: 'leagueVersion',
    message: k('port.profile.saveVersion', { league: state.league, version: String(state.leagueVersion ?? ''), current: profile.version }),
  };
  return null;
}
