import type { Contract, Player } from '../model/types';
import type { LeagueState } from './state';
import { profileAcquisitionDate } from './profile-calendar';
import { createProfileContractTerm, profileContractAnnual } from './profile-contract-term';
import { profileMajorSigningQuote, recordProfileContract } from './profile-service-contracts';

/** Attach the existing MLB contract/payroll metadata to a shared pre-FA extension.
 * Preserve the current year's accepted pay; only the offered future rows change. */
export function recordProfileExtension(s: LeagueState, p: Player, contract: Contract, start: number): void {
  if (s.league !== 'mlb') return;
  if (p.contract?.major?.kind !== 'major') throw new Error('A major contract is required for this extension');
  const date = profileAcquisitionDate(s), current = Number(date.slice(0, 4));
  const future = contract.salaries.filter(row => row.season >= start);
  const rows = future.map(row => ({ ...row }));
  if (current < start) {
    const amount = profileContractAnnual(p.contract, current);
    if (amount !== undefined) rows.unshift({ season: current, amount });
  }
  const quote = profileMajorSigningQuote(s, p, start, future[0]!.amount, future.length)!;
  const term = createProfileContractTerm({ signedOn: date, salaries: rows, signingBonus: 0 });
  contract.salaries = [...contract.salaries.filter(row => row.season < term.firstSeason), ...rows];
  recordProfileContract(s, p, contract, start, date, quote, { guarantee: true, basis: 'negotiated', term });
}
