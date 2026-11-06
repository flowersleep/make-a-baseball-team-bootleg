/** E-budget-competition A: approved CPU club budgets and the original public keepValue
 * ranking. Existing contracts survive; controlled players who do not fit are non-tendered.
 * Both FA markets use the source negotiation rules, without fictional debt or free waivers. */
import {keepValue} from '../../league/players';
import {validISODate} from './calendar';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {recordUSHistoricalCompensation} from './historical-contracts';
import {proposeUSControlledRenewal,type USAnnualContractBook,type USAnnualContractDecision} from './annual-contracts';
import {beginUSOffseason,openUSOffseasonMarket,openUSOffseasonMinorMarket,type USOffseasonSession,type USCarryoverFreeAgent} from './offseason-session';
import type {USFAClubBudget,USFACompensation} from './free-agency';
import type {OpenUSMinorFreeAgencyInput} from './minor-free-agency';
import type {USLiveCompensationFacts} from './live-compensation';
import type {USPersonnel} from './personnel';
import {USRuleError} from './types';
import {remainingUSPayrollReservation,consumeUSPayrollReservation,type USPayrollReservations} from './payroll-reservations';

export const US_HISTORICAL_STANDARD_BUDGET={openingCashUSD:70_000_000,majorPayrollUSD:125_000_000,minorPayrollUSD:15_000_000,ownerSupportUSD:35_000_000} as const;
export interface USHistoricalBudgetPreparation {
  personnel:USPersonnel;book:USAnnualContractBook;session:USOffseasonSession;
  seed:string;openingDate:string;budgets:Record<string,USFAClubBudget>;
  decisions:{id:string;clubId:string;action:USAnnualContractDecision['action'];publicKeepValue:number;annualUSD:number;reason:'existingContract'|'minorControl'|'freeAgency'|'budgetTender'|'budgetNonTender'}[];
  /** Existing guaranteed commitments are never erased to force a budget to balance. */
  needs:{clubId:string;kind:'existingCommitmentsExceedBudget'|'plannedRosterMinimumExceedsBudget';year:number;committedUSD:number;limitUSD:number}[];
}
export function prepareUSHistoricalBudgetContracts(personnel:USPersonnel,book:USAnnualContractBook,completedYear:number,input:{
  seed:string;openingDate:string;cashByClub:Record<string,number>;minorWeeklyById:Record<string,number>;
  /** Planned reserve target, not the official maximum misrepresented as a mandatory 40. */
  majorRosterTarget?:Record<string,number>;
  actualCompensation?:Record<string,USLiveCompensationFacts>;
  /** Complete ownership/UPC records proving no applicable salary in a missing year. */
  noApplicableSalaryYears?:Record<string,number[]>;
  /** Interactive mode supplies the already observed book, never bootstrap estimates. */
  compensationBasis?:'recordedBook';
  payrollLimitsByClub?:Record<string,number>;
}):USHistoricalBudgetPreparation {
  const year=completedYear+1;
  if(!input.seed||!validISODate(input.openingDate)||Number(input.openingDate.slice(0,4))<completedYear||Number(input.openingDate.slice(0,4))>year)throw new USRuleError('calendar');
  const recorded=input.compensationBasis==='recordedBook'?structuredClone(book):recordUSHistoricalCompensation(personnel,book,completedYear,input.actualCompensation),session=beginUSOffseason(personnel,recorded,completedYear);
  const budgets:Record<string,USFAClubBudget>={},decisions:USHistoricalBudgetPreparation['decisions']=[],needs:USHistoricalBudgetPreparation['needs']=[];
  for(const clubId of Object.keys(personnel.rights).sort()){
    const cashUSD=input.cashByClub[clubId];if(!Number.isSafeInteger(cashUSD)||cashUSD!<0)throw new USRuleError('contract');
    const payrollLimitUSD=input.payrollLimitsByClub?.[clubId]??US_HISTORICAL_STANDARD_BUDGET.majorPayrollUSD;
    if(!Number.isSafeInteger(payrollLimitUSD)||payrollLimitUSD<0)throw new USRuleError('contract');
    const committedPayroll:Record<string,number>={};
    for(const c of Object.values(personnel.contracts))if(c.clubId===clubId&&c.kind==='major')for(const row of c.salaries)if(row.year>=year)committedPayroll[row.year]=(committedPayroll[row.year]??0)+row.majorUSD;
    const rosterMinimumReservations:USPayrollReservations={},target=input.majorRosterTarget?.[clubId];
    if(input.majorRosterTarget&&(!Number.isSafeInteger(target)||target!<0||target!>40))throw new USRuleError('roster');
    if(target!==undefined)for(let y=year;y<=Math.max(year+3,...Object.keys(committedPayroll).map(Number));y++){
      const selected=personnel.reserve40[clubId]!.filter(id=>personnel.contracts[id]!.salaries.some(r=>r.year===y)).length;
      rosterMinimumReservations[y]=Array.from({length:Math.max(0,target-selected)},()=>MAJOR_MINIMUM_USD_2026);
    }
    budgets[clubId]={cashUSD:cashUSD!,payrollLimitUSD,committedPayroll,...(target===undefined?{}:{rosterMinimumReservations})};
    for(const [y,amount] of Object.entries(committedPayroll))if(amount>payrollLimitUSD)needs.push({clubId,kind:'existingCommitmentsExceedBudget',year:Number(y),committedUSD:amount,limitUSD:payrollLimitUSD});
    for(const y of Object.keys(rosterMinimumReservations)){const total=(committedPayroll[y]??0)+remainingUSPayrollReservation(rosterMinimumReservations,Number(y));if(total>payrollLimitUSD&&(committedPayroll[y]??0)<=payrollLimitUSD)needs.push({clubId,kind:'plannedRosterMinimumExceedsBudget',year:Number(y),committedUSD:total,limitUSD:payrollLimitUSD});}
  }
  // The same ranking used by the source roster/returnee AI. No hidden ability or new cutoff.
  const plans=[...session.plans].sort((a,b)=>keepValue(personnel.players[b.id]!,year)-keepValue(personnel.players[a.id]!,year)||a.id.localeCompare(b.id,'en'));
  for(const plan of plans){
    if(plan.needs.length)throw new USRuleError('contract');
    const id=plan.id,current=personnel.contracts[id]!,publicKeepValue=keepValue(personnel.players[id]!,year);let decision:USAnnualContractDecision,reason:USHistoricalBudgetPreparation['decisions'][number]['reason'],annualUSD=0;
    if(plan.status==='signed'){decision={id,action:'keep'};reason='existingContract';annualUSD=current.kind==='major'?current.salaries.find(r=>r.year===year)!.majorUSD:0;}
    else if(plan.status==='majorFreeAgent'||plan.status==='minorFreeAgent'){decision={id,action:'freeAgency'};reason='freeAgency';}
    else if(plan.status==='minorControlled'){
      const weekly=input.minorWeeklyById[id];if(!Number.isSafeInteger(weekly)||weekly!<0)throw new USRuleError('contract');
      decision={id,action:'continueMinor',salary:{year,majorUSD:MAJOR_MINIMUM_USD_2026,minorWeeklyUSD:Math.max(weekly!,current.salaries.at(-1)!.minorWeeklyUSD)}};reason='minorControl';
    }else{
      const rows=recorded.compensation[id]!,prior=rows.find(r=>r.year===completedYear)!,two=rows.find(r=>r.year===completedYear-1);
      if(!prior||input.compensationBasis==='recordedBook'&&(prior.provisional||two?.provisional)||!two&&personnel.players[id]!.proSince<completedYear&&!input.noApplicableSalaryYears?.[id]?.includes(completedYear-1))throw new USRuleError('contract');
      const salaryCut={previousMajorUSD:prior.majorUSD,twoYearsPriorMajorUSD:two?.majorUSD??null,previousMinorUSD:prior.minorAnnualUSD};
      const contract=proposeUSControlledRenewal(personnel,plan,salaryCut,{signingBonusUSD:0,noTrade:false,waivedExpansionProtection:current.waivedExpansionProtection});
      contract.signedOn=input.openingDate;annualUSD=contract.salaries[0]!.majorUSD;
      const budget=budgets[plan.clubId]!;
      const fillsPlace=personnel.reserve40[plan.clubId]!.includes(id)?1:0;
      if((budget.committedPayroll[year]??0)+annualUSD+remainingUSPayrollReservation(budget.rosterMinimumReservations,year,fillsPlace)<=budget.payrollLimitUSD){decision={id,action:'renew',contract,salaryCut};reason='budgetTender';budget.committedPayroll[year]=(budget.committedPayroll[year]??0)+annualUSD;if(fillsPlace)consumeUSPayrollReservation(budget.rosterMinimumReservations,year);}
      else{decision={id,action:'nonTender'};reason='budgetNonTender';}
    }
    session.decisions[id]=decision;decisions.push({id,clubId:plan.clubId,action:decision.action,publicKeepValue,annualUSD,reason});
  }
  return {personnel,book:recorded,session,seed:input.seed,openingDate:input.openingDate,budgets,decisions,needs};
}
/** Minor commitments are explicit planned payroll reservations, not claimed actual payments.
 * The caller knows future affiliate placement and provides both approved T0 calendars.
 * Unknown QO history is a pending compensation entry, never automatically "clear". */
export function openUSHistoricalBudgetMarkets(prepared:USHistoricalBudgetPreparation,input:{
  compensation:Record<string,Record<string,USFACompensation>>;
  targetLevels:OpenUSMinorFreeAgencyInput['targetLevels'];calendars:OpenUSMinorFreeAgencyInput['calendars'];
  minorCommittedPayroll:Record<string,Record<string,number>>;
  minorRosterMinimumReservations?:Record<string,USPayrollReservations>;
  carryoverFreeAgents?:Record<string,USCarryoverFreeAgent>;
  qualifyingOfferReservations?:import('./free-agency').USFAMarket['qualifyingOfferReservations'];
}):{personnel:USPersonnel;book:USAnnualContractBook;session:USOffseasonSession;needs:USHistoricalBudgetPreparation['needs'];decisions:USHistoricalBudgetPreparation['decisions']} {
  const userClubId=Object.keys(prepared.budgets).sort()[0];if(!userClubId)throw new USRuleError('clubs');
  const result=openUSOffseasonMarket(prepared.personnel,prepared.book,prepared.session,{seed:prepared.seed,openingDate:prepared.openingDate,userClubId,cpuOnly:true,organizationLimit:175,historicalRosterBalance:true,budgets:prepared.budgets,compensation:input.compensation,carryoverFreeAgents:input.carryoverFreeAgents,qualifyingOfferReservations:input.qualifyingOfferReservations});
  const minorBudgets=Object.fromEntries(Object.entries(prepared.budgets).map(([club,b])=>{
    if(!input.minorCommittedPayroll[club])throw new USRuleError('contract');
    return [club,{annualLimitUSD:US_HISTORICAL_STANDARD_BUDGET.minorPayrollUSD,cashUSD:b.cashUSD,committedPayroll:input.minorCommittedPayroll[club]!,...(input.minorRosterMinimumReservations?.[club]?{rosterMinimumReservations:input.minorRosterMinimumReservations[club]}:{})}];
  }));
  result.session=openUSOffseasonMinorMarket(result.personnel,result.book,result.session,{targetLevels:input.targetLevels,calendars:input.calendars,budgets:minorBudgets});
  return {...result,needs:prepared.needs,decisions:prepared.decisions};
}
