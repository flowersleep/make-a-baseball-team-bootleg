/** Interactive winter clock. Observed payroll, direct QO choices and market
 * budgets are saved with the same state; no historicalF1 decisions are reused. */
import type {USGameState} from './state';
import {validateUSClaimReviews} from './waiver-claim-check';
import {observeUSWinterRule5TrialBefore} from './live-rule5-trial';
import {copyUSLiveState} from './live-copy';
import {createUSWinterCalendar,usQOWindow,checkUSWinterCalendar,type USWinterCalendar} from './winter-calendar';
import {createUSWinterPayroll,observeUSWinterPayrollBefore,validateUSWinterPayroll,type USWinterPayroll} from './winter-payroll';
import {pendingUSOffseasonDecisions} from './offseason-session';
import {createUSQOSession,chooseUSQO,chooseUSCPUQualifyingOffers,validateUSQOSession,type USQOSession} from './qualifying-offers';
import {recordUSCareerOwnership,usQOFactsFromCareerBatch,recordUSCareerQualifyingOffers} from './career-transactions';
import {remainingUSPayrollReservation} from './payroll-reservations';
import {usCashBalance} from './cash-ledger';
import type {USFAClubBudget} from './free-agency';
import {usClubFinance} from './scenario-finance';
import {US_LEVELS,type USOrganization} from './player-supply';
import {USRuleError} from './types';
import {addCalendarDays} from './calendar';
import type {USQOContractReceipt} from './qo-contracts';
import {emptyUSRosterTransactionBook,validateUSRosterTransactionBook,type USRosterTransactionBook} from './roster-transactions';
import {nextUSRecruitmentEvent} from './recruitment-calendar';
import {validateUSRule5Session} from './rule5-session';
import {validateUSOpeningSession} from './opening-roster-session';
import {usNextSeasonFirstGame} from './next-season-boundary';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export interface USLiveWinter {
 version:1;calendar:USWinterCalendar;payroll:USWinterPayroll;qo:USQOSession;
 budgets:Record<string,USFAClubBudget>;organizations:Record<string,USOrganization>;
 qoContracts:USQOContractReceipt[];transactions:USRosterTransactionBook;
 foundingTraining?:import('./founding-training').USFoundingTraining;
 marketBlocks?:{id:string;clubId:string;reason:string}[];
 rosterJobs?:Record<string,import('./live-market-waivers').USMarketRosterJob>;
 rule5?:import('./rule5-session').USRule5Session;
 marketEntries?:import('./live-market-entrants').USLiveMarketEntry[];
 opening?:import('./opening-roster-session').USOpeningSession;
 completedMarket?:{completedOn:string;session:import('./offseason-session').USOffseasonSession};
 events:{date:string;kind:'qoOpening'|'marketOpening'|'marketRound'|'qoResponse'|'reserveList'|'recruitment'|'yearSettlement';round?:number}[];
}
export function validateUSLiveWinter(s:Winter):void {
 const w=s.winter;if(!w)return;
 if(w.version!==1||!checkUSWinterCalendar(w.calendar)||w.calendar.completedYear!==s.year||w.calendar.worldSeriesEndedOn!==s.closingSeason.postseason?.scores.at(-1)?.date||w.qo.seed!==s.seed||w.qo.completedYear!==s.year||w.qo.clockDate>s.date||w.payroll.through!==addCalendarDays(s.date,-1))throw new USRuleError('calendar');
 validateUSWinterPayroll(w.payroll);validateUSQOSession(w.qo);validateUSRosterTransactionBook(w.transactions);
 validateUSOpeningSession(s);
 if(w.rule5){validateUSRule5Session(w.rule5);if(w.rule5.year!==s.year||w.rule5.filedOn>s.date)throw new USRuleError('calendar');}
 if(w.marketEntries){
  if(new Set(w.marketEntries.map(e=>e.releaseId)).size!==w.marketEntries.length)throw new USRuleError('contract');
  for(const e of w.marketEntries){const release=w.transactions.releasedObligations.find(r=>r.id===e.releaseId);if(!release||release.playerId!==e.id||e.date<release.date||e.date>s.date||!['major','minor'].includes(e.kind)||!Number.isSafeInteger(e.round)||e.round<0||e.previousTalk&&e.previousTalk.id!==e.id)throw new USRuleError('contract');}
 }
 for(const t of Object.values(s.offseason.market?.talks??{}))if(t.postContractRelease&&!w.marketEntries?.some(e=>e.id===t.id&&e.kind==='major'&&e.releaseId===t.postContractRelease))throw new USRuleError('contract');
 for(const [id,j] of Object.entries(w.rosterJobs??{})){
  const notice=w.transactions.waivers[j.waiverId];
  const rn=w.transactions.rule5Returns?.[j.returnNoticeId??''];if(j.stage==='rule5Return'&&!rn||j.returnNoticeId&&(!rn||rn.playerId!==j.outgoingId||rn.waiverId!==j.waiverId))throw new USRuleError('roster');
  if(j.id!==id||!notice||notice.playerId!==j.outgoingId||notice.clubId!==j.clubId||!s.personnel.players[j.incomingId]||!['waivers','complete','refused','assignmentConsent','rule5Hold','claimAssignment','rule5Return'].includes(j.stage)||j.acceptedOn>s.date||j.completedOn!==undefined&&(j.completedOn>s.date||j.completedOn<j.acceptedOn)||j.stage==='complete'&&!j.completedOn||j.origin!=='opening'&&j.origin!=='rule5Return'&&!w.transactions.events.some(e=>e.requestId===id&&e.kind==='designate'&&e.id===j.outgoingId)||j.origin==='opening'&&(!w.opening||!j.plannedActive||j.plannedActive.length!==26)||j.stage==='claimAssignment'&&!notice.resolved?.winner)throw new USRuleError('roster');
 }
 validateUSClaimReviews(w.transactions,w.rosterJobs??{},new Set(Object.keys(s.personnel.players)),s.date);
 const window=usQOWindow(w.calendar);if(w.qo.opens!==window.opens||w.qo.offerDeadline!==window.offerDeadline||w.qo.responseDeadline!==window.responseDeadline||w.qo.nextDraftDate!==window.nextDraftDate)throw new USRuleError('calendar');
 for(const club of s.clubs){const b=w.budgets[club.id],org=w.organizations[club.id];if(!b||!org||![b.cashUSD,b.payrollLimitUSD,...Object.values(b.committedPayroll)].every(n=>Number.isSafeInteger(n)&&n>=0))throw new USRuleError('contract');const ids=US_LEVELS.flatMap(l=>org[l]);if(new Set(ids).size!==ids.length||ids.some(id=>!s.personnel.rights[club.id]!.includes(id)))throw new USRuleError('roster')}
 if(Object.keys(w.budgets).length!==s.clubs.length||Object.keys(w.organizations).length!==s.clubs.length||!w.events.length||w.events[0]?.kind!=='qoOpening'||w.events[0].date!==window.opens||w.events.some((e,i)=>e.date>s.date||i>0&&e.date<w.events[i-1]!.date))throw new USRuleError('calendar');
}
/** Price only actually reviewed contracts. User choices are never replaced by
 * a CPU non-tender policy while constructing these forward budget reservations. */
export function reviewedUSWinterBudgets(s:Winter):Record<string,USFAClubBudget>{
 if(!s.records.budget||pendingUSOffseasonDecisions(s.offseason).length)throw new USRuleError('contract');
 const year=s.year+1;
 return Object.fromEntries(s.clubs.map(c=>{
  const committedPayroll:Record<string,number>={},selected:Record<string,number>={};
  for(const plan of s.offseason.plans.filter(p=>p.clubId===c.id)){
   const d=s.offseason.decisions[plan.id]!;if(d.action==='freeAgency'||d.action==='nonTender')continue;
   const contract=d.action==='renew'?d.contract:s.personnel.contracts[plan.id]!;
   if(contract.kind!=='major')continue;
   for(const row of contract.salaries.filter(r=>r.year>=year)){
    committedPayroll[row.year]=(committedPayroll[row.year]??0)+row.majorUSD;
    if(s.personnel.reserve40[c.id]!.includes(plan.id))selected[row.year]=(selected[row.year]??0)+1;
   }
  }
  const rosterMinimumReservations=Object.fromEntries(Array.from({length:Math.max(4,...Object.keys(committedPayroll).map(y=>Number(y)-year+1))},(_,i)=>[year+i,Array.from({length:Math.max(0,26-(selected[year+i]??0))},()=>780000)]));
  return [c.id,{cashUSD:Math.max(0,usCashBalance(s.records.budget!.cash,c.id)),payrollLimitUSD:usClubFinance(s,c.id).payrollBudget,committedPayroll,rosterMinimumReservations}];
 }));
}
export function prepareUSLiveWinter(source:Winter):Winter {
 if(source.winter||source.offseason.stage!=='contracts'||pendingUSOffseasonDecisions(source.offseason).length||!source.records.budget)throw new USRuleError('contract');
 const s=copyUSLiveState(source),post=s.closingSeason.postseason!,ended=post.scores.at(-1)?.date,a=s.closingSeason.liveAdministration!;
 if(!ended||!post.champion||!a?.through)throw new USRuleError('calendar');
 const calendar=createUSWinterCalendar(s.year,{kind:'observed',worldSeriesEndedOn:ended}),window=usQOWindow(calendar),budgets=reviewedUSWinterBudgets(s);
 if(window.opens<=s.date)throw new USRuleError('calendar');
 const payroll=observeUSWinterPayrollBefore(createUSWinterPayroll(a.payroll),{transactionDate:window.opens,personnel:s.personnel,entries:s.records.entries,organizations:s.closingSeason.organizations,placements:s.placements,trainingReserve:s.closingSeason.trainingReserve,rosterTransactions:s.closingSeason.rosterTransactions});
 s.records.budget!.ownership=recordUSCareerOwnership(s.records.budget!.ownership,s.personnel,s.records.entries,addCalendarDays(window.opens,-1));
 const plans=s.offseason.plans.filter(p=>p.status==='majorFreeAgent');
 const facts=usQOFactsFromCareerBatch(s.records.budget!.ownership,Object.fromEntries(plans.map(p=>[p.id,{clubId:p.clubId,sixYearFreeAgent:true,seasonOpening:s.closingSeason.registration.opening,seasonClosing:s.closingSeason.registration.closing,through:addCalendarDays(window.opens,-1)}])));
 let qo=createUSQOSession({seed:s.seed,completedYear:s.year,...window,players:plans.map(p=>({player:s.personnel.players[p.id]!,clubId:p.clubId,facts:facts[p.id]!}))});
 for(const club of s.clubs)if(club.id!==s.userClub){const b=budgets[club.id]!;qo=chooseUSCPUQualifyingOffers(qo,club.id,window.opens,{payrollLimitUSD:b.payrollLimitUSD,committedUSD:b.committedPayroll[s.year+1]??0,minimumRosterReservationUSD:remainingUSPayrollReservation(b.rosterMinimumReservations,s.year+1)})}
 // Empty assignments are explicit for founding organizations; their signed
 // prospects retain their Rookie placement and F-camp payroll separately.
 const organizations=Object.fromEntries(s.clubs.map(c=>[c.id,Object.fromEntries(US_LEVELS.map(l=>[l,(s.closingSeason.organizations[c.id]?.[l]??[]).filter(id=>s.personnel.rights[c.id]!.includes(id))]))])) as Record<string,USOrganization>;
 s.date=window.opens;s.winter={version:1,calendar,payroll,qo,budgets,organizations,qoContracts:[],transactions:structuredClone(s.closingSeason.rosterTransactions??emptyUSRosterTransactionBook()),...(s.closingSeason.foundingTraining?{foundingTraining:structuredClone(s.closingSeason.foundingTraining)}:{}),events:[{date:s.date,kind:'qoOpening'}]};
 // CBA XX(B): eligibility and QO facts were captured while the expiring UPC
 // still existed. Ownership ends at WS+1; other clubs' bids wait until WS+6.
 s.offseason.earlyReleased={};
 for(const plan of plans){
  const id=plan.id,club=plan.clubId,c=s.personnel.contracts[id]!;
  s.offseason.earlyReleased[id]=structuredClone(c);
  s.personnel.rights[club]=s.personnel.rights[club]!.filter(p=>p!==id);
  s.personnel.reserve40[club]=s.personnel.reserve40[club]!.filter(p=>p!==id);
  delete s.personnel.contracts[id];s.personnel.players[id]!.status='freeAgent';s.personnel.players[id]!.teamId=null;s.personnel.players[id]!.contract=null;
  for(const l of US_LEVELS)organizations[club]![l]=organizations[club]![l].filter(p=>p!==id);
 }
 if(s.winter.foundingTraining)for(const [club,ids] of Object.entries(s.winter.foundingTraining.rosters))s.winter.foundingTraining.rosters[club]=ids.filter(id=>s.personnel.rights[club]!.includes(id));
 s.records.budget!.ownership=recordUSCareerOwnership(s.records.budget!.ownership,s.personnel,s.records.entries,s.date);
 s.records.budget!.ownership=recordUSCareerQualifyingOffers(s.records.budget!.ownership,qo);
 return s;
}
/** A saved recruitment event cannot be jumped over to reach the next FA round. */
export function moveUSWinterClockBefore(source:Winter,date:string):Winter {
 if(!source.winter||date<source.date)throw new USRuleError('calendar');
 if(Number(date.slice(0,4))>source.year&&date>usNextSeasonFirstGame(source))throw new USRuleError('calendar');
 const recruitment=source.recruitment?nextUSRecruitmentEvent(source.recruitment):null;
 if(recruitment&&recruitment.date<date)throw new USRuleError('calendar');
 const s=copyUSLiveState(source),w=s.winter!;
 observeUSWinterRule5TrialBefore(s,date);
 w.payroll=observeUSWinterPayrollBefore(w.payroll,{transactionDate:date,personnel:s.personnel,entries:s.records.entries,organizations:w.organizations,placements:s.placements,trainingReserve:s.closingSeason.trainingReserve,rosterTransactions:w.transactions});
 s.date=date;s.records.budget!.ownership=recordUSCareerOwnership(s.records.budget!.ownership,s.personnel,s.records.entries,date);return s;
}
export function chooseUSLiveQualifyingOffer(source:Winter,id:string,kind:'offer'|'noOffer'):Winter{
 if(!source.winter||source.winter.qo.players[id]?.clubId!==source.userClub||source.offseason.stage!=='contracts')throw new USRuleError('contract');
 const s=copyUSLiveState(source),w=s.winter!,b=w.budgets[s.userClub]!;
 w.qo=chooseUSQO(w.qo,id,kind,s.date,'user',{payrollLimitUSD:b.payrollLimitUSD,committedUSD:b.committedPayroll[s.year+1]??0,minimumRosterReservationUSD:remainingUSPayrollReservation(b.rosterMinimumReservations,s.year+1)});
 s.records.budget!.ownership=recordUSCareerQualifyingOffers(s.records.budget!.ownership,w.qo);return s;
}
