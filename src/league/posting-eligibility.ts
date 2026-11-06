import type { Player } from '../model/types';
import type { LeaguePostingMarketPolicy } from '../rules/posting-market';
import { addCalendarDays } from './profile-calendar';

export interface PostingEligibility {
  route: 'major' | 'minor' | 'unknown';
  basis: 'prior-us-contract' | 'age-and-recorded-seasons' | 'under-age' | 'short-professional-history' | 'missing-professional-evidence';
  checkedOn: string; age: number; professionalYears: number[];
}
export function ageOn(p: Pick<Player, 'birthday'>, date: string): number {
  addCalendarDays(date, 0); addCalendarDays(p.birthday, 0);
  return Number(date.slice(0, 4)) - Number(p.birthday.slice(0, 4)) - Number(date.slice(5) < p.birthday.slice(5));
}
/** A recorded active/game season is positive evidence. proSince is only an upper-bound check:
 * missing historical seasons never become six credited seasons merely by subtraction. */
export function postingEligibility(p: Player, date: string, policy: LeaguePostingMarketPolicy): PostingEligibility {
  const age = ageOn(p, date), year = Number(date.slice(0, 4));
  const professionalYears = [...new Set(p.career.filter((row) => row.year >= p.proSince && row.year < year + Number(date.slice(5) >= '11-01')
    && (row.days > 0 || (row.bat?.g ?? 0) > 0 || (row.pit?.g ?? 0) > 0)).map((row) => row.year))].sort((a, b) => a - b);
  const base = { checkedOn: date, age, professionalYears };
  if (p.mlb?.entryContract?.approved && p.mlb.entryContract.signedOn <= date) return { ...base, route: 'major', basis: 'prior-us-contract' };
  if (age < policy.international.ageExemption) return { ...base, route: 'minor', basis: 'under-age' };
  if (professionalYears.length >= policy.international.professionalSeasonsExemption) return { ...base, route: 'major', basis: 'age-and-recorded-seasons' };
  if (Number.isInteger(p.proSince) && p.proSince > year - policy.international.professionalSeasonsExemption + 1) return { ...base, route: 'minor', basis: 'short-professional-history' };
  return { ...base, route: 'unknown', basis: 'missing-professional-evidence' };
}
export interface InternationalPostingRegistration {
  playerId: string; period: number; registeredOn: string;
  evidence: 'simulated-administration' | 'recorded-registration';
  /** Never generated automatically to excuse an absent timely registration. */
  exception?: { approvedOn: string; reference: string };
}
export function validPostingRegistration(row: InternationalPostingRegistration, date: string, policy: LeaguePostingMarketPolicy): boolean {
  try { addCalendarDays(row.registeredOn, 0); addCalendarDays(date, 0); } catch { return false; }
  if (!Number.isInteger(row.period) || row.period !== Number(date.slice(0, 4)) || row.registeredOn > date) return false;
  const deadline = `${row.period - 1}-${policy.international.registrationDeadline}`;
  if (row.registeredOn <= deadline) return true;
  if (!row.exception?.reference.trim() || row.exception.approvedOn < row.registeredOn || row.exception.approvedOn > date) return false;
  try { addCalendarDays(row.exception.approvedOn, 0); return true; } catch { return false; }
}
export function firstMinorTerm(p: Player, signedOn: string, policy: LeaguePostingMarketPolicy): number {
  const term = policy.international.minorTerm;
  let preceding = `${signedOn.slice(0, 4)}-${term.ageDate}`;
  if (preceding > signedOn) preceding = `${Number(signedOn.slice(0, 4)) - 1}-${term.ageDate}`;
  return ageOn(p, preceding) >= term.age ? term.older : term.younger;
}
