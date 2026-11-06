import { farmLevel } from './farm';
import { k as __i18n_k } from '../i18n/index';
/* 2.0.10 (the user's request, after OOTP's finances screen): the club's payroll at a glance — who is paid what this
   season and the seasons his contract already covers, until when, his service time and when he reaches free agency,
   with each season's total against the competitive balance cap. Pay is what the cap counts (salary, a free-agent
   bonus spread over the deal, incentives paid); it reads what the contracts already hold and changes nothing. */
import type { Player, PlayerId, TeamId } from '../model/types';
import { salaryCapFor, rules } from '../rules/profile';
import { capFloorFor, capTotal } from './cap';
import { capPay, contractPolicy, salaryIn } from './contracts';
import { faOutlook, type FaOutlook } from './faclock';
import { ageIn, isForeign } from './players';
import { orgIds, type LeagueState } from './state';
import { positionLabel } from './views';

/** Seasons the table shows: this one and the next four. */
export const PAYROLL_SEASONS = 5;

export interface PayrollRow {
  id: PlayerId;
  name: string;
  pos: string;
  age: number;
  /** 1군, 퓨처스, 잔류군, 군 복무. */
  squad: string;
  /** The kind of contract (신인, 다년, FA, 외국인…). */
  kind: string;
  /** Pay in each shown season (0: no contract for it yet). */
  pay: number[];
  /** The last season his contract covers. */
  until: number | null;
  /** Credited seasons and first-team days toward the next one. */
  service: { seasons: number; days: number };
  fa: FaOutlook;
  foreign: boolean;
}

export interface Payroll {
  seasons: number[];
  rows: PayrollRow[];
  /** Each season's total over the players shown (only contracts already signed count for later seasons). */
  totals: number[];
  /** This season's top-40 total and the cap (null before the cap starts). */
  cap: { total: number; cap: number; floor: number | null } | null;
}

export const kindLabel = (p: Player): string => {
  switch (p.contract?.kind) {
    case 'rookie':
      return __i18n_k('league.payroll.text.95c461d4');
    case 'multiYear':
      return __i18n_k('league.payroll.text.2c117ac9');
    case 'freeAgent':
      return 'FA';
    case 'foreign':
      return __i18n_k('league.payroll.text.5bd804b7');
    case 'asiaQuota':
      return __i18n_k('league.payroll.text.74f290f1');
    case 'development':
      return __i18n_k('league.payroll.text.818f3b79');
    default:
      return __i18n_k('league.payroll.text.cbf383ec');
  }
};

/** The season being paid: this one, or next in the winter. */
export const payrollSeason = (s: LeagueState) => (s.offseason ? s.offseason.year + 1 : s.year);

export function payrollOf(s: LeagueState, teamId: TeamId): Payroll {
  const first = payrollSeason(s);
  const seasons = Array.from({ length: PAYROLL_SEASONS }, (_, i) => first + i);
  const r = s.rosters[teamId];
  const squadOf = (id: PlayerId) =>
    r?.active.includes(id)
      ? __i18n_k('league.payroll.text.ef2caeba')
      : r?.[farmLevel().rosterKey].includes(id)
        ? __i18n_k('league.payroll.text.e6607847')
        : r?.third.includes(id)
          ? __i18n_k('league.payroll.text.0dce8d6b')
          : '';
  const soldiers = Object.values(s.players).filter((p) => p.teamId === teamId && p.status === 'military');
  const players = [...orgIds(s, teamId).map((id) => s.players[id]!), ...soldiers.filter((p) => !orgIds(s, teamId).includes(p.id))];
  const rows = players.map((p): PayrollRow => {
    const until = Math.max(0, ...(p.contract?.salaries ?? []).map((x) => x.season));
    return {
      id: p.id,
      name: p.name,
      pos: positionLabel(p),
      age: ageIn(p, first),
      squad: p.status === 'military' ? __i18n_k('league.payroll.text.285374d7') : squadOf(p.id),
      kind: kindLabel(p),
      pay: seasons.map((y) => capPay(p, y)),
      until: until || null,
      service: { seasons: p.service.creditedSeasons, days: p.service.carriedDays },
      fa: faOutlook(s, p),
      foreign: isForeign(p),
    };
  });
  const totals = seasons.map((_, i) => rows.reduce((a, x) => a + x.pay[i]!, 0));
  const cap = first >= (rules().salaryCap?.from ?? Infinity) ? { total: capTotal(s, teamId, first), cap: salaryCapFor(first), floor: capFloorFor(first) } : null;
  return { seasons, rows, totals, cap };
}

/** Actual registration, kept apart from injury/service credits. Old fixtures without the new
 * field use their recorded days; freshly simulated profiles record registeredDays explicitly. */
type PayRegistration = { teamId: TeamId; days: number; registeredDays?: number; parts?: { teamId: TeamId; days: number; registeredDays?: number }[] };

/** Earned first-team minimum supplement, in profile storage units. Pure calculation: the annual
 * club report includes it once in player expenses, without also debiting a second cash ledger. */
export function firstTeamSupplement(s: LeagueState, p: Player, year: number, teamId?: TeamId): number {
  const policy = contractPolicy()?.salary.firstTeamSupplement;
  if (!policy) return 0;
  const salary = salaryIn(p, year);
  if (salary <= 0 || salary >= policy.annualMinimum) return 0;
  const records: PayRegistration[] = p.career.filter((row) => row.year === year && !row.level);
  if (!records.length && year === s.year && s.lines[p.id]) records.push(s.lines[p.id]!);
  const days = records.reduce((sum, row) => sum + (row.registeredDays ?? row.days), 0);
  const total = Math.round((policy.annualMinimum - salary) * Math.min(policy.divisor, days) / policy.divisor);
  if (!teamId || total === 0) return total;
  const weights = new Map<TeamId, number>();
  for (const row of records) for (const part of row.parts ?? [row]) weights.set(part.teamId, (weights.get(part.teamId) ?? 0) + (part.registeredDays ?? part.days));
  const sum = [...weights.values()].reduce((a, b) => a + b, 0);
  if (!sum) return 0;
  const shares = [...weights].map(([id, count]) => ({ id, raw: total * count / sum, paid: Math.floor(total * count / sum) }));
  shares.sort((a, b) => (b.raw - b.paid) - (a.raw - a.paid) || a.id.localeCompare(b.id));
  let remainder = total - shares.reduce((a, row) => a + row.paid, 0);
  for (const share of shares) if (remainder > 0) { share.paid++; remainder--; }
  return shares.find((share) => share.id === teamId)?.paid ?? 0;
}
