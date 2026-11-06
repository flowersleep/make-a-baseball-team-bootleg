/** Production bridge for approved historical budget competition. Forecasts and
 * ownership evidence persist; no FA is renewed merely to keep an old roster. */
import type {USHistoryCheckpoint} from './historical-initializer';
import {createUSCashLedger,usCashBalance,validateUSCashLedger,type USCashLedger} from './cash-ledger';
import {forecastUSBootstrapFinance,commitUSBootstrapFinance,type USBootstrapFinanceForecast} from './bootstrap-finance';
import {prepareUSHistoricalBudgetContracts,openUSHistoricalBudgetMarkets,type USHistoricalBudgetPreparation} from './historical-budget-contracts';
import {projectUSHistoricalBudget} from './historical-budget-planning';
import {applyUSAnnualContractDecisions} from './annual-contracts';
import {createUSWinterCalendar,usQOWindow,checkUSWinterCalendar} from './winter-calendar';
import {emptyUSCareerTransactions,usKnownNoSalaryYearMap,recordUSCareerOwnership,recordUSCareerQualifyingOffers,usQOFactsFromCareerBatch,validateUSCareerTransactions,type USCareerTransactions} from './career-transactions';
import {createUSQOSession,chooseUSCPUQualifyingOffers,usQOCompensationClearance,validateUSQOSession} from './qualifying-offers';
import {usQOMarketReservations} from './qo-market';
import {advanceUSHistoricalWinterMarket,type USHistoricalWinterMarket} from './historical-winter-market';
import {usFixedClubClassification} from './club-classification';
import {remainingUSPayrollReservation} from './payroll-reservations';
import type {USCarryoverFreeAgent} from './offseason-session';
import {US_LEVELS} from './player-supply';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {USRuleError} from './types';
import type {USLiveCompensationFacts} from './live-compensation';
import type {USPersonnel} from './personnel';
import {validateUSCBTReleaseEvidence,type USCBTClubReceipt} from './cbt-accounting';
import {createUSPayrollLedger} from './payroll-ledger';
import {advanceUSLivePayrollThrough} from './live-season-administration';
import {addCalendarDays} from './calendar';
export interface USHistoricalBudgetBook {
 version:1;cash:USCashLedger;ownership:USCareerTransactions;
 forecasts:USBootstrapFinanceForecast[];
 winters:{year:number;calendar:USHistoricalWinterMarket['calendar'];events:USHistoricalWinterMarket['events'];qo:USHistoricalWinterMarket['qo'];rosterDecisions:USHistoricalWinterMarket['rosterDecisions'];decisions:USHistoricalBudgetPreparation['decisions'];needs:USHistoricalBudgetPreparation['needs'];majorSignings:number;minorSignings:number}[];
 carryover:Record<string,USCarryoverFreeAgent>;
 actuals?:import('./historical-finance').USHistoricalFinancialYear[];
}
export function validateUSHistoricalBudgetBook(b:USHistoricalBudgetBook):void {
 if(!b||b.version!==1||!Array.isArray(b.forecasts)||!Array.isArray(b.winters)||!b.carryover||b.actuals!==undefined&&!Array.isArray(b.actuals))throw new USRuleError('contract');
 validateUSCashLedger(b.cash);validateUSCareerTransactions(b.ownership);
 const years=[...b.forecasts.map(r=>r.year),...(b.actuals??[]).map(r=>r.year)];
 if(new Set(years).size!==years.length||new Set(b.winters.map(r=>r.year)).size!==b.winters.length)throw new USRuleError('calendar');
 for(const row of b.forecasts)if(row.basis!=='F-est-budget-forecast'||row.year!==row.policy.year||Object.keys(row.clubs).length!==30)throw new USRuleError('contract');
 for(const row of b.actuals??[])for(const [club,receipt] of Object.entries(row.cbt??{})){
  if(receipt.continuingReleaseObligations?.length||receipt.contractValues?.some(v=>v.continuedRelease||v.components?.some(c=>c.continuedRelease))){
   if(receipt.year!==row.year||receipt.clubId!==club)throw new USRuleError('contract');validateUSCBTReleaseEvidence(receipt);
  }
 }
 for(const w of b.winters){
  if(w.year!==w.calendar.completedYear||!checkUSWinterCalendar(w.calendar)||w.qo.completedYear!==w.year||w.events.filter(e=>e.kind==='marketRound').length!==w.calendar.roundDates.length||!w.events.some(e=>e.kind==='reserveList'&&e.date===w.qo.responseDeadline))throw new USRuleError('calendar');
  validateUSQOSession(w.qo);
 }
 for(const [id,f] of Object.entries(b.carryover))if(!b.ownership.players[id]||!b.cash.opening[f.formerClub.clubId]||!['major','minor'].includes(f.kind))throw new USRuleError('contract');
}
export function initializeUSHistoricalBudget(s:USHistoryCheckpoint):void {
 if(s.budget)throw new USRuleError('contract');
 s.budget={version:1,cash:createUSCashLedger(Object.fromEntries(s.clubs.map(c=>[c.id,{date:`${s.year}-01-01`,usd:70_000_000,receiptId:`${s.seed}:standard-capital:${c.id}`,basis:'approvedInitialCapital'}]))),ownership:emptyUSCareerTransactions(),forecasts:[],winters:[],carryover:{}};
}
export function recordUSHistoricalOwnership(s:USHistoryCheckpoint,date:string):void {
 const b=s.budget;if(!b)throw new USRuleError('contract');
 const first=Object.keys(s.entries).filter(id=>!b.ownership.players[id]&&s.personnel.players[id]?.status==='active');
 b.ownership=recordUSCareerOwnership(b.ownership,s.personnel,s.entries,date,first);
}
export function settleUSHistoricalForecast(s:USHistoryCheckpoint):void {
 const b=s.budget;if(!b)throw new USRuleError('contract');
 const previousTax=Object.fromEntries(s.clubs.map(c=>{
  let consecutiveTaxYears=0,consecutiveSecondSurchargeYears=0;
  for(const f of [...b.forecasts].reverse()){if(f.clubs[c.id]!.cbt.tax.total<=0)break;consecutiveTaxYears++}
  for(const f of [...b.forecasts].reverse()){if(f.clubs[c.id]!.cbt.taxablePayrollUSD<=284_000_000)break;consecutiveSecondSurchargeYears++}
  return [c.id,{consecutiveTaxYears,consecutiveSecondSurchargeYears}];
 }));
 const forecast=forecastUSBootstrapFinance({...s,previousTax});b.cash=commitUSBootstrapFinance(b.cash,forecast);b.forecasts.push(forecast);
}
/** Fast years have no observed calendar payroll. Their saved F-est cash forecast
 * sets the budget; the adopted Nov9 market still records every signing date. */
export function runUSHistoricalBudgetWinter(s:USHistoryCheckpoint,input?:{worldSeriesEndedOn:string;actualCompensation:Record<string,USLiveCompensationFacts>;cbt:Record<string,USCBTClubReceipt>;onDiagnostic?:(phase:string,date?:string)=>void;observeBefore:(date:string,personnel:USPersonnel,session:import('./offseason-session').USOffseasonSession)=>void}):void {
 const b=s.budget;if(!b||!!input!==(s.year>=s.foundingYear-11))throw new USRuleError('calendar');
 const calendar=createUSWinterCalendar(s.year,input?{kind:'observed',worldSeriesEndedOn:input.worldSeriesEndedOn}:{kind:'bootstrap'}),window=usQOWindow(calendar);
 recordUSHistoricalOwnership(s,window.offerDeadline);
 const weekly:Record<string,number>={};
 for(const org of Object.values(s.organizations))for(const level of US_LEVELS)for(const id of org[level])weekly[id]=MINOR_WEEKLY_USD_2026[level==='MLB'?'AAA':level];
 input?.onDiagnostic?.('contractPlanning');
 const prepared=prepareUSHistoricalBudgetContracts(s.personnel,s.annualBook,s.year,{seed:s.seed,openingDate:calendar.marketOpens,cashByClub:Object.fromEntries(s.clubs.map(c=>[c.id,Math.max(0,usCashBalance(b.cash,c.id))])),minorWeeklyById:weekly,noApplicableSalaryYears:usKnownNoSalaryYearMap(b.ownership,s.personnel.contracts,[s.year-1]),majorRosterTarget:Object.fromEntries(s.clubs.map(c=>[c.id,40])),...(input?{actualCompensation:input.actualCompensation}:{})});
 b.carryover=Object.fromEntries(Object.entries(b.carryover).filter(([id])=>s.personnel.players[id]?.status==='freeAgent'));
 const majorIds=[...prepared.session.plans.filter(p=>prepared.session.decisions[p.id]?.action==='freeAgency'&&p.status==='majorFreeAgent'||prepared.session.decisions[p.id]?.action==='nonTender').map(p=>p.id),...Object.keys(b.carryover).filter(id=>b.carryover[id]!.kind==='major')];
 const qoFacts=usQOFactsFromCareerBatch(b.ownership,Object.fromEntries(majorIds.map(id=>{const plan=prepared.session.plans.find(p=>p.id===id),clubId=plan?.clubId??b.carryover[id]!.formerClub.clubId;return [id,{clubId,sixYearFreeAgent:plan?.status==='majorFreeAgent',seasonOpening:`${s.year}-03-26`,seasonClosing:`${s.year}-09-27`,through:window.offerDeadline}]})));
 let qo=createUSQOSession({seed:s.seed,completedYear:s.year,...window,players:majorIds.map(id=>{
  const plan=prepared.session.plans.find(p=>p.id===id),clubId=plan?.clubId??b.carryover[id]!.formerClub.clubId;
  return {player:s.personnel.players[id]!,clubId,facts:qoFacts[id]!};
 })});
 for(const club of s.clubs){const budget=prepared.budgets[club.id]!;qo=chooseUSCPUQualifyingOffers(qo,club.id,window.offerDeadline,{payrollLimitUSD:budget.payrollLimitUSD,committedUSD:budget.committedPayroll[s.year+1]??0,minimumRosterReservationUSD:remainingUSPayrollReservation(budget.rosterMinimumReservations,s.year+1)})}
 b.ownership=recordUSCareerQualifyingOffers(b.ownership,qo);
 const preview=applyUSAnnualContractDecisions(prepared.personnel,prepared.book,s.year,Object.values(prepared.session.decisions));
 const minorIds=[...preview.freeAgents.filter(id=>s.personnel.contracts[id]!.kind==='minor'),...Object.keys(b.carryover).filter(id=>b.carryover[id]!.kind==='minor')];
 input?.onDiagnostic?.('minorBudgetProjection');
 const projection=projectUSHistoricalBudget({seed:s.seed,year:s.year+1,clubs:s.clubs,personnel:preview.personnel,minorFreeAgentIds:minorIds});
 input?.onDiagnostic?.('marketOpening');
 const opened=openUSHistoricalBudgetMarkets(prepared,{compensation:Object.fromEntries(majorIds.map(id=>[id,Object.fromEntries(s.clubs.map(c=>[c.id,usQOCompensationClearance(qo,id,c.id,calendar.marketOpens)]))])),targetLevels:projection.targetLevels,calendars:projection.calendars,minorCommittedPayroll:projection.minorCommittedPayroll,minorRosterMinimumReservations:Object.fromEntries(Object.entries(projection.minorVacancyReservations).map(([club,years])=>[club,Object.fromEntries(Object.entries(years).map(([year,rows])=>[year,rows.map(r=>r.usd)]))])),carryoverFreeAgents:b.carryover,qualifyingOfferReservations:usQOMarketReservations(qo)});
 const releasedContracts=structuredClone(s.personnel.contracts);
 input?.observeBefore(calendar.marketOpens,s.personnel,prepared.session);
 let winter:USHistoricalWinterMarket={version:1,calendar,date:calendar.marketOpens,personnel:opened.personnel,book:opened.book,session:opened.session,qo,qoContracts:[],rosterDecisions:[],events:[]};
 b.ownership=recordUSCareerOwnership(b.ownership,winter.personnel,s.entries,calendar.marketOpens);
 const forecast=b.forecasts.at(-1)!;
 const classifications=Object.fromEntries(s.clubs.map(c=>[c.id,usFixedClubClassification(c.id,(input?.cbt[c.id]??forecast.clubs[c.id]!.cbt).tax.total>0)]));
 const observeBefore:NonNullable<Parameters<typeof advanceUSHistoricalWinterMarket>[1]['observeBefore']>=input?.observeBefore??((date,personnel,session)=>{
  // The final bootstrap winter crosses into the first observed January. Keep
  // that year's real contract dates; no pay is backdated from a January signing.
  if(s.year!==s.foundingYear-12||Number(date.slice(0,4))!==s.year+1)return;
  const through=addCalendarDays(date,-1);if(Number(through.slice(0,4))!==s.year+1)return;
  const ledger=s.openingPayroll??=createUSPayrollLedger(s.year+1),placements:Record<string,import('./player-supply').USLevel|'Reserve'>={};
  for(const [club,ids] of Object.entries(personnel.rights))for(const id of ids){const signed=session.minorMarket?.talks[id]?.signed;placements[id]=signed?.clubId===club?signed.offer.level:US_LEVELS.find(l=>s.organizations[club]?.[l].includes(id))??'AAA'}
  advanceUSLivePayrollThrough({year:s.year+1,organizations:s.organizations},personnel,s.entries,{year:s.year+1,through:ledger.through,payroll:ledger},through,placements);
 });
 while(winter.session.stage==='freeAgency'){
  winter=advanceUSHistoricalWinterMarket(winter,{classifications,releasedContracts,fixedOpeningRosters:s.fixedOpeningRosters,observeBefore});
  input?.onDiagnostic?.('marketEvent',winter.date);
  b.ownership=recordUSCareerOwnership(b.ownership,winter.personnel,s.entries,winter.date);
 }
 s.personnel=winter.personnel;s.annualBook=winter.book;
 b.carryover=Object.fromEntries(Object.entries(winter.session.formerClubs).filter(([id])=>s.personnel.players[id]?.status==='freeAgent').map(([id,formerClub])=>[id,{formerClub,kind:winter.session.market!.talks[id]?'major':'minor'}]));
 b.winters.push({year:s.year,calendar,events:winter.events,qo:winter.qo,rosterDecisions:winter.rosterDecisions,decisions:opened.decisions,needs:opened.needs,majorSignings:Object.values(winter.session.market!.talks).filter(t=>t.signed).length,minorSignings:Object.values(winter.session.minorMarket!.talks).filter(t=>t.signed).length});
}
