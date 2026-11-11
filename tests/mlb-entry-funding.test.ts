import { afterEach, beforeEach, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { recordOwnerFundedEntry } from '../src/league/profile-entry-funding';
import { budgetFor } from '../src/league/expansion';
import type { ExpansionSettings } from '../src/league/state';

let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });

it.each(['lean', 'standard', 'investment'] as const)('preserves %s operating cash and records both owner-funded fees without old-club income', financePlan => {
  const s = createHistoryState('entry-funding'); s.year = 2026;
  const settings: ExpansionSettings = { name: 'New', short: 'New', color: '#573a72', cityId: 'portland', parentType: 'midsize', parentName: 'Owner', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, firing: false, financePlan };
  const budget = budgetFor(settings);
  s.teams.push({ ...s.teams[0]!, id: 'new' }, { ...s.teams[0]!, id: 'rival' });
  s.user = { teamId: 'new', settings, fund: budget.fund, payrollBudget: budget.payrollBudget, firstTeamYear: 2027, ledger: [], support: 35_000, trust: 50, budgetScale: 1 };
  const clubsBefore = structuredClone(s.teams);
  recordOwnerFundedEntry(s, 'new', '2026-07-01');
  recordOwnerFundedEntry(s, 'rival', '2026-07-01');
  expect(s.user.fund).toBe(budget.fund);
  expect(s.user.ledger.map(row => row.amount)).toEqual([2_200_000, -2_200_000]);
  expect(s.user.ledger.every(row => row.capital)).toBe(true);
  expect(s.teams).toEqual(clubsBefore);
  expect(Object.keys(s.profileEntryFunding!)).toEqual(['new', 'rival']);
  for (const receipt of Object.values(s.profileEntryFunding!)) {
    expect(receipt).toMatchObject({ source: 'owner-contribution', amount: 2_200_000, operatingCashCharge: 0,
      allocation: { numerator: 2_200_000, denominator: 30, bookedAsIncome: false } });
    expect(receipt.allocation.recipients).toHaveLength(30);
    expect(receipt.allocation.recipients).not.toContain('new');
  }
  const before = structuredClone(s);
  recordOwnerFundedEntry(s, 'new', '2026-07-01');
  expect(s).toEqual(before);
  expect(() => recordOwnerFundedEntry(s, 'new', '2026-07-02')).toThrow('cannot be rewritten');
  expect(() => recordOwnerFundedEntry(s, 'missing', '2026-07-01')).toThrow('context');
  expect(s).toEqual(before);
});
