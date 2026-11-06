/** C1 proposals are reviewable decisions, never automatic same-club FA renewals. */
import {proposeUSControlledRenewal,type USAnnualContractDecision,type USAnnualContractPlan} from './annual-contracts';
import {chooseUSOffseasonContract} from './offseason-session';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {MINOR_LEVELS,USRuleError} from './types';
import type {USGameState} from './state';
import {prepareUSHistoricalBudgetContracts} from './historical-budget-contracts';
import {createUSWinterCalendar} from './winter-calendar';
import {usKnownNoSalaryYearMap} from './career-transactions';
import {usCashBalance} from './cash-ledger';
import {usClubFinance} from './scenario-finance';

type Winter=Extract<USGameState,{phase:'offseason'}>;
export function suggestedUSContractDecision(state:Winter,plan:USAnnualContractPlan):USAnnualContractDecision {
 if(plan.needs.length)throw new USRuleError('contract');
 if(plan.status==='signed')return {id:plan.id,action:'keep'};
 if(plan.status==='majorFreeAgent'||plan.status==='minorFreeAgent')return {id:plan.id,action:'freeAgency'};
 const c=state.personnel.contracts[plan.id];if(!c)throw new USRuleError('contract');
 if(plan.status==='minorControlled'){
  const level=state.placements[plan.id];if(!MINOR_LEVELS.includes(level as never))throw new USRuleError('roster');
  return {id:plan.id,action:'continueMinor',salary:{year:plan.year,majorUSD:MAJOR_MINIMUM_USD_2026,minorWeeklyUSD:Math.max(MINOR_WEEKLY_USD_2026[level as keyof typeof MINOR_WEEKLY_USD_2026],c.salaries.at(-1)!.minorWeeklyUSD)}};
 }
 const rows=state.records.annualBook.compensation[plan.id],prior=rows?.find(r=>r.year===state.year),two=rows?.find(r=>r.year===state.year-1);
 if(!prior||prior.provisional||two?.provisional||!two&&state.personnel.players[plan.id]!.proSince<state.year)throw new USRuleError('contract');
 const salaryCut={previousMajorUSD:prior.majorUSD,twoYearsPriorMajorUSD:two?.majorUSD??null,previousMinorUSD:prior.minorAnnualUSD};
 return {id:plan.id,action:'renew',salaryCut,contract:proposeUSControlledRenewal(state.personnel,plan,salaryCut,{signingBonusUSD:0,noTrade:false,waivedExpansionProtection:c.waivedExpansionProtection})};
}
export function reviewUSContract(source:Winter,id:string,choice:'suggested'|'nonTender'):Winter {
 if(source.winter)throw new USRuleError('contract');
 const plan=source.offseason.plans.find(p=>p.id===id);if(!plan||plan.clubId!==source.userClub)throw new USRuleError('contract');
 if(choice==='nonTender'&&!['preArbitration','arbitration'].includes(plan.status))throw new USRuleError('contract');
 const decision:USAnnualContractDecision=choice==='nonTender'?{id,action:'nonTender'}:suggestedUSContractDecision(source,plan);
 return {...source,offseason:chooseUSOffseasonContract(source.offseason,decision)};
}
/** Batch proposal staging is atomic and can still be changed before market opening. */
export function reviewAllUSContracts(source:Winter):Winter {
 if(source.winter||source.offseason.stage!=='contracts')throw new USRuleError('contract');
 const budget=source.records.budget,post=source.closingSeason.postseason;
 if(!budget||!post?.champion)throw new USRuleError('contract');
 const ended=post.scores.at(-1)?.date;if(!ended)throw new USRuleError('calendar');
 const calendar=createUSWinterCalendar(source.year,{kind:'observed',worldSeriesEndedOn:ended});
 const weekly=Object.fromEntries(Object.entries(source.placements).map(([id,l])=>[id,MINOR_WEEKLY_USD_2026[l==='MLB'||l==='Reserve'?'AAA':l]]));
 const prepared=prepareUSHistoricalBudgetContracts(source.personnel,source.records.annualBook,source.year,{
  seed:source.seed,openingDate:calendar.marketOpens,compensationBasis:'recordedBook',
  cashByClub:Object.fromEntries(source.clubs.map(c=>[c.id,Math.max(0,usCashBalance(budget.cash,c.id))])),minorWeeklyById:weekly,
  noApplicableSalaryYears:usKnownNoSalaryYearMap(budget.ownership,source.personnel.contracts,[source.year-1]),
  majorRosterTarget:Object.fromEntries(source.clubs.map(c=>[c.id,26])),
  payrollLimitsByClub:Object.fromEntries(source.clubs.map(c=>[c.id,usClubFinance(source,c.id).payrollBudget])),
 });
 const decisions={...source.offseason.decisions};
 // User choices remain reviewable; only the CPU uses the adopted budget tender policy.
 for(const plan of source.offseason.plans)if(!decisions[plan.id])decisions[plan.id]=plan.clubId===source.userClub?suggestedUSContractDecision(source,plan):prepared.session.decisions[plan.id]!;
 return {...source,offseason:{...source.offseason,decisions}};
}
