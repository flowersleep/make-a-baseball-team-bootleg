import {mlbCareerAlignment} from '../rules/profiles/mlb-career-alignment';
import { getLocale } from '../i18n';
import messages from '../i18n/profiles/npb-founding.json';
import { leagueProfile } from '../rules/profile';
import type { ExpansionSettings, LeagueState } from './state';
import type { GameRuleContext } from '../rules/game';
import type { ProfileClubAssignments } from '../rules/founding';

export const foundingMessage = (key: 'deposit' | 'depositRefund' | 'assignmentRequired') => messages[key][getLocale()];
export const foundingSavedMessage = (key: 'deposit' | 'depositRefund') => messages[key].ko;

/** Validate before mutation: an expansion ID never implies a league or farm group. */
export function foundingAssignments(settings: ExpansionSettings, userId: string, companionId: string,
  context?: { seed: string; firstTeamYear: number }): ProfileClubAssignments | undefined {
  const policy = leagueProfile().founding;
  if (!policy) return undefined;
  if (policy.resolveAssignments) {
    if (!context) throw new Error('Automatic founding assignments need the saved seed and first-team year');
    if(settings.leagueScenario==='mlbExpansion'||settings.leagueScenario==='mlbMontreal')return mlbCareerAlignment({...context,cityId:settings.cityId,userId,companionId});
    return policy.resolveAssignments({ ...context, cityId: settings.cityId, userId, companionId });
  }
  const choice = settings.profileAssignment;
  if (!choice || !policy.leagues.includes(choice.league) || !policy.expansionFarmGroups.includes(choice.farmGroup)) throw new Error(foundingMessage('assignmentRequired'));
  const otherLeague = policy.leagues.find((id) => id !== choice.league)!;
  const otherFarm = policy.expansionFarmGroups.find((id) => id !== choice.farmGroup)!;
  return { leagues: { ...policy.baseLeagues, [userId]: choice.league, [companionId]: otherLeague }, farms: { [userId]: choice.farmGroup, [companionId]: otherFarm } };
}

/** Original contexts are returned untouched when no league assignment policy exists. */
export function profileGameContext(s: LeagueState, context: GameRuleContext): GameRuleContext {
  const policy = leagueProfile().founding;
  if (!policy) return context;
  const homeLeague = s.profileAssignments?.leagues[context.homeId] ?? policy.baseLeagues[context.homeId];
  if (!homeLeague) throw new Error(`Missing home league: ${context.homeId}`);
  return { ...context, homeLeague };
}

export function refundFoundingDeposit(s: LeagueState, year: number): void {
  const deposit = s.user?.foundingDeposit;
  if (!deposit || deposit.returnedIn !== undefined || year < deposit.returnIn) return;
  s.user!.fund += deposit.amount;
  s.user!.ledger.push({ year, label: foundingSavedMessage('depositRefund'), amount: deposit.amount, capital: true });
  deposit.returnedIn = year;
}
