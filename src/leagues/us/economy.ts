import { USRuleError } from './types';
import { US_FINANCE_PROFILES, type USFinanceProfile } from './rules';
import {validISODate} from './calendar';
import {usFinanceProfile} from './scenario-finance';
import type {FinancialScenario} from '../../league/financial-scenario-rules';
/** F1 and C1 game estimates explicitly accepted on 2026-10-28. Values are USD. */
export const US_ECONOMY = {
  capacity:35_000, baselineAttendance:20_000, ticketPrice:35, concessionsPerFan:8,
  broadcast:45_000_000, sponsors:20_000_000, merchandise:10_000_000,
  staff:8_000_000, minors:15_000_000, maintenance:8_000_000,
  gameOperations:100_000, commonBenefits:15_000_000,
} as const;
export const INITIAL_ROSTER_TARGETS = {MLB:26,AAA:28,AA:28,'High-A':30,A:30,Rookie:33} as const;
export const MARKET_SALARY_POINTS:readonly [number,number][] = [[40,780_000],[45,1_500_000],[50,4_000_000],[55,8_000_000],[60,15_000_000],[65,23_000_000],[70,32_000_000],[75,40_000_000],[80,45_000_000]];
export function marketSalary(grade:number):number {
  if(!Number.isFinite(grade)||grade<20||grade>80)throw new USRuleError('contract');
  if(grade<=40)return 780_000;
  const index=MARKET_SALARY_POINTS.findIndex(([g])=>g>=grade),[high,value]=MARKET_SALARY_POINTS[index]!,[low,previous]=MARKET_SALARY_POINTS[index-1]!;
  return Math.round(previous+(value-previous)*(grade-low)/(high-low));
}
export function negotiationBase(grade:number,kind:'preArbitration'|'arbitration'|'freeAgent',arbitrationYear=0,superTwo=false) {
  if(kind==='preArbitration')return 780_000;
  if(kind==='freeAgent')return marketSalary(grade);
  const scale=(superTwo?[0.2,0.4,0.6,0.8]:[0.3,0.5,0.7])[arbitrationYear];
  if(scale===undefined)throw new USRuleError('contract');
  return Math.max(780_000,Math.round(marketSalary(grade)*scale));
}
export interface EconomySeasonInput {
  profile:USFinanceProfile; homeGames:number; attendance:number; payroll:number;
  scenario?:FinancialScenario;
  /** Recorded minor pay, aggregated and rounded to whole USD once at season settlement. */
  minorPayroll:number;
  signingBonuses:number; tax:number; construction:number; postseasonNet:number;
  playerTransferIncomeUSD?:number;playerTransferExpenseUSD?:number;
  draftPoolTaxUSD?:number;draftPoolDistributionUSD?:number;
  /** E-rev0: no major commercial income during the new clubs' preparation year. */
  phase?:'major'|'preparation'|'founding';
  foundingPeriod?:{year:number;startedOn:string};
}
/** Consume actual attendance and contract costs. Do not fabricate a crowd or auto-cover a deficit. */
export function seasonEconomy(input:EconomySeasonInput) {
  for(const n of [input.homeGames,input.attendance,input.payroll,input.minorPayroll,input.signingBonuses,input.tax,input.construction,input.playerTransferIncomeUSD??0,input.playerTransferExpenseUSD??0,input.draftPoolTaxUSD??0,input.draftPoolDistributionUSD??0])if(!Number.isSafeInteger(n)||n<0)throw new USRuleError('contract');
  if(!Number.isSafeInteger(input.postseasonNet)||!Object.hasOwn(US_FINANCE_PROFILES,input.profile)||input.attendance>input.homeGames*US_ECONOMY.capacity)throw new USRuleError('contract');
  if(input.phase!==undefined&&!['major','preparation','founding'].includes(input.phase)||['preparation','founding'].includes(input.phase??'')&&(input.homeGames!==0||input.attendance!==0||input.postseasonNet!==0)||!!input.foundingPeriod!==(input.phase==='founding'))throw new USRuleError('calendar');
  const prep=input.phase==='preparation'||input.phase==='founding';
  let fraction=1,proration:{basis:'F-start';from:string;through:string;days:number;yearDays:number}|undefined;
  if(input.foundingPeriod){
   const {year,startedOn}=input.foundingPeriod,through=`${year}-12-31`;
   if(!Number.isSafeInteger(year)||!validISODate(startedOn)||Number(startedOn.slice(0,4))!==year)throw new USRuleError('calendar');
   const days=(Date.parse(through)-Date.parse(startedOn))/86400000+1,yearDays=(Date.parse(through)-Date.parse(`${year}-01-01`))/86400000+1;
   fraction=days/yearDays;proration={basis:'F-start',from:startedOn,through,days,yearDays};
  }
  const fixed=(annual:number)=>Math.round(annual*fraction);
  const revenue={gate:input.attendance*US_ECONOMY.ticketPrice,concessions:input.attendance*US_ECONOMY.concessionsPerFan,broadcast:prep?0:US_ECONOMY.broadcast,sponsors:prep?0:US_ECONOMY.sponsors,merchandise:prep?0:US_ECONOMY.merchandise,...(input.playerTransferIncomeUSD?{playerTransfers:input.playerTransferIncomeUSD}:{}),...(input.draftPoolDistributionUSD?{draftPoolDistribution:input.draftPoolDistributionUSD}:{})};
  // M2, explicitly accepted: minor pay is inside the $15m envelope; only its excess adds cost.
  const minorBudget={base:fixed(US_ECONOMY.minors),payroll:input.minorPayroll,excess:Math.max(0,input.minorPayroll-fixed(US_ECONOMY.minors))};
  const expenses={payroll:input.payroll,staff:fixed(US_ECONOMY.staff),minors:minorBudget.base+minorBudget.excess,maintenance:fixed(US_ECONOMY.maintenance),operations:input.homeGames*US_ECONOMY.gameOperations,benefits:fixed(US_ECONOMY.commonBenefits),bonuses:input.signingBonuses,tax:input.tax,construction:input.construction,...(input.playerTransferExpenseUSD?{playerTransfers:input.playerTransferExpenseUSD}:{}),...(input.draftPoolTaxUSD?{draftPoolTax:input.draftPoolTaxUSD}:{})};
  const income=Object.values(revenue).reduce((a,b)=>a+b,0),cost=Object.values(expenses).reduce((a,b)=>a+b,0),support=fixed(usFinanceProfile(input.profile,input.scenario).annualOwnerSupport);
  return {revenue,expenses,minorBudget,income,cost,support,operating:income-cost,net:income+support-cost+input.postseasonNet,...(proration?{proration}:{})};
}
