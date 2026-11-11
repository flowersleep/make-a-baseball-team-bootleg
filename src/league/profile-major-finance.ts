import type { LeagueCompetitiveBalanceTaxPolicy } from '../rules/profiles/mlb-rules';
import type { FoundingFinancePlan } from '../rules/founding';
import { MLB_FOUNDING_BUDGETS } from '../rules/profiles/mlb-founding';
import { MLB_ECONOMY } from '../rules/profiles/mlb-economy';

const dollars = (amount: number) => Math.round(amount * 1_000) / 1_000;
const nonnegative = (amount: number) => Number.isFinite(amount) && amount >= 0;
const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

/** Annual CBT charges are produced by the contract-allocation consumer. They are not cash wages.
 * The frozen, audited US valuation helpers may produce each AAV amount; this D2 layer only sums
 * explicit charges and applies the single threshold. No 365-day or 172-day substitute is inferred. */
export interface ProfileCbtAssessmentRow {
  id: string; playerId: string; clubId: string; year: number;
  amount: number; basis: 'contract-aav' | 'minor-base-pay' | 'retained-obligation';
  evidenceId: string;
}
export interface ProfileCbtReceipt {
  year: number; clubId: string; basis: 'contract-aav-plus-benefits';
  contractAav: number; benefits: number; assessmentBase: number; excess: number;
  rate: number; tax: number; consecutiveOverages: number;
  evidenceIds: string[];
}

export function assessProfileCbt(policy: LeagueCompetitiveBalanceTaxPolicy, year: number, clubId: string, clubCount: number,
  rows: readonly ProfileCbtAssessmentRow[], previousConsecutiveOverages: number): ProfileCbtReceipt {
  if (!Number.isSafeInteger(year) || !clubId || ![30, 32, 34].includes(clubCount) || new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Invalid CBT assessment context');
  for (const row of rows) if (!row.id || !row.playerId || !row.clubId || row.year !== year || !nonnegative(row.amount) || !row.evidenceId ||
    !['contract-aav', 'minor-base-pay', 'retained-obligation'].includes(row.basis)) throw new Error('Invalid CBT charge evidence');
  const own = rows.filter(row => row.clubId === clubId);
  const b = policy.benefits;
  const benefits = dollars((b.baseTotal + b.extendedBaseTotal * (1 + b.extendedAnnualGrowth) ** b.extendedGrowthYears + b.preArbitrationPool) / clubCount);
  const contractAav = dollars(own.reduce((sum, row) => sum + row.amount, 0)), assessment = contractAav + benefits;
  if (!nonnegative(policy.threshold) || policy.rates.length !== 3 || policy.rates.some(rate => !nonnegative(rate) || rate > 1) || !Number.isSafeInteger(previousConsecutiveOverages) || previousConsecutiveOverages < 0 || policy.surcharges || policy.draftPenalties) throw new Error('Unsupported simplified CBT policy');
  const excess = Math.max(0, assessment - policy.threshold), rate = excess ? policy.rates[Math.min(previousConsecutiveOverages, 2)]! : 0;
  return { year, clubId, basis: 'contract-aav-plus-benefits', contractAav, benefits, evidenceIds: [...new Set(own.map(row => row.evidenceId))],
    assessmentBase: assessment, excess, rate, tax: dollars(excess * rate), consecutiveOverages: excess ? previousConsecutiveOverages + 1 : policy.resetWhenNotOver ? 0 : previousConsecutiveOverages };
}

export interface ProfileF1Input {
  year: number; clubId: string; plan: FoundingFinancePlan;
  basis: 'actual' | 'F-est'; phase: 'major' | 'preparation' | 'founding';
  startedOn?: string; homeGames: number; attendance: number;
  majorPayroll: number; minorPayroll: number; bonuses: number; construction: number;
  cbt: ProfileCbtReceipt; postseasonNet: number;
  transfersIn: number; transfersOut: number;
}

/** Accepted F1/M2/E-rev0/F-start settlement, consuming evidence rather than generating attendance.
 * Fast bootstrap uses F-est and is visibly a budget estimate; it cannot be relabelled an actual receipt. */
export function settleProfileF1(input: ProfileF1Input) {
  if (!Number.isSafeInteger(input.year) || !input.clubId || !Object.hasOwn(MLB_FOUNDING_BUDGETS, input.plan) ||
    !['actual', 'F-est'].includes(input.basis) || !['major', 'preparation', 'founding'].includes(input.phase) ||
    !Number.isSafeInteger(input.homeGames) || input.homeGames < 0 || !Number.isSafeInteger(input.attendance) || input.attendance < 0 ||
    ![input.majorPayroll, input.minorPayroll, input.bonuses, input.construction, input.transfersIn, input.transfersOut].every(nonnegative) || !Number.isFinite(input.postseasonNet) ||
    input.cbt.year !== input.year || input.cbt.clubId !== input.clubId || !nonnegative(input.cbt.tax)) throw new Error('Incomplete F1 account evidence');
  if (input.phase !== 'major' && (input.homeGames || input.attendance || input.postseasonNet)) throw new Error('Inactive major club cannot have major revenue');
  if ((input.phase === 'founding') !== !!input.startedOn) throw new Error('Founding accounts require their actual start date');
  let fraction = 1;
  if (input.startedOn) {
    if (!validDate(input.startedOn) || !input.startedOn.startsWith(`${input.year}-`)) throw new Error('Invalid founding accounting date');
    const last = Date.parse(`${input.year}-12-31`);
    fraction = ((last - Date.parse(input.startedOn)) / 86_400_000 + 1) / ((last - Date.parse(`${input.year}-01-01`)) / 86_400_000 + 1);
  }
  const e = MLB_ECONOMY, major = e.major!, active = input.phase === 'major', fixed = (value: number) => dollars(value * fraction);
  const revenue = {
    gate: dollars(input.attendance * e.ticket.price), concessions: dollars(input.attendance * e.concessions.operator),
    broadcast: active ? e.localBroadcast.base : 0, sponsors: active ? e.sponsor.base : 0,
    merchandise: active ? major.annualMerchandise : 0, transfers: input.transfersIn, postseason: input.postseasonNet,
  };
  const minorBudget = { base: fixed(e.farm), payroll: input.minorPayroll, excess: dollars(Math.max(0, input.minorPayroll - fixed(e.farm))) };
  const expenses = { players: input.majorPayroll, minors: minorBudget.base + minorBudget.excess, staff: fixed(major.annualStaff),
    maintenance: fixed(major.annualMaintenance), benefits: fixed(major.cashBenefits), operations: input.homeGames * e.perHomeGame,
    bonuses: input.bonuses, construction: input.construction, transfers: input.transfersOut, tax: input.cbt.tax };
  const income = dollars(Object.values(revenue).reduce((sum, value) => sum + value, 0)), cost = dollars(Object.values(expenses).reduce((sum, value) => sum + value, 0));
  const support = fixed(MLB_FOUNDING_BUDGETS[input.plan].support);
  return { year: input.year, clubId: input.clubId, basis: input.basis, phase: input.phase, fraction, revenue, expenses, minorBudget,
    income, cost, support, operating: dollars(income - cost), net: dollars(income + support - cost) };
}
