/** Atomic live-season close. History-only same-club renewal, waiver outcomes or consent
 * assumptions are deliberately absent: the following offseason keeps real user choices. */
import type {Coaching} from '../../league/offseason';
import type {PostRecord} from '../../model/types';
import {finalizeUSCareerYear,type USCareerYearFacts,type USCareerYearRecords} from './annual-career';
import {creditUSMinorContractTerms,validateUSAnnualContractBook,type USAnnualContractBook} from './annual-contracts';
import {archiveUSAnnualResults,type USAnnualResults} from './annual-results';
import {developUSWinter,sourceUSGrowthScale,type USWinterPlayerFacts} from './historical-development';
import {beginUSOffseason,type USOffseasonSession} from './offseason-session';
import {validatePersonnel,type USPersonnel} from './personnel';
import type {USPayrollReceipt} from './payroll-ledger';
import type {USSeason} from './season';
import {MINOR_LEVELS,USRuleError} from './types';
import {closeUSSeasonAwards,type USSeasonAwards} from './award-career';
import {closeUSProspectSeason,type USPPIBook} from './prospect-career';

export interface USLiveWinterFacts {
  lostDays:number;
  /** Observed third-squad/reserve training only. T0-paid offseason days are not these days. */
  thirdSquadDays:number;
  coaching?:Coaching;slower?:number;
}
export interface USLiveSeasonCloseInput {
  season:USSeason;personnel:USPersonnel;book:USAnnualContractBook;
  careerFacts:Record<string,USCareerYearFacts>;
  winterFacts:Record<string,USLiveWinterFacts>;
  /** Optional independent accounting evidence. Absence is returned as pending, never zero. */
  payroll?:USPayrollReceipt;
  economySettled?:{year:number;clubIds:string[];receiptId:string};
  priorAdministration?:Record<number,USCareerYearRecords>;
  prospects?:USPPIBook;
  ownership?:import('./career-transactions').USCareerTransactions;
}
export interface USLiveSeasonCloseResult {
  personnel:USPersonnel;book:USAnnualContractBook;annualResults:USAnnualResults;
  careerRecords:USCareerYearRecords;retired:string[];offseasonSession:USOffseasonSession;
  financialPending:('payroll'|'payrollIncomplete'|'economy')[];
  awards?:USSeasonAwards;
  prospects?:USPPIBook;
}
export function closeUSLiveSeason(input:USLiveSeasonCloseInput):USLiveSeasonCloseResult {
  const {season,personnel,book}=input,year=season.year;
  validatePersonnel(personnel);validateUSAnnualContractBook(book);
  const played=new Set(season.scores.map(g=>g.id));
  if(book.closedSeasons?.includes(year)||season.next!==season.schedule.length||season.scores.length!==season.schedule.length||played.size!==season.scores.length||season.schedule.some(g=>!played.has(g.id))||!season.postseason?.champion)throw new USRuleError('calendar');
  if(season.clubs.length===30){
    if(!season.historicalMinorPostseason?.completed)throw new USRuleError('calendar');
  }else for(const level of MINOR_LEVELS)if(season.schedule.some(g=>g.level===level)&&!season.minorPostseasons?.[level]?.champion)throw new USRuleError('calendar');
  // Day facts and the original engine's recorded lines must describe the same season.
  const closed=finalizeUSCareerYear(personnel,season.registration,input.careerFacts);
  let nextBook=creditUSMinorContractTerms(book,closed.records);
  const archived=archiveUSAnnualResults(closed.personnel,year,season.lines,closed.records);
  const awards=input.priorAdministration?closeUSSeasonAwards(season,archived.personnel,input.priorAdministration,archived.archive):undefined;
  let prospects:USPPIBook|undefined;
  if(input.prospects){
    if(!awards)throw new USRuleError('contract');
    const result=closeUSProspectSeason({season,personnel:archived.personnel,annualBook:nextBook,book:input.prospects,ownership:input.ownership,awards,results:archived.archive});
    archived.personnel=result.personnel;prospects=result.book;
  }
  for(const [id,line] of Object.entries(season.postseason.lines)){
    const p=archived.personnel.players[id];if(!p)throw new USRuleError('roster');
    if(!line.bat&&!line.pit)continue;
    const row:PostRecord={year,teamId:line.teamId,bat:structuredClone(line.bat),pit:structuredClone(line.pit)},old=p.post?.filter(r=>r.year===year)??[];
    if(old.length>1||old.length===1&&JSON.stringify(old[0])!==JSON.stringify(row))throw new USRuleError('contract');
    if(!old.length)(p.post??=[]).push(row);
  }
  const growth:Record<string,USWinterPlayerFacts>={};
  for(const p of Object.values(archived.personnel.players))if((p.status==='active'||p.status==='freeAgent')&&p.proSince<=year){
    const f=input.winterFacts[p.id];if(!f||!Number.isSafeInteger(f.lostDays)||f.lostDays<0||!Number.isSafeInteger(f.thirdSquadDays)||f.thirdSquadDays<0||f.thirdSquadDays>366)throw new USRuleError('roster');
    growth[p.id]={lostDays:f.lostDays,growthScale:sourceUSGrowthScale(p,year,season.lines,f.thirdSquadDays),...(f.coaching?{coaching:f.coaching}:{}),...(f.slower!==undefined?{slower:f.slower}:{})};
  }
  const winter=developUSWinter(season.seed,year,archived.personnel.players,growth,true),next={...archived.personnel,players:winter.players},retired=new Set(winter.retired);
  for(const club of Object.keys(next.rights)){
    next.rights[club]=next.rights[club]!.filter(id=>!retired.has(id));
    next.reserve40[club]=next.reserve40[club]!.filter(id=>!retired.has(id));
  }
  for(const id of retired){delete next.contracts[id];delete nextBook.minorTerms[id];}
  validatePersonnel(next);
  const offseasonSession=beginUSOffseason(next,nextBook,year);
  (nextBook.closedSeasons??=[]).push(year);nextBook.closedSeasons.sort((a,b)=>a-b);validateUSAnnualContractBook(nextBook);
  const financialPending:USLiveSeasonCloseResult['financialPending']=[];
  if(!input.payroll)financialPending.push('payroll');else{
    if(input.payroll.year!==year)throw new USRuleError('contract');
    if(!input.payroll.complete)financialPending.push('payrollIncomplete');
  }
  if(!input.economySettled)financialPending.push('economy');
  else if(input.economySettled.year!==year||!input.economySettled.receiptId||new Set(input.economySettled.clubIds).size!==input.economySettled.clubIds.length||Object.keys(personnel.rights).some(id=>!input.economySettled!.clubIds.includes(id)))throw new USRuleError('contract');
  return {personnel:next,book:nextBook,annualResults:archived.archive,careerRecords:closed.records,retired:winter.retired,offseasonSession,financialPending,...(awards?{awards}:{}),...(prospects?{prospects}:{})};
}
