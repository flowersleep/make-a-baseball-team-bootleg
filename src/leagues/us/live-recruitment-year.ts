/** Annual recruitment starts on its own calendar, including during an open FA
 * winter. International allocations use actual QO receipts, never forecasts. */
import type {USGameState,USPlayingState} from './state';
import type {USRecruitmentYear} from './recruitment-calendar';
import type {USQOSigningReceipt} from './qualifying-offers';
import {allocateUSInternationalPools} from './international-pools';
import {usInitialCompetitiveBalanceRound} from './club-classification';
import {createUSInternationalRecruitmentYear} from './recruitment-stages';
import {USRuleError} from './types';
export function usSavedQOSignings(s:Pick<USGameState,'records'|'winter'>):USQOSigningReceipt[]{
 const sessions=[...(s.records?.budget?.winters.map(w=>w.qo)??[]),...(s.records?.winterQO??[]),...(s.winter?[s.winter.qo]:[])];
 const byYear=new Map(sessions.map(q=>[q.completedYear,q]));
 return [...byYear.values()].sort((a,b)=>a.completedYear-b.completedYear).flatMap(q=>q.signings);
}
export function createUSEmptyRecruitmentYear(year:number):USRecruitmentYear {
 if(!Number.isSafeInteger(year)||year<1900||year>9998)throw new USRuleError('calendar');
 return {year,draftDates:[`${year}-07-11`,`${year}-07-12`],internationalWindow:{opens:`${year}-01-15`,closes:`${year}-12-15`},acknowledged:[]};
}
export function usCompetitiveBalanceRound(s:Pick<USGameState,'setup'>,club:string,year:number):'A'|'B'|null {
 const initial=usInitialCompetitiveBalanceRound(club,s.setup.expansion.map(c=>c.id));
 return initial&&(year-s.setup.foundingYear)%2!==0?(initial==='A'?'B':'A'):initial;
}
export function openUSLiveInternationalYear(s:USPlayingState,year:number):void {
 const existing=s.recruitment?.years[year],previous=s.records?.internationalAllocations?.at(-1);
 if(s.date!==`${year}-01-15`||!existing||existing.international||!previous||previous.year!==year-1||existing.draft)throw new USRuleError('calendar');
 const allocation=allocateUSInternationalPools({year,clubs:s.clubs.map(c=>({id:c.id,previousCB:usCompetitiveBalanceRound(s,c.id,year-1),firstYear:false})),signings:usSavedQOSignings(s),priorCarry:Object.fromEntries(Object.entries(previous.clubs).map(([id,r])=>[id,r.carryUSD]))});
 const next=createUSInternationalRecruitmentYear({seed:s.seed,year,activeFrom:Object.fromEntries(s.clubs.map(c=>[c.id,s.date!])),pools:Object.fromEntries(Object.entries(allocation.clubs).map(([id,r])=>[id,r.pool]))});
 s.records!.internationalAllocations=[...s.records!.internationalAllocations!,allocation];s.recruitment!.years[year]=next;
}
