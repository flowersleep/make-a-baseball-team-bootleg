/* Salaries until the real market arrives in V0.5: rookie deals by draft slot, yearly raises from WAR,
   and free-agent contracts priced from recent WAR. Amounts in 만 원. Calibrated to the 2026 salary
   facts in docs/CALIBRATION.md §2 (average of non-rookie domestic players about 1억 7,500만 원). */
import type { Contract, Player, TeamId } from '../model/types';
import { minimumSalaryFor, leagueProfile } from '../rules/profile';
import { ageIn } from './players';
import { SALARY } from './tuning';
import type { LeagueState } from './state';
import { profileServiceContractQuote, profileServiceMarketOffer } from './profile-service-contracts';

/** Won per US dollar, in 만 원 (1 USD ≈ 1,400 KRW; game assumption). */
export const MANWON_PER_USD = 0.14;
/** The current profile is read at use time; these conversions do not change existing KBO rounding. */
export const storagePerUsd = () => leagueProfile().currency.storagePerUSD;
export const storedFromUsd = (dollars: number) => (leagueProfile().currency.roundStored ?? Math.round)(dollars * storagePerUsd());
export const usdFromStored = (amount: number) => amount / storagePerUsd();
/** Stored amounts in their native profile currency; legacy callers keep their original text. */
export const formatStored = (amount: number) => {
  const currency = leagueProfile().currency;
  return currency.format(amount, false, ({ KRW: 'krw', JPY: 'jpy', USD: 'usd' } as const)[currency.code]);
};
export const contractPolicy = () => leagueProfile().contracts;
export function renewalFloor(previous: number, season: number): number {
  const reduction = contractPolicy()?.salary.reduction;
  return Math.max(minimumSalaryFor(season), reduction ? previous * (1 - (previous > reduction.threshold ? reduction.above : reduction.atOrBelow)) : 0);
}
export function overseasFaEligible(p: Player): boolean {
  const policy = contractPolicy();
  if (!policy) return true; // Original game did not distinguish domestic and overseas service.
  const last = p.service.lastFreeAgencyAt;
  return last === undefined ? p.service.creditedSeasons >= policy.fa.overseasYears : p.service.creditedSeasons - last >= leagueProfile().rules.freeAgency.seasonsToRequalify;
}
export function overseasDestinationAllowed(destination: 'mlb' | 'npb'): boolean {
  const policy = contractPolicy();
  return policy ? policy.posting.destinations.includes(destination) : true;
}

/** Signing bonus by overall pick (Draft Room's slot values: 1st pick 4.5억 down to 3,500만 in late rounds). */
export function slotBonus(overall: number, clubs: number): number {
  const round = Math.ceil(overall / clubs),
    i = (overall - 1) % clubs;
  const policy = contractPolicy()?.salary.rookieBonus;
  if (policy) return round === 1 ? Math.max(policy.firstFloor, policy.first - policy.firstStep * i) : policy.laterRounds[Math.min(round - 2, policy.laterRounds.length - 1)]!;
  if (round === 1) return 450 * 100 - 25 * 100 * i;
  if (round === 2) return 15000 - 300 * i;
  if (round === 3) return 11000 - 200 * i;
  const later = [8500, 7500, 6500, 5500, 5000, 4500, 4000, 3500];
  return later[Math.min(round - 4, later.length - 1)]!;
}

export function rookieContract(teamId: TeamId, season: number, bonus: number, development = false): Contract {
  const amount = development && contractPolicy() ? contractPolicy()!.salary.developmentMinimum : minimumSalaryFor(season);
  return { teamId, kind: development ? 'development' : 'rookie', signedIn: season - 1, signingBonus: bonus, salaries: [{ season, amount }] };
}

export const salaryIn = (p: Player, season: number) => p.contract?.salaries.find((x) => x.season === season)?.amount ?? 0;

/** A free-agent signing bonus spread over the guaranteed seasons (the salary cap's 계약금 안분, V0.8). */
export function bonusShare(p: Player, season: number) {
  const c = p.contract;
  if (!c?.fa || !c.signingBonus) return 0;
  const first = c.signedIn + 1;
  return season >= first && season < first + c.fa.years ? Math.round(c.signingBonus / c.fa.years) : 0;
}

/** The bonus spread that counts against the payroll budget and the season's pay: none when it was paid at once
    from the fund (V0.8.1). */
export const budgetBonus = (p: Player, season: number) => (p.contract?.fa?.prepaid ? 0 : bonusShare(p, season));

/** What a season counts against the salary cap: salary, the bonus spread and incentives paid (RULES.md §3). */
export const capPay = (p: Player, season: number) => salaryIn(p, season) + bonusShare(p, season) + (p.contract?.fa?.paid.find((x) => x.season === season)?.amount ?? 0);

const recentWar = (p: Player, n: number) => {
  const recs = p.career.filter((r) => !r.level).slice(-n);
  if (!recs.length) return 0;
  const weights = recs.map((_, i) => i + 1);
  return recs.reduce((s, r, i) => s + r.war * weights[i]!, 0) / weights.reduce((a, b) => a + b, 0);
};

/** Next season's salary for a player not under a multi-year deal. */
export function renewSalary(p: Player, season: number, s?: LeagueState): number {
  const serviceQuote = profileServiceContractQuote(s, p, season);
  if (serviceQuote) return serviceQuote.annual;
  const prev = salaryIn(p, season - 1) || minimumSalaryFor(season);
  const war = recentWar(p, 2);
  const policy = contractPolicy()?.salary;
  const target = minimumSalaryFor(season) + Math.max(0, war) ** 1.5 * (policy ? policy.model.raisePerWar : SALARY.raisePerWar) + Math.min(p.service.creditedSeasons, 8) * (policy ? policy.model.perServiceYear : SALARY.perServiceYear);
  // 2.0.37 (the user's request): a season below the bar — little first-team time, or a WAR under it — is cut
  // harder: the old salary weighs less, and the cut may go to 40% (60% for a season below replacement).
  const C = SALARY.cut;
  const last = p.career.find((r) => !r.level && r.year === season - 1);
  // (No first-team line at all — the army, a season abroad — is not judged.)
  const under = !!last && (last.days < C.days || last.war < C.bar);
  const bad = !!last && (last.days < C.days || last.war < 0);
  const keep = under ? (bad ? C.badKeep : C.keep) : 0.45;
  const next = prev * keep + target * (1 - keep);
  const capped = Math.max(prev * (under ? (bad ? C.badFloor : C.floor) : 0.7), Math.min(prev * 2.8, next));
  if (policy) return Math.max(Math.ceil(renewalFloor(prev, season)), Math.round(capped / policy.rounding.small) * policy.rounding.small);
  return Math.max(minimumSalaryFor(season), Math.round(capped / 100) * 100);
}

/** A free-agent deal: yearly value from recent WAR, length from age. */
export function freeAgentContract(p: Player, teamId: TeamId, season: number): Contract {
  const serviceOffer = profileServiceMarketOffer(p, season);
  if (serviceOffer) return { teamId, kind: 'freeAgent', signedIn: season - 1, signingBonus: 0, salaries: Array.from({ length: serviceOffer.years }, (_, i) => ({ season: season + i, amount: serviceOffer.annual })) };
  const war = Math.max(0, recentWar(p, 3));
  const age = ageIn(p, season);
  const years = age <= 31 ? 4 : age <= 33 ? 3 : age <= 35 ? 2 : 1;
  const policy = contractPolicy()?.salary;
  const yearly = policy ? Math.min(policy.model.freeAgentMax, Math.max(minimumSalaryFor(season) * 2, policy.model.freeAgentBase + war ** 1.5 * policy.model.freeAgentPerWar)) : Math.min(SALARY.freeAgentMax, Math.max(minimumSalaryFor(season) * 2, 4000 + war ** 1.5 * SALARY.freeAgentPerWar));
  const step = policy ? policy.rounding.large : 1000;
  const amount = Math.round(yearly / step) * step;
  return { teamId, kind: 'freeAgent', signedIn: season - 1, signingBonus: 0, salaries: Array.from({ length: years }, (_, i) => ({ season: season + i, amount })) };
}

/**
 * Foreign contracts are one year, in US dollars: signing bonus + salary (guaranteed) + options. New signings
 * are capped at 100만 달러 in total, the Asia quota at 20만 달러 (RULES.md §5). The salary line in 만 원 is the
 * guaranteed part; options are paid after a good season.
 */
/** `cap`: the most this contract may total (US dollars); an Asia quota player's grows with his years at
    the club (foreigncap.ts asiaCapFor), a new one's is $200K. */
export function foreignContract(teamId: TeamId, season: number, parts: { bonus: number; salary: number; options: number }, asia: boolean, cap?: number): Contract {
  cap ??= contractPolicy() ? Infinity : asia ? 200_000 : 1_800_000;
  const total = parts.bonus + parts.salary + parts.options;
  const k = total > cap ? cap / total : 1;
  const usd = { bonus: Math.round(parts.bonus * k), salary: Math.round(parts.salary * k), options: Math.round(parts.options * k) };
  const amount = storedFromUsd(usd.bonus + usd.salary);
  return { teamId, kind: asia ? 'asiaQuota' : 'foreign', signedIn: season - 1, signingBonus: 0, salaries: [{ season, amount }], usd };
}

export const usdTotal = (c: Contract | null) => (c?.usd ? c.usd.bonus + c.usd.salary + c.usd.options + (c.usd.fee ?? 0) : 0);

/** Salary for a veteran who enters the league through the pre-history bootstrap (no earlier records). */
export function estimatedSalary(p: Player, season: number, s?: LeagueState): number {
  const serviceQuote = profileServiceContractQuote(s, p, season);
  if (serviceQuote) return serviceQuote.annual;
  const cur = p.scouting.current,
    seasons = p.service.creditedSeasons;
  const min = minimumSalaryFor(season);
  const policy = contractPolicy()?.salary;
  if (policy) {
    const amount = seasons >= 8 && cur >= 55 ? min + ((cur - 50) / 10) ** 2 * policy.model.veteranStar : min + Math.max(0, (cur - 44) / 10) ** 2 * policy.model.estimatedGrowth * Math.min(1, seasons / 5);
    const step = seasons >= 8 && cur >= 55 ? policy.rounding.large : policy.rounding.small;
    return Math.max(min, Math.round(amount / step) * step);
  }
  if (seasons >= 8 && cur >= 55) return Math.round((min + ((cur - 50) / 10) ** 2 * SALARY.veteranStar) / 1000) * 1000;
  return Math.round((min + Math.max(0, (cur - 44) / 10) ** 2 * 7000 * Math.min(1, seasons / 5)) / 100) * 100;
}
