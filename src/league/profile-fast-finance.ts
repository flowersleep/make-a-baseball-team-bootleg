import type { LeagueState } from './state';
import { profileOf } from '../rules/profile';
import { salaryIn } from './contracts';
import { recordProfileBasePay, type ProfileMajorService } from './profile-service-contracts';
import { initializeProfileHistoryFinanceEstimate, prepareProfileHistoryFinanceEstimate, profileHistoryFinanceYearClosed, validateProfileHistoryFinanceBook } from './profile-finance-estimates';

const owned = (s: LeagueState) => Object.values(s.players).filter(p => p.status === 'active' && p.teamId);

function completedClosure(s: LeagueState, year: number): boolean {
  const book = s.profileFinanceEstimates;
  if (!book) return false;
  validateProfileHistoryFinanceBook(s, year, book);
  const closure = book.fastClosures?.find(row => row.year === year);
  if (!closure) return false;
  if (!profileHistoryFinanceYearClosed(s, year)) throw new Error('Incomplete fast-history financial closure');
  for (const saved of closure.receipts) {
    const player = s.players[saved.id];
    if (!player) continue; // Original retirement prunes minor-only players; the closed estimate survives.
    const rows = player.service.majorContractService?.salaryPayments.filter(row => row.season === year);
    if (!rows || rows.length !== 1 || rows[0]!.basis !== saved.basis || rows[0]!.basePaid !== saved.basePaid) throw new Error('Fast-history closure has no matching B-pay evidence');
  }
  return true;
}

/** Prepare both the estimate book and individual B-pay ledgers before committing anything.
 * No whole LeagueState clone, actual-pay receipt, live-cash transaction or new salary rule. */
export function closeProfileFastHistoryYear(s: LeagueState, year: number, projection: 'annual-contract-projection' | 'initial-minor-contract-projection' = 'annual-contract-projection'): void {
  if (!profileOf(s.league ?? 'kbo').serviceArbitration) return;
  if (completedClosure(s, year)) return;
  if (profileHistoryFinanceYearClosed(s, year)) throw new Error('F-est exists without its atomic B-pay closure');
  const players = owned(s);
  if (!players.length) throw new Error('Cannot close an empty organization year');
  if (projection === 'initial-minor-contract-projection' && players.some(p => p.contract?.major?.kind !== 'minor' || !p.profileMinorPayroll?.firstSignedOn.startsWith(`${year}-`))) throw new Error('First-year F-est requires the new R1 minor contracts');
  const nextBook = prepareProfileHistoryFinanceEstimate(s, year, projection);
  const payments: { id: string; ledger: ProfileMajorService }[] = [];
  for (const p of players) {
    if (!p.contract) throw new Error('Fast-history B-pay requires an owned contract');
    // Preserve the approved conservative unknown-period baseline, not AAV or bonus cash.
    const amount = Math.max(salaryIn(p, year), p.contract.major?.minorAnnualMinimum ?? 0);
    const service = { ...p.service, ...(p.service.majorContractService ? { majorContractService: structuredClone(p.service.majorContractService) } : {}) };
    const projected = { ...p, service };
    recordProfileBasePay(s, projected, year, amount, 'conservative-bootstrap');
    const rows = projected.service.majorContractService!.salaryPayments.filter(row => row.season === year);
    if (rows.length !== 1) throw new Error('Duplicate B-pay evidence for one season');
    payments.push({ id: p.id, ledger: projected.service.majorContractService! });
  }
  (nextBook.fastClosures ??= []).push({ year, receiptCount: payments.length,
    receipts: payments.map(row => { const paid = row.ledger.salaryPayments.find(p => p.season === year)!; return { id: row.id, basePaid: paid.basePaid, basis: 'conservative-bootstrap' as const }; }), projection });
  // All validations above are synchronous/read-only; these assignments cannot partially fail.
  s.profileFinanceEstimates = nextBook;
  for (const row of payments) s.players[row.id]!.service.majorContractService = row.ledger;
}

/** Used before growth/retirement. The initial empty year receives opening cash only. */
export function prepareProfileFastHistoryYearEnd(s: LeagueState): void {
  if (!profileOf(s.league ?? 'kbo').serviceArbitration) return;
  if (owned(s).length) closeProfileFastHistoryYear(s, s.year);
  else {
    initializeProfileHistoryFinanceEstimate(s, s.year);
    if (s.profileFinanceEstimates!.origin.year !== s.year || s.profileFinanceEstimates!.seasons.length) throw new Error('Only the initial history year may have empty organizations');
  }
}

/** Direct callers must supply the same closed snapshot as fastOffseason. The sole exception is
 * the explicitly empty first year, closed after R1 creation but before next-year promotion. */
export function requireProfileFastHistoryWinter(s: LeagueState): boolean {
  if (!owned(s).length) {
    initializeProfileHistoryFinanceEstimate(s, s.year);
    if (s.profileFinanceEstimates!.origin.year === s.year && !s.profileFinanceEstimates!.seasons.length) return true;
  }
  if (!completedClosure(s, s.year)) throw new Error('Fast-history winter requires the completed pre-growth F-est/B-pay snapshot');
  return false;
}
