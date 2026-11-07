import type { Player } from '../model/types';
import type { LeagueState } from './state';
import { inMajorDayScope } from './profile-ownership-scope';
import { requireProfileContractTerm } from './profile-contract-term';
import type { ProfileMajorContractTerms } from './profile-major-payroll';

export interface FixedPayTerm {
  year: number;
  term: ReturnType<typeof requireProfileContractTerm>;
  annual: number | undefined;
}
const fixed = new WeakMap<ProfileMajorContractTerms, FixedPayTerm>();

/** Accepted major-term records are replaced by contract actions, never edited in place.
 * After full validation, freeze only these signed facts during real civil-day play. This
 * leaves the player's contract/history mutable and changes no serialized value or order. */
export function fixedPayrollContract(s: LeagueState, contract: Player['contract'], year: number): FixedPayTerm | undefined {
  const major = contract?.major;
  if (!major) return undefined;
  const saved = fixed.get(major);
  if (saved?.year === year) return saved;
  if (!saved && !inMajorDayScope(s)) return undefined;
  const term = requireProfileContractTerm(contract);
  if (!saved) {
    for (const row of term.salaries) Object.freeze(row);
    Object.freeze(term.salaries);
    Object.freeze(term);
    Object.freeze(major);
  }
  const result = { year, term, annual: term.salaries[year - term.firstSeason]?.amount };
  fixed.set(major, result);
  return result;
}
