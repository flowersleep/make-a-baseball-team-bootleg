/** Founding-year L2 entry: preserve generated personnel and start new-club cash
 * only at the actual playable date. Historical international penalties create
 * allocation evidence, never retroactive players, bonuses or club cash. */
import type {USGameState} from './state';
import {buildUSFoundingDraftOrder} from './founding-draft-order';
import {allocateUSInternationalPools,type USInternationalAllocation} from './international-pools';
import {usInitialCompetitiveBalanceRound} from './club-classification';
import {createUSRecruitmentYear} from './recruitment-factory';
import {createUSFoundingTraining} from './founding-training';
import {usClubFinance} from './scenario-finance';
import {validISODate} from './calendar';
import {USRuleError} from './types';
import {validateUSCashLedger} from './cash-ledger';
export function prepareUSFoundingRecruitment(state:Extract<USGameState,{phase:'foundingSeason'}>,date:string):void {
 const records=state.records,budget=records?.budget,year=state.year,expansion=state.setup.expansion.map(c=>c.id);
 if(!records||!budget||state.recruitment||!validISODate(date)||date<`${year}-01-15`||date>=`${year}-07-11`)throw new USRuleError('calendar');
 const order=buildUSFoundingDraftOrder({seed:state.seed,year,priorityClubs:[state.userClub,expansion.find(id=>id!==state.userClub)!],records});
 const signings=budget.winters.flatMap(w=>w.qo.signings),firstYear=Math.min(...budget.winters.map(w=>w.year))+1,allocations:USInternationalAllocation[]=[];
 let carry:Record<string,number>={};
 for(let period=firstYear;period<=year;period++){
  const clubs=state.clubs.filter(c=>period===year||!expansion.includes(c.id)).map(c=>{
   const initial=usInitialCompetitiveBalanceRound(c.id,expansion),yearsBefore=year-period;
   const current=initial&&yearsBefore%2!==0?(initial==='A'?'B' as const:'A' as const):initial;
   return {id:c.id,previousCB:current?(current==='A'?'B' as const:'A' as const):null,firstYear:period===year&&expansion.includes(c.id)};
  });
  const allocation=allocateUSInternationalPools({year:period,clubs,signings,priorCarry:carry});allocations.push(allocation);carry=Object.fromEntries(Object.entries(allocation.clubs).map(([c,r])=>[c,r.carryUSD]));
 }
 const allocation=allocations.at(-1)!;
 for(const club of expansion){
  if(budget.cash.opening[club]||state.personnel.rights[club]?.length)throw new USRuleError('contract');
  const profile=usClubFinance(state,club);
  budget.cash.opening[club]={date,usd:profile.cash,receiptId:`${state.seed}:founding-capital:${club}:${date}`,basis:'approvedInitialCapital'};
 }
 validateUSCashLedger(budget.cash);
 const prepared=createUSRecruitmentYear({seed:state.seed,order,internationalOpenedOn:date,activeFrom:Object.fromEntries(state.clubs.map(c=>[c.id,expansion.includes(c.id)?date:`${year}-01-15`])),pools:Object.fromEntries(Object.entries(allocation.clubs).map(([c,r])=>[c,r.pool]))});
 records.internationalAllocations=allocations;
 state.recruitment={version:1,years:{[year]:prepared.year}};state.date=date;state.season.foundingTraining=createUSFoundingTraining(state.setup);
}
