import { afterEach, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { initializeProfileHistoryFinanceEstimate, recordProfileHistoryFinanceEstimate } from '../src/league/profile-finance-estimates';
import { createHistoryState } from '../src/league/history';
import { fillProfileHistoryVacancies } from '../src/league/profile-major-history';

let restore: (() => void) | undefined;
afterEach(() => { restore?.(); setEra(null); });

it('writes a complete idempotent F-est year without fabricating payments or actual attendance', () => {
  restore = registerProfileForTest(MLB_PROFILE);
  setEra({ league: 'mlb' });
  const s = createHistoryState('pure-finance-origin');
  s.profileHistory = { kind: 'fast', throughYear: 2014 };
  initializeProfileHistoryFinanceEstimate(s, 1995);
  fillProfileHistoryVacancies(s, 1995);
  const salaryEvidence = structuredClone(Object.values(s.players).map(p => p.service.majorContractService?.salaryPayments));
  recordProfileHistoryFinanceEstimate(s, 1995);
  const book = structuredClone(s.profileFinanceEstimates!);
  expect(book.seasons).toHaveLength(30);
  expect(book.seasons.every(row => row.basis === 'F-est' && row.closingCash === Math.round((row.openingCash + row.net) * 1_000) / 1_000)).toBe(true);
  expect(Object.values(s.players).map(p => p.service.majorContractService?.salaryPayments)).toEqual(salaryEvidence);
  expect(s.scores).toEqual([]);
  recordProfileHistoryFinanceEstimate(s, 1995);
  expect(s.profileFinanceEstimates).toEqual(book);
  s.profileHistory.kind = 'simulated';
  expect(() => recordProfileHistoryFinanceEstimate(s, 1995)).toThrow('actual financial year');
  expect(s.profileFinanceEstimates).toEqual(book);
  s.profileHistory.kind = 'fast';
  s.profileFinanceEstimates!.seasons.pop();
  const partial = structuredClone(s.profileFinanceEstimates);
  expect(() => recordProfileHistoryFinanceEstimate(s, 1995)).toThrow('Partial or duplicate F-est');
  expect(s.profileFinanceEstimates).toEqual(partial);
});
