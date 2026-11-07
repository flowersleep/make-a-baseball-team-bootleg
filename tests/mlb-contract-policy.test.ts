import { describe, expect, it } from 'vitest';
import { MLB_CONTRACTS, MLB_MINOR_PAY, MLB_SERVICE_ARBITRATION, mlbContractQuote, mlbContractYears, mlbFortyManMinorMinimum, mlbMarketSalary, type ServiceContractInput } from '../src/rules/profiles/mlb-contracts';
import { profileOf, registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';

const quote = (changes: Partial<ServiceContractInput> = {}) => mlbContractQuote({ publicGrade: 60, age: 28, serviceDays: 0, onReserve: true, ...changes });

describe('simplified MLB contract policy', () => {
  it('refuses an incomplete profile rather than using compatibility-only WAR prices', () => {
    const restore = registerProfileForTest({ ...NPB_PROFILE, contracts: MLB_CONTRACTS, serviceArbitration: undefined });
    try { expect(() => profileOf('npb')).toThrow(/service-time salary callbacks/); }
    finally { restore(); }
    const restoreValid = registerProfileForTest({ ...NPB_PROFILE, contracts: MLB_CONTRACTS, serviceArbitration: MLB_SERVICE_ARBITRATION });
    try { expect(profileOf('npb').serviceArbitration).toBe(MLB_SERVICE_ARBITRATION); }
    finally { restoreValid(); }
  });
  it('uses the accepted C1 grade curve, in native thousand-dollar units, without WAR or FX', () => {
    expect(mlbMarketSalary(20)).toBe(780);
    expect(mlbMarketSalary(42.5)).toBe(1_140);
    expect(mlbMarketSalary(60)).toBe(15_000);
    expect(mlbMarketSalary(80)).toBe(45_000);
    for (let grade = 21; grade <= 80; grade++) expect(mlbMarketSalary(grade)).toBeGreaterThanOrEqual(mlbMarketSalary(grade - 1));
    expect(() => mlbMarketSalary(Number.NaN)).toThrow();
    expect(() => mlbMarketSalary(81)).toThrow();
    expect(MLB_SERVICE_ARBITRATION.marketSalary(60)).toBe(mlbMarketSalary(60));
  });

  it('does not grant Super Two and enters arbitration/free agency exactly at three/six service years', () => {
    expect(quote({ serviceDays: 3 * 172 - 1 })).toMatchObject({ kind: 'preArbitration', annual: 780, years: 1 });
    expect(quote({ serviceDays: 3 * 172, arbitrationAwards: 0 })).toMatchObject({ kind: 'arbitration', annual: 4_500, years: 1 });
    expect(quote({ serviceDays: 6 * 172 - 1, arbitrationAwards: 2 })).toMatchObject({ kind: 'arbitration', annual: 10_500 });
    expect(quote({ serviceDays: 6 * 172 })).toMatchObject({ kind: 'freeAgent', annual: 15_000, years: 4 });
    expect(MLB_SERVICE_ARBITRATION.superTwo).toBe(false);
    expect(MLB_SERVICE_ARBITRATION.qualifyingOffer).toBe(false);
  });

  it('preserves prior arbitration participation rather than deriving unknown awards from service', () => {
    expect(() => quote({ serviceDays: 4 * 172 })).toThrow(/recorded award/);
    expect(quote({ serviceDays: 4 * 172, arbitrationAwards: 1 }).annual).toBe(7_500);
    expect(quote({ serviceDays: 4 * 172, arbitrationAwards: 4 }).annual).toBe(10_500);
    expect(quote({ serviceDays: 4 * 172, arbitrationAwards: 20 }).annual).toBe(10_500);
  });

  it('applies both major renewal floors but does not force them onto a new free-agent contract', () => {
    expect(quote({ serviceDays: 3 * 172, arbitrationAwards: 0, previousSalary: 10_000 }).annual).toBe(8_000);
    expect(quote({ serviceDays: 3 * 172, arbitrationAwards: 0, previousSalary: 10_000, twoYearsAgoSalary: 20_000 }).annual).toBe(14_000);
    expect(quote({ publicGrade: 40, serviceDays: 6 * 172, previousSalary: 50_000, twoYearsAgoSalary: 50_000 }).annual).toBe(780);
    expect(quote({ guaranteedSalary: 23_456.789, serviceDays: 6 * 172 })).toMatchObject({ kind: 'guaranteed', annual: 23_456.789 });
  });

  it('separates 40-man split-rate minima from non-reserve payroll calendars and paid amounts', () => {
    expect(mlbFortyManMinorMinimum(false, false)).toBe(63.6);
    expect(mlbFortyManMinorMinimum(true, false)).toBe(127.1);
    expect(mlbFortyManMinorMinimum(false, true)).toBe(127.1);
    expect(quote().minorAnnualMinimum).toBe(63.6);
    expect(quote({ serviceDays: 1 }).minorAnnualMinimum).toBe(127.1);
    expect(() => quote({ onReserve: false })).toThrow(/payroll calendar/);
    const paidCalendar = MLB_MINOR_PAY.championshipWeekly.AAA * 24 + MLB_MINOR_PAY.trainingWeekly.spring * 4;
    expect(quote({ onReserve: false, minorAnnualSalary: paidCalendar })).toEqual({ kind: 'minor', annual: 32.64, years: 1, minorAnnualMinimum: null });
    expect(() => quote({ minorAnnualSalary: -1 })).toThrow();
    expect(() => quote({ serviceDays: 3.5 })).toThrow();
  });

  it('retains T1 age durations and starts C2 negotiation with no invented bonus or foreign destination', () => {
    expect([31, 32, 33, 34, 35, 36].map(mlbContractYears)).toEqual([4, 3, 3, 2, 2, 1]);
    expect(MLB_CONTRACTS.fa.bonus).toEqual([{ from: 0, share: [0, 0] }]);
    expect(MLB_CONTRACTS.posting.destinations).toEqual([]);
  });
});
