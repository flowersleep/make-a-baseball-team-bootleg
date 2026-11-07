import { afterEach, beforeEach, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState, runProfileHistoryWinter } from '../src/league/history';
import { closeProfileFastHistoryYear, prepareProfileFastHistoryYearEnd } from '../src/league/profile-fast-finance';
import { initializeProfileHistoryFinanceEstimate, recordProfileHistoryFinanceEstimate, validateProfileHistoryFinanceBook } from '../src/league/profile-finance-estimates';
import { fillProfileHistoryVacancies } from '../src/league/profile-major-history';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });
function populated() {
  const s = createHistoryState('fast-finance-full');
  s.profileHistory = { kind: 'fast', throughYear: 2014 };
  initializeProfileHistoryFinanceEstimate(s, 1995);
  fillProfileHistoryVacancies(s, 1995);
  return s;
}

it('initializes approved opening cash without granting empty clubs a season of revenue', () => {
  const s = createHistoryState('empty-fast-finance'); s.year = 1995;
  s.profileHistory = { kind: 'fast', throughYear: 2014 };
  prepareProfileFastHistoryYearEnd(s);
  expect(s.profileFinanceEstimates!.origin).toMatchObject({ year: 1995, source: 'approved-standard-operating-plan', openingCash: 70_000 });
  expect(s.profileFinanceEstimates!.seasons).toEqual([]);
  expect(Object.values(s.profileFinanceEstimates!.clubs).every(row => row.cash === 70_000)).toBe(true);
  const book = structuredClone(s.profileFinanceEstimates);
  expect(() => recordProfileHistoryFinanceEstimate(s, 1995)).toThrow('empty club');
  expect(s.profileFinanceEstimates).toEqual(book);
});

it('rejects direct ordinary winter calls without pre-growth closure, including one-club administrative fixtures', () => {
  const s = populated(), before = structuredClone(s);
  expect(() => runProfileHistoryWinter(s, 1996)).toThrow('completed pre-growth');
  expect(s).toEqual(before);
  s.teams = s.teams.slice(0,1);
  expect(() => closeProfileFastHistoryYear(s, 1995)).toThrow('all 30 or 32');
});

it('prepares B-pay and F-est together, rejecting conflicts without partially adding either side', () => {
  const s = populated(), p = Object.values(s.players)[0]!;
  p.service.majorContractService!.salaryPayments.push({ season: 1995, basePaid: 1, basis: 'actual' });
  const before = structuredClone(s);
  expect(() => closeProfileFastHistoryYear(s, 1995)).toThrow('Conflicting base-pay');
  expect(s).toEqual(before);
  expect(() => prepareProfileFastHistoryYearEnd(s)).toThrow('Conflicting base-pay');
  expect(s).toEqual(before);
  p.service.majorContractService!.salaryPayments.pop();
  closeProfileFastHistoryYear(s, 1995);
  expect(s.profileFinanceEstimates!.seasons).toHaveLength(30);
  expect(s.profileFinanceEstimates!.fastClosures![0]!.receipts).toHaveLength(5_250);
  const payments = structuredClone(p.service.majorContractService!.salaryPayments);
  p.status = 'retired'; p.teamId = null; // Closing evidence survives a subsequent retirement.
  const book = structuredClone(s.profileFinanceEstimates);
  closeProfileFastHistoryYear(s, 1995);
  expect(s.profileFinanceEstimates).toEqual(book);
  expect(p.service.majorContractService!.salaryPayments).toEqual(payments);
});

it('rejects actual years, missing provenance, skipped/partial years and inconsistent closing balances', () => {
  const s = populated(); closeProfileFastHistoryYear(s, 1995);
  const book = structuredClone(s.profileFinanceEstimates!);
  s.profileHistory!.kind = 'simulated';
  expect(() => closeProfileFastHistoryYear(s, 1995)).toThrow('actual financial year');
  expect(s.profileFinanceEstimates).toEqual(book);
  s.profileHistory!.kind = 'fast'; s.year = 1997;
  expect(() => initializeProfileHistoryFinanceEstimate(s, 1997)).toThrow('preceding annual');
  s.year = 1995;
  const partial = structuredClone(book); partial.seasons.pop();
  expect(() => validateProfileHistoryFinanceBook(s, 1995, partial)).toThrow('Partial or duplicate F-est');
  const wrong = structuredClone(book); wrong.clubs[s.teams[0]!.id]!.cash += 1;
  expect(() => validateProfileHistoryFinanceBook(s, 1995, wrong)).toThrow('differs');
  const missing = { ...book, origin: undefined };
  expect(() => validateProfileHistoryFinanceBook(s, 1995, missing as unknown as typeof book)).toThrow('origin');
});

it('compares saved B-pay amounts, exact participation and single-season rows on a duplicate close', () => {
  const s = populated(); closeProfileFastHistoryYear(s, 1995);
  const book = structuredClone(s.profileFinanceEstimates!), p = Object.values(s.players)[0]!;
  const row = p.service.majorContractService!.salaryPayments.find(row => row.season === 1995)!;
  const amount = row.basePaid;
  row.basePaid += 1;
  expect(() => closeProfileFastHistoryYear(s, 1995)).toThrow('matching B-pay');
  row.basePaid = amount;
  p.service.majorContractService!.salaryPayments.push({ ...row });
  expect(() => closeProfileFastHistoryYear(s, 1995)).toThrow('matching B-pay');
  p.service.majorContractService!.salaryPayments.pop();
  s.profileFinanceEstimates!.fastClosures![0]!.receipts.pop();
  expect(() => closeProfileFastHistoryYear(s, 1995)).toThrow('closure');
  s.profileFinanceEstimates = structuredClone(book);
  s.profileFinanceEstimates.fastClosures![0]!.projection = 'initial-minor-contract-projection';
  expect(() => closeProfileFastHistoryYear(s, 1995)).toThrow('closure');
});
