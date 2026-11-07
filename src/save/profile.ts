import { profileRule5ReturnSaveProblem } from '../league/profile-rule5-return-validation';
import { k } from '../i18n';
import { isLeagueId, profileOf } from '../rules/profile';
import { profileContractTermProblem } from '../league/profile-contract-term';
import { profileSavedFinanceProblem } from '../league/profile-finance-validation';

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
  if (state.league === 'mlb' && ['mlb-2026-v2','mlb-2026-v3'].includes(String(state.leagueVersion))) {
    const players = (raw as { players?: unknown }).players;
    if (players && typeof players === 'object' && !Array.isArray(players)) {
      for (const player of Object.values(players)) {
        if (!player || typeof player !== 'object') continue; // The common schema owns invalid players.
        const contract = (player as { contract?: unknown }).contract;
        if (contract != null && profileContractTermProblem(contract)) {
          return { problem: 'damaged', message: k('port.profile.contractTermsIncomplete') };
        }
      }
    }
  }
  if (state.league === 'mlb' && state.leagueVersion === 'mlb-2026-v3' && (profileSavedFinanceProblem(raw, profile) || profileRule5ReturnSaveProblem(raw))) {
    return { problem: 'damaged', message: k('port.profile.financeHistoryIncomplete') };
  }
  return null;
}
