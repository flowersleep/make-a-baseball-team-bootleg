import type { Player } from '../model/types';
import type { LeagueServiceArbitrationPolicy } from '../rules/profiles/mlb-contracts';
import { requireProfileContractTerm } from './profile-contract-term';
import { profileServiceDays } from './profile-service-contracts';

/** 2022–26 CBA XX(B)(1): expiry plus six years' major service. Nationality, public
 * grade, college status and a previous FA signing do not restart that entitlement.
 * This identifies owned expiring players, not every already-released market candidate. */
export function profileServiceFreeAgent(p: Player, next: number, policy: LeagueServiceArbitrationPolicy): boolean {
  if (!Number.isSafeInteger(next) || next < 2 || next > 9999) throw new Error('Invalid service free-agency season');
  if (p.status !== 'active' || !p.teamId) return false;
  if (p.contract && requireProfileContractTerm(p.contract).lastSeason >= next) return false;
  if (p.service.optionFree === next - 1) return true;
  return profileServiceDays(p, policy) >= policy.freeAgencyYears * policy.serviceDaysPerYear;
}
