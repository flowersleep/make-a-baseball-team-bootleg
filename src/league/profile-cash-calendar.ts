import type { FoundingFinancePlan } from '../rules/founding';
import { MLB_FOUNDING_BUDGETS } from '../rules/profiles/mlb-founding';
import { MLB_ECONOMY } from '../rules/profiles/mlb-economy';
import { PROFILE_CASH_CENTS_PER_NATIVE } from './profile-cash-book';
import { addCalendarDays } from './profile-calendar';

/** User-approved C-month/P15, not a claim about any real club's banking calendar. */
const cashDates = new Map<string, Readonly<{ year: number; month: number; monthEnd: string; payday: boolean }>>();
export function profileCashDate(date: string) {
  const saved = cashDates.get(date);
  if (saved) return saved;
  addCalendarDays(date, 0);
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7));
  const last = addCalendarDays(month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`, -1);
  const value = Object.freeze({ year, month, monthEnd: last, payday: date.slice(8) === '15' || date === last });
  if (cashDates.size >= 16_384) cashDates.clear();
  cashDates.set(date, value);
  return value;
}

/** Cumulative rounding makes twelve installments equal the approved annual cents exactly. */
export function profileMonthlyInstallment(annualCents: number, date: string, startedOn?: string): number {
  const { year, month, monthEnd } = profileCashDate(date);
  if (!Number.isSafeInteger(annualCents) || annualCents < 0) throw new Error('Invalid annual cash amount');
  if (startedOn) {
    addCalendarDays(startedOn, 0);
    if (!startedOn.startsWith(`${year}-`)) throw new Error('Founding start belongs to another cash year');
  }
  if (date !== monthEnd || startedOn && date < startedOn) return 0;
  if (!startedOn) return Math.round(annualCents * month / 12) - Math.round(annualCents * (month - 1) / 12);
  const from = Date.parse(startedOn), first = Date.parse(`${year}-01-01`);
  const denominator = (Date.parse(`${year + 1}-01-01`) - first) / 86_400_000;
  const throughDays = (Date.parse(date) - from) / 86_400_000 + 1;
  const previousDays = Math.max(0, (Date.parse(`${date.slice(0, 7)}-01`) - from) / 86_400_000);
  return Math.round(annualCents * throughDays / denominator) - Math.round(annualCents * previousDays / denominator);
}

export interface ProfileCashOperatingPlan {
  plan: FoundingFinancePlan;
  phase: 'major' | 'preparation' | 'founding';
  startedOn?: string;
  /** Scenario effect, computed from existing settings, never saved as a new policy. */
  supportMultiplier?: number;
  /** Derived from active content, never a saved financial fact. */
  content?: { maintenance: number; training: number; equipment?: number; investment?: {fixed:number;upkeep:number}; sponsorShare: number; merchShare: number };
}
export function profileMonthlyFixedCash(date: string, plan: ProfileCashOperatingPlan) {
  if (!Object.hasOwn(MLB_FOUNDING_BUDGETS, plan.plan) || !['major', 'preparation', 'founding'].includes(plan.phase) ||
    (plan.phase === 'founding') !== !!plan.startedOn) throw new Error('Invalid monthly operating plan');
  if (plan.supportMultiplier !== undefined && (!Number.isFinite(plan.supportMultiplier) || plan.supportMultiplier < 0)) throw new Error('Invalid scenario support');
  const e = MLB_ECONOMY, major = e.major!, active = plan.phase === 'major';
  // Percentage-derived annual budgets are calculated amounts, not saved cash mirrors.
  // Round once to cents, then distribute that exact annual total across the twelve months.
  const installment = (native: number) => {
    if (!Number.isFinite(native) || native < 0) throw new Error('Invalid annual cash amount');
    return profileMonthlyInstallment(Math.round(native * PROFILE_CASH_CENTS_PER_NATIVE), date, plan.startedOn);
  };
  return {
    support: installment(MLB_FOUNDING_BUDGETS[plan.plan].support * (plan.supportMultiplier ?? 1)),
    broadcast: installment(active ? e.localBroadcast.base : 0),
    sponsors: installment(active ? e.sponsor.base * (1 + (plan.content?.sponsorShare ?? 0)) : 0),
    merchandise: installment(active ? major.annualMerchandise * (1 + (plan.content?.merchShare ?? 0)) : 0),
    staff: installment(major.annualStaff), maintenance: installment(major.annualMaintenance),
    benefits: installment(major.cashBenefits),
    // This is a budget envelope, not another payroll charge. The consumer offsets actual minor pay.
    minorInclusiveBudget: installment(e.farm),
    ...(plan.content ? { 'campus-maintenance':installment(plan.content.maintenance), 'campus-training':installment(plan.content.training), 'equipment-maintenance':installment(plan.content.equipment??0), 'investment-income':installment(plan.content.investment?.fixed??0), 'investment-upkeep':installment(plan.content.investment?.upkeep??0) } : {}),
  };
}

export interface ProfileCashSolvencyYear {
  year: number;
  clubs: Record<string, { lastDate: string; negativeDays: number; minimumAvailableCents: number }>;
}
/** Once per completed day. No grants, borrowing, or forgiving arrears. */
export function recordProfileCashSolvency(book: ProfileCashSolvencyYear, date: string, cpuAvailable: Readonly<Record<string, number>>): void {
  if (profileCashDate(date).year !== book.year) throw new Error('Solvency date belongs to another year');
  for (const [id, value] of Object.entries(cpuAvailable)) {
    if (!id || ['__proto__', 'constructor', 'prototype'].includes(id) || !Number.isSafeInteger(value)) throw new Error('Invalid CPU cash observation');
    const old = book.clubs[id];
    if (old && date < old.lastDate) throw new Error('Solvency observation reverses time');
  }
  for (const [id, value] of Object.entries(cpuAvailable)) {
    const old = book.clubs[id];
    if (old?.lastDate === date) continue;
    book.clubs[id] = { lastDate: date, negativeDays: (old?.negativeDays ?? 0) + (value < 0 ? 1 : 0),
      minimumAvailableCents: Math.min(old?.minimumAvailableCents ?? value, value) };
  }
}
export function profileCashSolvencyReport(book: ProfileCashSolvencyYear) {
  const negative = Object.entries(book.clubs).filter(([, row]) => row.negativeDays > 0);
  const overThirty = negative.filter(([, row]) => row.negativeDays > 30);
  return { year: book.year, negativeClubs: negative.length, negativeClubDays: negative.reduce((n, [, row]) => n + row.negativeDays, 0),
    clubsOverThirtyDays: overThirty.map(([id]) => id), mustStop: overThirty.length >= 4 };
}
