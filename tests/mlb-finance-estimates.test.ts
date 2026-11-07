import { afterEach, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { recordProfileHistoryFinanceEstimate } from '../src/league/profile-finance-estimates';
import { buildMlbPerfFixture } from './fixtures/mlb-perf-fixture';

let restore: (() => void) | undefined;
afterEach(() => { restore?.(); setEra(null); });

it('writes a complete idempotent F-est year without fabricating payments or actual attendance', () => {
  restore = registerProfileForTest(MLB_PROFILE);
  const s = buildMlbPerfFixture(30);
  s.profileHistory = { kind: 'fast', throughYear: 2026 };
  const salaryEvidence = structuredClone(Object.values(s.players).map(p => p.service.majorContractService?.salaryPayments));
  recordProfileHistoryFinanceEstimate(s, 2026);
  const book = structuredClone(s.profileFinanceEstimates!);
  expect(book.seasons).toHaveLength(30);
  expect(book.seasons.every(row => row.basis === 'F-est' && row.closingCash === Math.round((row.openingCash + row.net) * 1_000) / 1_000)).toBe(true);
  expect(Object.values(s.players).map(p => p.service.majorContractService?.salaryPayments)).toEqual(salaryEvidence);
  expect(s.scores).toEqual([]);
  recordProfileHistoryFinanceEstimate(s, 2026);
  expect(s.profileFinanceEstimates).toEqual(book);
  s.profileHistory.kind = 'simulated';
  expect(() => recordProfileHistoryFinanceEstimate(s, 2026)).toThrow('actual financial year');
  expect(s.profileFinanceEstimates).toEqual(book);
  s.profileHistory.kind = 'fast';
  s.profileFinanceEstimates!.seasons.pop();
  const partial = structuredClone(s.profileFinanceEstimates);
  expect(() => recordProfileHistoryFinanceEstimate(s, 2026)).toThrow('Partial F-est');
  expect(s.profileFinanceEstimates).toEqual(partial);
});
