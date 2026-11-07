import { k } from '../i18n';
import type { Player } from '../model/types';
import type { LeagueState } from './state';
import { orgIds } from './state';
import { profileAcquisitionDate } from './profile-calendar';
import { profileAvailableAcquisitionCash } from './profile-cash-state';
import { createProfileContractTerm } from './profile-contract-term';
import { profileMajorSigningQuote, profileServiceMarketOffer, recordProfileContract } from './profile-service-contracts';
import { addMajorReserve, majorRosterPolicy, majorRosterProblemText } from './profile-major-roster';
import { distributionPlaces, profilePlannedPayroll, profilePayrollBudget } from './profile-organization';
import { deadMoney } from './market';

export function profileMlbPoolAsk(s: LeagueState, p: Player): number {
  const year = s.phase === 'regular' ? s.year : s.year + 1;
  // The stored amount is an annual rate. The existing daily salary calendar prorates
  // a midseason signing once; a second discount in the displayed offer would underpay it.
  return Math.max(profileServiceMarketOffer(p, year)!.annual,
    p.life?.unsigned != null && year <= p.life.unsigned + 1 ? p.life.unsignedAsk ?? 0 : 0);
}

export function profileMlbPoolProblem(s: LeagueState, p: Player): string | null {
  const club = s.user!.teamId, year = s.phase === 'regular' ? s.year : s.year + 1;
  const policy = majorRosterPolicy(s)!, reserve = s.majorRoster?.reserve[club];
  if (p.teamId || !['active', 'freeAgent'].includes(p.status)) return majorRosterProblemText({ kind: 'unavailable' });
  if (!reserve) return majorRosterProblemText({ kind: 'missingReserve' });
  const held = distributionPlaces(s, club, year - 1);
  if (reserve.length + held >= policy.reserveLimit) return majorRosterProblemText({ kind: 'reserve', maximum: policy.reserveLimit - held });
  if (orgIds(s, club).length + held >= policy.organizationLimit) return k('league.trade.canSignFromPool.c4dade95');
  const annual = profileMlbPoolAsk(s, p);
  const excess = profilePlannedPayroll(s, club, year) + deadMoney(s, year) + annual - profilePayrollBudget(s, club);
  if (excess > 0) return k('port.mlb.pool.budget');
  if ((profileAvailableAcquisitionCash(s, club) ?? -Infinity) < 0) return k('port.mlb.trade.cash');
  return null;
}

/** The same one-click pool contract now enters the MLB 40-man and P15 paths. */
export function signProfileMlbPool(s: LeagueState, p: Player): void {
  const problem = profileMlbPoolProblem(s, p);
  if (problem) throw new Error(problem);
  const club = s.user!.teamId, date = profileAcquisitionDate(s), year = s.phase === 'regular' ? s.year : s.year + 1;
  const annual = profileMlbPoolAsk(s, p), quote = profileMajorSigningQuote(s, p, year, annual, 1)!;
  const candidate = { ...p, service: structuredClone(p.service) };
  const contract = { teamId: club, kind: 'standard' as const, signedIn: Number(date.slice(0, 4)), signingBonus: 0,
    salaries: [{ season: year, amount: annual }] };
  recordProfileContract(s, candidate, contract, year, date, quote, { guarantee: true, basis: 'negotiated',
    term: createProfileContractTerm({ signedOn: date, salaries: contract.salaries, signingBonus: 0 }) });
  // addMajorReserve checks actual ownership, so attach the already validated agreement first.
  p.status = 'active'; p.teamId = club; p.contract = contract;
  p.service.majorContractService = candidate.service.majorContractService;
  delete p.service.profileFaDeclaration;
  s.rosters[club]!.futures.push(p.id);
  addMajorReserve(s, club, [p.id]);
  s.pool = (s.pool ?? []).filter(id => id !== p.id);
}
