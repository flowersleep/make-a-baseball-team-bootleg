import { USRuleError } from './types';
export const MAJOR_MINIMUM_USD_2026 = 780_000;
export interface ServiceRecord { id: string; totalDays: number; lastSeasonDays: number }
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** CBA VI(E)(1)(b): compute from the actual class; the cutoff is not a fixed number of days. */
export function superTwoClass(players: readonly ServiceRecord[]): Set<string> {
  if(new Set(players.map(p=>p.id)).size!==players.length || players.some(p=>!integer(p.totalDays)||!integer(p.lastSeasonDays)||p.lastSeasonDays>172))throw new USRuleError('contract');
  const pool=players.filter(p=>p.totalDays>=344&&p.totalDays<516&&p.lastSeasonDays>=86).sort((a,b)=>b.totalDays-a.totalDays);
  const count=Math.round(pool.length*0.22);
  if(!count)return new Set();
  const cutoff=pool[count-1]!.totalDays;
  return new Set(pool.filter(p=>p.totalDays>=cutoff).map(p=>p.id));
}

export function contractStatus(service: ServiceRecord, superTwo: ReadonlySet<string>, signedForNextYear: boolean, tendered: boolean): 'signed'|'freeAgent'|'arbitration'|'preArbitration' {
  if(!integer(service.totalDays))throw new USRuleError('contract');
  if(signedForNextYear)return 'signed';
  if(!tendered||service.totalDays>=6*172)return 'freeAgent';
  return service.totalDays>=3*172||superTwo.has(service.id)?'arbitration':'preArbitration';
}

/** Credit each season independently: 187 calendar days cannot become 1.015 service years. */
export function serviceDays(seasonDays: readonly number[]): number {
  if(seasonDays.some(n=>!integer(n)))throw new USRuleError('contract');
  return seasonDays.reduce((n,days)=>n+Math.min(172,days),0);
}

/** The arbitrator selects one submitted figure, never an invented midpoint. */
export function arbitrationAward(clubUSD: number, playerUSD: number, award: 'club'|'player'): number {
  if(!integer(clubUSD)||!integer(playerUSD)||clubUSD<MAJOR_MINIMUM_USD_2026||playerUSD<MAJOR_MINIMUM_USD_2026||!['club','player'].includes(award))throw new USRuleError('contract');
  return award==='club'?clubUSD:playerUSD;
}

/** Input is already the audited CBT payroll (AAV + benefits etc.), not this year's cash salary. */
export function competitiveBalanceTax(payrollUSD: number, previousConsecutiveTaxYears: number, previousConsecutiveSecondSurchargeYears: number) {
  if(!integer(payrollUSD)||!integer(previousConsecutiveTaxYears)||!integer(previousConsecutiveSecondSurchargeYears))throw new USRuleError('contract');
  const excess=Math.max(0,payrollUSD-244_000_000),rate=previousConsecutiveTaxYears===0?0.20:previousConsecutiveTaxYears===1?0.30:0.50;
  const first=Math.max(0,Math.min(excess-20_000_000,20_000_000))*0.12;
  // CBA XXIII(B)(4)(b)(ii): the discount is for first-time CBT payors, not first-time
  // second-surcharge payors. A club taxed only at the base tier last year pays 45% here.
  const second=Math.max(0,Math.min(excess-40_000_000,20_000_000))*(previousConsecutiveTaxYears>0?0.45:0.425);
  const third=Math.max(0,excess-60_000_000)*0.60;
  return { base:excess*rate,surcharge:first+second+third,total:Math.round(excess*rate+first+second+third),nextConsecutiveTaxYears:excess>0?previousConsecutiveTaxYears+1:0,nextConsecutiveSecondSurchargeYears:excess>40_000_000?previousConsecutiveSecondSurchargeYears+1:0,draftPickPenalty:excess>=40_000_000 };
}
