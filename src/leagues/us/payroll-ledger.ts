/** Actual daily assignment/contract snapshots for USD cash salary. The registration service
 * cap is deliberately not used: 172 service days and a season's paid calendar are different. */
import {addCalendarDays,validISODate} from './calendar';
import {MINOR_WEEKLY_USD_2026,TRAINING_WEEKLY_USD_2026} from './minor-contracts';
import type {T0MinorPayrollCalendar} from './minor-payroll-calendar';
import type {USDContract} from './personnel';
import {validateUSDContract} from './personnel';
import {US_LEVELS,type USLevel} from './player-supply';
import {US_ECONOMY} from './economy';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';
import {validateUSPayrollContractEvidence,type USPayrollContractEvidence} from './payroll-contract-evidence';
import {validateUSRule5SalaryShare,splitUSRule5SalaryDay,type USRule5SalaryShare} from './rule5-return-salary';

export interface USPayrollAssignment {
  clubId:string;level:USLevel|'Reserve';firstSignedOn:string;contractKind:'minor'|'major';
  majorUSD:number;minorAnnualUSD:number;minorWeeklyUSD:number;
  /** Required explicit contract fact, never inferred from age, service or salary. */
  majorSalaryGuaranteed:boolean;
  employment:'active'|'injured'|'development'|'contractOnly'|'unpaid';
  /** A signed future-season Minor UPC grants current offseason T0 pay only. No future
   * championship salary rate has been copied into the present accounting year. */
  trainingOnly?:true;
  /** Actual completed return allocation, copied into each observed interval. */
  rule5Share?:USRule5SalaryShare;
}
export interface USPayrollInterval extends USPayrollAssignment {from:string;through:string}
export interface USPayrollPayment {id:string;playerId:string;clubId:string;date:string;kind:'signingBonus'|'termination'|'postseason';usd:number}
export interface USPayrollLedger {
  year:number;opening:string;closing:string;through:string|null;players:Record<string,USPayrollInterval[]>;payments:USPayrollPayment[];
  contractEvidence?:USPayrollContractEvidence;
  /** Approved H1 year-end entrants have S15 contractual pay without invented game/roster activity. */
  preRosterPay?:Record<string,{rationale:'pre-roster-contract-pay';policy:'H1+S15+T0';from:string;through:string}>;
}
export interface USPayrollClubCalendar {
  majorOpening:string;majorClosing:string;minor:T0MinorPayrollCalendar;
  /** The contractual minor annual-rate denominator must be supplied from its paid calendar.
   * Do not substitute the 172-day service cap, a guessed 187 days, or 52 weeks. */
  minorSplitDenominatorDays:Record<MinorLevel,number>;
  reserveCalendar?:{opening:string;closing:string;annualDenominatorDays:number};
}
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const length=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
const roundCent=(n:number)=>Math.round(n*100)/100;
/** P-pay approved 2026-10-28: a minor rate uses the club/level's actual paid calendar;
 * E1 reserve training uses the major regular-season calendar, without MLB service. */
export function createUSPayrollClubCalendar(majorOpening:string,majorClosing:string,minor:T0MinorPayrollCalendar):USPayrollClubCalendar {
  if(!validISODate(majorOpening)||!validISODate(majorClosing)||majorOpening>majorClosing||Number(majorOpening.slice(0,4))!==minor.year||Number(majorClosing.slice(0,4))!==minor.year)throw new USRuleError('calendar');
  const minorSplitDenominatorDays=Object.fromEntries(MINOR_LEVELS.map(level=>{const p=minor.levels[level];if(!p||!validISODate(p.paidSeasonOpening)||!validISODate(p.paidSeasonClosing)||p.paidSeasonOpening>p.paidSeasonClosing)throw new USRuleError('calendar');return [level,length(p.paidSeasonOpening,p.paidSeasonClosing)];})) as Record<MinorLevel,number>;
  return {majorOpening,majorClosing,minor,minorSplitDenominatorDays,reserveCalendar:{opening:majorOpening,closing:majorClosing,annualDenominatorDays:length(majorOpening,majorClosing)}};
}
export function createUSPayrollLedger(year:number):USPayrollLedger {
  if(!Number.isSafeInteger(year)||year<1000||year>9999)throw new USRuleError('calendar');
  return {year,opening:`${year}-01-01`,closing:`${year}-12-31`,through:null,players:{},payments:[]};
}
function validateAssignment(a:USPayrollAssignment):void {
  if(a.rule5Share){validateUSRule5SalaryShare(a.rule5Share);if(a.contractKind!=='major'||a.clubId!==a.rule5Share.originalClub)throw new USRuleError('contract');}
  if(!a.clubId||a.level!=='Reserve'&&!US_LEVELS.includes(a.level)||!validISODate(a.firstSignedOn)||!['major','minor'].includes(a.contractKind)||![a.majorUSD,a.minorAnnualUSD,a.minorWeeklyUSD].every(integer)||typeof a.majorSalaryGuaranteed!=='boolean'||!['active','injured','development','contractOnly','unpaid'].includes(a.employment)||a.contractKind==='minor'&&['MLB','Reserve'].includes(a.level)||a.contractKind==='major'&&a.minorAnnualUSD<63600||!a.trainingOnly&&a.majorUSD<780000||a.trainingOnly!==undefined&&(a.trainingOnly!==true||a.contractKind!=='minor'||a.majorSalaryGuaranteed||a.majorUSD!==0||a.minorAnnualUSD!==0||a.minorWeeklyUSD!==0))throw new USRuleError('contract');
}
/** Save/load boundary validation, also used before producing an accounting receipt. */
export function validateUSPayrollLedger(ledger:USPayrollLedger):void {
  if(!ledger||!Number.isSafeInteger(ledger.year)||ledger.opening!==`${ledger.year}-01-01`||ledger.closing!==`${ledger.year}-12-31`||!validISODate(ledger.opening)||!validISODate(ledger.closing)||ledger.through!==null&&(!validISODate(ledger.through)||ledger.through<ledger.opening||ledger.through>ledger.closing)||!ledger.players||!Array.isArray(ledger.payments))throw new USRuleError('calendar');
  if(ledger.contractEvidence)validateUSPayrollContractEvidence(ledger.contractEvidence,ledger);
  for(const [id,rows] of Object.entries(ledger.players)){
    if(!id||!ledger.through||!Array.isArray(rows)||!rows.length||rows.at(-1)!.through!==ledger.through)throw new USRuleError('calendar');
    for(const [i,row] of rows.entries()){
      validateAssignment(row);
      if(row.rule5Share&&(row.rule5Share.playerId!==id||row.from<row.rule5Share.from||row.through>row.rule5Share.through))throw new USRuleError('contract');
      if(!validISODate(row.from)||!validISODate(row.through)||row.from<ledger.opening||row.through>ledger.through||row.from>row.through||i>0&&row.from!==addCalendarDays(rows[i-1]!.through,1))throw new USRuleError('calendar');
    }
  }
  const ids=new Set<string>();
  for(const p of ledger.payments){
    if(!p.id||!p.playerId||!p.clubId||ids.has(p.id)||!validISODate(p.date)||p.date<ledger.opening||p.date>ledger.closing||!['signingBonus','termination','postseason'].includes(p.kind)||!integer(p.usd))throw new USRuleError('contract');ids.add(p.id);
  }
  for(const [id,evidence] of Object.entries(ledger.preRosterPay??{})){
    const rows=ledger.players[id];
    if(!rows||evidence.rationale!=='pre-roster-contract-pay'||evidence.policy!=='H1+S15+T0'||evidence.from!==rows[0]!.from||!validISODate(evidence.through)||evidence.through<evidence.from||evidence.through>ledger.through!||rows[0]!.contractKind!=='minor'||rows[0]!.employment!=='contractOnly')throw new USRuleError('contract');
  }
}
/** A validated rate snapshot follows the source contract at the time of the roster action. */
export function payrollAssignment(contract:USDContract,year:number,firstSignedOn:string,level:USLevel|'Reserve',employment:USPayrollAssignment['employment']):USPayrollAssignment {
  validateUSDContract(contract);const row=contract.salaries.find(r=>r.year===year);
  if(!row||contract.majorSalaryGuaranteed===undefined)throw new USRuleError('contract');
  const a:USPayrollAssignment={clubId:contract.clubId,level,firstSignedOn,contractKind:contract.kind,majorUSD:row.majorUSD,minorAnnualUSD:row.minorAnnualUSD??0,minorWeeklyUSD:row.minorWeeklyUSD,majorSalaryGuaranteed:contract.majorSalaryGuaranteed,employment};
  validateAssignment(a);return a;
}
/** Current-year T0 after an actually signed next-season Minor UPC. The settlement
 * rejects championship-season use; the following year's game salary remains separate. */
export function offseasonUSMinorPayrollAssignment(contract:USDContract,year:number,level:MinorLevel):USPayrollAssignment {
  validateUSDContract(contract);
  if(contract.kind!=='minor'||!contract.signedOn||Number(contract.signedOn.slice(0,4))!==year||contract.signedYear!==year+1||contract.salaries.some(r=>r.year===year)||!MINOR_LEVELS.includes(level)||contract.majorSalaryGuaranteed!==false)throw new USRuleError('contract');
  const a:USPayrollAssignment={clubId:contract.clubId,level,firstSignedOn:contract.signedOn,contractKind:'minor',majorUSD:0,minorAnnualUSD:0,minorWeeklyUSD:0,majorSalaryGuaranteed:false,employment:'contractOnly',trainingOnly:true};validateAssignment(a);return a;
}
/** One actual date only. Missing previously tracked players become explicitly unpaid; any
 * guaranteed termination obligation belongs in a dated payment receipt, not a guessed roster. */
export function recordUSPayrollDay(ledger:USPayrollLedger,date:string,assignments:Record<string,USPayrollAssignment>):void {
  const expected=ledger.through?addCalendarDays(ledger.through,1):ledger.opening;
  if(date!==expected||date>ledger.closing)throw new USRuleError('calendar');
  for(const [id,a] of Object.entries(assignments)){if(!id)throw new USRuleError('contract');validateAssignment(a);}
  for(const id of new Set([...Object.keys(ledger.players),...Object.keys(assignments)])){
    const rows=ledger.players[id]??=[],last=rows.at(-1),a=assignments[id]??(last?{...last,employment:'unpaid' as const}:undefined);
    if(!a)throw new USRuleError('contract');
    if(a.rule5Share&&a.employment!=='unpaid'&&(a.rule5Share.playerId!==id||date<a.rule5Share.from||date>a.rule5Share.through))throw new USRuleError('contract');
    const clean:USPayrollAssignment={clubId:a.clubId,level:a.level,firstSignedOn:a.firstSignedOn,contractKind:a.contractKind,majorUSD:a.majorUSD,minorAnnualUSD:a.minorAnnualUSD,minorWeeklyUSD:a.minorWeeklyUSD,majorSalaryGuaranteed:a.majorSalaryGuaranteed,employment:a.employment,...(a.trainingOnly?{trainingOnly:true}:{}),...(a.rule5Share&&a.employment!=='unpaid'?{rule5Share:structuredClone(a.rule5Share)}:{})};
    const same=last&&last.trainingOnly===clean.trainingOnly&&JSON.stringify(last.rule5Share)===JSON.stringify(clean.rule5Share)&&Object.keys(clean).filter(k=>k!=='rule5Share').every(k=>last[k as keyof USPayrollAssignment]===clean[k as keyof USPayrollAssignment]);
    if(same&&addCalendarDays(last.through,1)===date)last.through=date;else rows.push({...clean,from:date,through:date});
  }
  ledger.through=date;
}
export function recordUSPayrollPayment(ledger:USPayrollLedger,payment:USPayrollPayment):void {
  if(!payment.id||!payment.playerId||!payment.clubId||!validISODate(payment.date)||payment.date<ledger.opening||payment.date>ledger.closing||!['signingBonus','termination','postseason'].includes(payment.kind)||!integer(payment.usd)||ledger.payments.some(p=>p.id===payment.id))throw new USRuleError('contract');
  ledger.payments.push({...payment});
}
/** The approved H1/S15 backfill records contractual salary only. It never touches the
 * service ledger, game appearances or professional/minor-term season credit. */
export function recordUSPreRosterContractPay(ledger:USPayrollLedger,id:string,assignment:USPayrollAssignment,through:string):void {
  validateAssignment(assignment);
  const from=assignment.firstSignedOn<ledger.opening?ledger.opening:assignment.firstSignedOn;
  if(!id||ledger.players[id]||ledger.preRosterPay?.[id]||assignment.contractKind!=='minor'||assignment.level==='MLB'||assignment.majorSalaryGuaranteed||!validISODate(through)||from<ledger.opening||from>through||through>ledger.closing||!ledger.through||through!==ledger.through)throw new USRuleError('contract');
  ledger.players[id]=[{...assignment,employment:'contractOnly',from,through}];
  (ledger.preRosterPay??={})[id]={rationale:'pre-roster-contract-pay',policy:'H1+S15+T0',from,through};
}
export interface USPayrollAmounts {majorUSD:number;minorT0USD:number;minorSplitUSD:number;signingBonusUSD:number;terminationUSD:number;postseasonUSD:number;totalUSD:number}
export interface USPayrollReceipt {
  year:number;through:string;complete:boolean;players:Record<string,USPayrollAmounts>;
  clubs:Record<string,USPayrollAmounts&{minorPayrollUSD:number;m2BaseUSD:number;m2ExcessUSD:number;economyMajorPayrollUSD:number;economyMinorPayrollUSD:number}>;
  /** Actual cash attributed to each paying club, including former clubs. Legacy
   * receipts omit this evidence; absence never means the current club paid all. */
  playerClubs?:Record<string,Record<string,USPayrollAmounts>>;
}
const empty=():USPayrollAmounts=>({majorUSD:0,minorT0USD:0,minorSplitUSD:0,signingBonusUSD:0,terminationUSD:0,postseasonUSD:0,totalUSD:0});
/** One observed Major UPC day. Cash settlement and CBT evidence checks share the
 * same paid calendar; neither substitutes service days or the closing roster. */
export function usMajorPayrollDaySalary(row:USPayrollAssignment,date:string,calendar:USPayrollClubCalendar):{kind:'majorUSD'|'minorSplitUSD';usd:number}|null {
  if(row.contractKind!=='major'||date<row.firstSignedOn||row.employment==='unpaid')return null;
  const majorSeason=date>=calendar.majorOpening&&date<=calendar.majorClosing;
  if((row.majorSalaryGuaranteed||row.level==='MLB')&&majorSeason)return {kind:'majorUSD',usd:row.majorUSD/length(calendar.majorOpening,calendar.majorClosing)};
  if(!row.majorSalaryGuaranteed&&row.level==='Reserve'){
    const reserve=calendar.reserveCalendar;
    if(!reserve||!validISODate(reserve.opening)||!validISODate(reserve.closing)||!Number.isSafeInteger(reserve.annualDenominatorDays)||reserve.annualDenominatorDays<1)throw new USRuleError('calendar');
    if(date>=reserve.opening&&date<=reserve.closing)return {kind:'minorSplitUSD',usd:Math.max(row.minorAnnualUSD/reserve.annualDenominatorDays,row.minorWeeklyUSD/7)};
  }else if(!row.majorSalaryGuaranteed&&row.level!=='MLB'&&row.level!=='Reserve'){
    const minor=calendar.minor.levels[row.level];
    if(date>=minor.paidSeasonOpening&&date<=minor.paidSeasonClosing){
      const denominator=calendar.minorSplitDenominatorDays[row.level];
      if(!Number.isSafeInteger(denominator)||denominator<1||denominator>366)throw new USRuleError('contract');
      return {kind:'minorSplitUSD',usd:Math.max(row.minorAnnualUSD/denominator,row.minorWeeklyUSD/7)};
    }
  }
  return null;
}
/** Settle only observed dates. A September receipt remains visibly provisional until the
 * full calendar, including T0 fall/dead periods and dated bonuses, has actually been advanced. */
export function settleUSPayroll(ledger:USPayrollLedger,calendars:Record<string,USPayrollClubCalendar>):USPayrollReceipt {
  validateUSPayrollLedger(ledger);
  if(!ledger.through||!validISODate(ledger.opening)||!validISODate(ledger.closing)||!validISODate(ledger.through)||ledger.through<ledger.opening||ledger.through>ledger.closing)throw new USRuleError('calendar');
  const players:Record<string,USPayrollAmounts>={},playerClubs:Record<string,Record<string,USPayrollAmounts>>={},clubAmounts:Record<string,USPayrollAmounts>=Object.fromEntries(Object.keys(calendars).map(id=>[id,empty()]));
  const add=(id:string,club:string,kind:Exclude<keyof USPayrollAmounts,'totalUSD'>,usd:number)=>{(players[id]??=empty())[kind]+=usd;(clubAmounts[club]??=empty())[kind]+=usd;((playerClubs[id]??={})[club]??=empty())[kind]+=usd;};
  for(const [id,rows] of Object.entries(ledger.players))for(const [index,row] of rows.entries()){
    validateAssignment(row);const calendar=calendars[row.clubId];
    if(!calendar||!validISODate(row.from)||!validISODate(row.through)||row.from>row.through||row.from<ledger.opening||row.through>ledger.through||index>0&&row.from!==addCalendarDays(rows[index-1]!.through,1)||!validISODate(calendar.majorOpening)||!validISODate(calendar.majorClosing)||calendar.majorOpening>calendar.majorClosing)throw new USRuleError('calendar');
    for(let date=row.from;date<=row.through;date=addCalendarDays(date,1)){
      if(date<row.firstSignedOn||row.employment==='unpaid')continue;
      const salary=(kind:'majorUSD'|'minorSplitUSD',usd:number)=>{
        if(!row.rule5Share){add(id,row.clubId,kind,usd);return;}
        if(row.rule5Share.playerId!==id||!calendars[row.rule5Share.returningClub])throw new USRuleError('contract');
        const split=splitUSRule5SalaryDay(row.rule5Share,date,row,calendar,usd);
        add(id,row.clubId,kind,split.originalUSD);add(id,row.rule5Share.returningClub,kind,split.returningUSD);
      };
      if(row.contractKind==='major'){
        const pay=usMajorPayrollDaySalary(row,date,calendar);if(pay)salary(pay.kind,pay.usd);
      }else{
        if(row.level==='MLB'||row.level==='Reserve')throw new USRuleError('contract');
        const period=calendar.minor.levels[row.level].periods.find(p=>date>=p.from&&date<=p.through);if(!period)throw new USRuleError('calendar');
        if(row.trainingOnly&&period.kind==='championship')throw new USRuleError('contract');
        const weekly=period.kind==='championship'?Math.max(MINOR_WEEKLY_USD_2026[period.level],row.minorWeeklyUSD):TRAINING_WEEKLY_USD_2026[period.kind];
        add(id,row.clubId,'minorT0USD',weekly/7);
      }
    }
  }
  const paymentIds=new Set<string>();
  for(const p of ledger.payments){
    if(paymentIds.has(p.id)||!validISODate(p.date)||p.date<ledger.opening||p.date>ledger.closing||!integer(p.usd))throw new USRuleError('contract');paymentIds.add(p.id);
    if(p.date<=ledger.through)add(p.playerId,p.clubId,p.kind==='signingBonus'?'signingBonusUSD':p.kind==='termination'?'terminationUSD':'postseasonUSD',p.usd);
  }
  for(const amounts of [...Object.values(players),...Object.values(clubAmounts),...Object.values(playerClubs).flatMap(clubs=>Object.values(clubs))]){
    amounts.totalUSD=roundCent(Object.entries(amounts).filter(([k])=>k!=='totalUSD').reduce((n,[,v])=>n+v,0));
    for(const k of Object.keys(amounts) as (keyof USPayrollAmounts)[])amounts[k]=roundCent(amounts[k]);
  }
  const clubs=Object.fromEntries(Object.entries(clubAmounts).map(([id,a])=>{
    const minorPayrollUSD=roundCent(a.minorT0USD+a.minorSplitUSD);
    return [id,{...a,minorPayrollUSD,m2BaseUSD:US_ECONOMY.minors,m2ExcessUSD:Math.max(0,minorPayrollUSD-US_ECONOMY.minors),economyMajorPayrollUSD:Math.round(a.majorUSD+a.terminationUSD),economyMinorPayrollUSD:Math.round(minorPayrollUSD)}];
  }));
  return {year:ledger.year,through:ledger.through,complete:ledger.through===ledger.closing,players,clubs,playerClubs};
}
