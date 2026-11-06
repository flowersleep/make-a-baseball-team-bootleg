/** T0, approved 2026-10-28. A payroll calendar is separate from game fixtures: the
 * Rookie paid championship season starts with Single-A, including extended training.
 * Sources: Major CBA XIV(A)(1); Minor CBA VI(A-C), VII. Frozen 2026 salary rates. */
import {addCalendarDays,validISODate} from './calendar';
import {MINOR_WEEKLY_USD_2026,TRAINING_WEEKLY_USD_2026,type MinorDatedPaidPeriod} from './minor-contracts';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';

export const US_MINOR_MINIMUM_PAID_WEEKS:Record<MinorLevel,number>={AAA:24,AA:23,'High-A':22,A:22,Rookie:16};
export interface T0MinorSeasonDates {opening:string;lastGame:string}
export interface T0MinorPayrollCalendar {
  year:number;majorOpening:string;springOpening:string;deadPeriodOpening:string;
  levels:Record<MinorLevel,{paidSeasonOpening:string;paidSeasonClosing:string;periods:MinorDatedPaidPeriod[]}>;
  basis:'T0+2026-CBA';
}
const length=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
/** The fourth Thursday of November, used only to derive CBA training/dead-period boundaries. */
export function usThanksgiving(year:number):string {
  if(!Number.isSafeInteger(year)||year<1000||year>9999)throw new USRuleError('calendar');
  const start=`${year}-11-01`,weekday=new Date(start+'T00:00:00Z').getUTCDay();
  return addCalendarDays(start,(4-weekday+7)%7+21);
}
export function createT0MinorPayrollCalendar(year:number,majorOpening:string,seasons:Record<MinorLevel,T0MinorSeasonDates>):T0MinorPayrollCalendar {
  if(!Number.isSafeInteger(year)||!validISODate(majorOpening)||Number(majorOpening.slice(0,4))!==year)throw new USRuleError('calendar');
  const springOpening=addCalendarDays(majorOpening,-43),deadPeriodOpening=addCalendarDays(usThanksgiving(year),-5),levels={} as T0MinorPayrollCalendar['levels'];
  if(Number(springOpening.slice(0,4))!==year||springOpening<=`${year}-01-02`)throw new USRuleError('calendar');
  for(const level of MINOR_LEVELS){
    const dates=seasons[level],opening=level==='Rookie'?seasons.A?.opening:dates?.opening,last=dates?.lastGame;
    if(!dates||!validISODate(dates.opening)||!validISODate(opening??'')||!validISODate(last??'')||Number(opening!.slice(0,4))!==year||Number(last!.slice(0,4))!==year||opening!<=springOpening||dates.opening<opening!||last!<dates.opening||last!>=deadPeriodOpening||length(opening!,last!)<US_MINOR_MINIMUM_PAID_WEEKS[level]*7)throw new USRuleError('calendar');
    const periods:MinorDatedPaidPeriod[]=[
      {kind:'deadPeriod',from:`${year}-01-01`,through:`${year}-01-01`},
      {kind:'offSite',from:`${year}-01-02`,through:addCalendarDays(springOpening,-1)},
      {kind:'spring',from:springOpening,through:addCalendarDays(opening!,-1)},
      {kind:'championship',level,from:opening!,through:last!},
      {kind:'offSite',from:addCalendarDays(last!,1),through:addCalendarDays(deadPeriodOpening,-1)},
      {kind:'deadPeriod',from:deadPeriodOpening,through:`${year}-12-31`},
    ];
    levels[level]={paidSeasonOpening:opening!,paidSeasonClosing:last!,periods};
  }
  return {year,majorOpening,springOpening,deadPeriodOpening,levels,basis:'T0+2026-CBA'};
}
export function validateT0MinorPayrollCalendar(calendar:T0MinorPayrollCalendar):void {
  if(!calendar||calendar.basis!=='T0+2026-CBA'||!Number.isSafeInteger(calendar.year)||!validISODate(calendar.majorOpening)||Number(calendar.majorOpening.slice(0,4))!==calendar.year||calendar.springOpening!==addCalendarDays(calendar.majorOpening,-43)||calendar.deadPeriodOpening!==addCalendarDays(usThanksgiving(calendar.year),-5))throw new USRuleError('calendar');
  for(const level of MINOR_LEVELS){
    const row=calendar.levels[level];
    if(!row||!validISODate(row.paidSeasonOpening)||!validISODate(row.paidSeasonClosing)||row.paidSeasonOpening<=calendar.springOpening||row.paidSeasonClosing>=calendar.deadPeriodOpening||length(row.paidSeasonOpening,row.paidSeasonClosing)<US_MINOR_MINIMUM_PAID_WEEKS[level]*7||!Array.isArray(row.periods)||row.periods.length!==6)throw new USRuleError('calendar');
    const expected=[['deadPeriod',`${calendar.year}-01-01`,`${calendar.year}-01-01`],['offSite',`${calendar.year}-01-02`,addCalendarDays(calendar.springOpening,-1)],['spring',calendar.springOpening,addCalendarDays(row.paidSeasonOpening,-1)],['championship',row.paidSeasonOpening,row.paidSeasonClosing],['offSite',addCalendarDays(row.paidSeasonClosing,1),addCalendarDays(calendar.deadPeriodOpening,-1)],['deadPeriod',calendar.deadPeriodOpening,`${calendar.year}-12-31`]];
    if(row.periods.some((p,i)=>p.kind!==expected[i]![0]||p.from!==expected[i]![1]||p.through!==expected[i]![2]||p.kind==='championship'&&p.level!==level))throw new USRuleError('calendar');
  }
  if(calendar.levels.Rookie.paidSeasonOpening!==calendar.levels.A.paidSeasonOpening)throw new USRuleError('calendar');
}
export interface T0MinorPayReceipt {
  year:number;level:MinorLevel;firstSignedOn:string;contractKind:'minor'|'major';
  /** Each paid segment is clipped to the first signing date; no phantom pre-contract pay. */
  segments:(MinorDatedPaidPeriod&{days:number;weeklyUSD:number})[];
  days:number;usd:number;basis:'T0+2026-CBA';
}
/** The approved fixed-assignment T0 default. A real roster/contract change needs dated
 * segments supplied to salaryUSMinorSegments, instead of applying the final level retroactively. */
export function salaryT0MinorPlayer(calendar:T0MinorPayrollCalendar,firstSignedOn:string,level:MinorLevel,contractKind:'minor'|'major',championshipWeeklyGuaranteeUSD:number):T0MinorPayReceipt {
  validateT0MinorPayrollCalendar(calendar);
  if(!calendar.levels[level]||!validISODate(firstSignedOn)||!['minor','major'].includes(contractKind)||!Number.isSafeInteger(championshipWeeklyGuaranteeUSD)||championshipWeeklyGuaranteeUSD<0)throw new USRuleError('contract');
  // Major UPC players receive split-contract salary/allowances elsewhere; never double-pay T0 training.
  if(contractKind==='major')return {year:calendar.year,level,firstSignedOn,contractKind,segments:[],days:0,usd:0,basis:'T0+2026-CBA'};
  const segments=calendar.levels[level].periods.filter(p=>p.through>=firstSignedOn).map(p=>{
    const from=p.from<firstSignedOn?firstSignedOn:p.from;
    return {...p,from,days:length(from,p.through),weeklyUSD:p.kind==='championship'?Math.max(MINOR_WEEKLY_USD_2026[p.level],championshipWeeklyGuaranteeUSD):TRAINING_WEEKLY_USD_2026[p.kind]};
  });
  const result=salaryUSMinorSegments(segments);
  return {year:calendar.year,level,firstSignedOn,contractKind,segments,...result,basis:'T0+2026-CBA'};
}
/** Used for actual dated assignment and invitation changes. No guessed 52-week multiplier. */
export function salaryUSMinorSegments(segments:readonly(MinorDatedPaidPeriod&{weeklyUSD:number})[]):{days:number;usd:number} {
  const ordered=[...segments].sort((a,b)=>a.from.localeCompare(b.from));let days=0,sevenths=0;
  for(const [i,p] of ordered.entries()){
    const floor=p.kind==='championship'?MINOR_WEEKLY_USD_2026[p.level]:TRAINING_WEEKLY_USD_2026[p.kind];
    if(floor===undefined||!validISODate(p.from)||!validISODate(p.through)||p.from>p.through||i>0&&p.from<=ordered[i-1]!.through||!Number.isSafeInteger(p.weeklyUSD)||p.weeklyUSD<floor)throw new USRuleError('contract');
    const n=length(p.from,p.through);days+=n;sevenths+=n*p.weeklyUSD;
  }
  return {days,usd:Math.round(sevenths/7*100)/100};
}
