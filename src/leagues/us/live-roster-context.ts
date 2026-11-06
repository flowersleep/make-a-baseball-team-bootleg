/** Read saved roster facts; never reuse historical automatic-consent decisions
 * as permission for a new live assignment. */
import type {USMarketContext} from './market-context';
import {playerYearService} from './service-ledger';
import type {USRosterTransactionContext} from './roster-transactions';
import {serviceTotal} from './service-history';
import {isPitcher} from '../../league/players';
import {addCalendarDays} from './calendar';
import {USRuleError} from './types';
import {usWaiverPriority,type USWaiverRecord} from './waiver-priority';
import type {USScore} from './season';
import {usSavedRule5Restriction,usSavedRule5ReturnNotice} from './rule5-restrictions';
import {usOptionActivity} from './option-activity';
import {usScheduledSeasonWindow} from './next-season-boundary';
type Winter=USMarketContext;
export function usWinterMajorWindow(s:Winter,year:number){
 const window=s.playing&&year===s.playing.year?{majorOpening:s.playing.season.registration.opening,majorClosing:s.playing.season.registration.closing}:year===s.year?{majorOpening:s.closingSeason.registration.opening,majorClosing:s.closingSeason.registration.closing}:usScheduledSeasonWindow(s,year);
 const {majorOpening,majorClosing}=window;
 return {majorOpening,majorClosing,voluntaryReportDate:addCalendarDays(majorOpening,-43)};
}
export function usLiveWinterRosterContext(s:Winter,id:string):USRosterTransactionContext {
 const p=s.personnel.players[id],c=s.personnel.careers[id],w=s.winter,year=Number(s.date.slice(0,4));if(!p||!c||!w)throw new USRuleError('roster');
 const rows=Object.values(s.records.administration).map(r=>r[id]).filter(r=>r&&r.year<=year),events=w.transactions.events.filter(e=>e.id===id),window=usWinterMajorWindow(s,year);
 const optionActivity=usOptionActivity(events,id,s.date,window.majorOpening,window.majorClosing);
 const preparation=s.setup.entry==='afterMinors'&&year===s.setup.foundingYear+1;
 const current=s.playing?playerYearService(s.playing.season.registration,id):null,service=current?[...c.service.filter(r=>r.year!==year),current.service]:c.service;
 const activeState=s.playing?{...s.playing,records:s.records,winter:undefined,season:{...s.playing.season,rosterTransactions:w.transactions}}:s;
 return {year,regularOpening:window.majorOpening,regularClosing:window.majorClosing,offseason:!s.playing||s.date<window.majorOpening||s.date>window.majorClosing,payrollObservedThrough:w.payroll.through,registrationObservedThrough:(s.playing?.season??s.closingSeason).registration.through,trainingReserveClubIds:preparation?s.setup.expansion.map(c=>c.id):[],twoWayQualifiedIds:s.closingSeason.twoWayQualified,rule5Restricted:usSavedRule5Restriction(activeState,id,s.date),rule5ReturnNoticeId:usSavedRule5ReturnNotice(activeState,id,s.date)?.id,
  facts:{role:isPitcher(p)?'pitcher':'position',injured:!!p.injuries?.some(i=>i.date<=s.date&&addCalendarDays(i.date,i.days)>=s.date),majorServiceDays:serviceTotal(service).total,optionYearsUsed:rows.filter(r=>r!.optionYearUsed&&(!current||r!.year!==year)).length+(current?.optionYearUsed?1:0),optionYearChargedThisSeason:current?.optionYearUsed??rows.some(r=>r!.year===year&&r!.optionYearUsed),fullProfessionalSeasons:c.professionalSeasons.length,...optionActivity,previousOutrights:s.records.administrativeDecisions.filter(d=>d.id===id&&d.kind==='unclaimedOutright').length+events.filter(e=>e.kind==='outright').length,superTwoLastSeason:!!s.records.annualBook.arbitration[id]?.some(r=>r.year===s.year&&r.superTwo)}};
}
export function usLiveWaiverPriority(s:Winter,waivingClub:string,playerId:string,claimsCloseOn:string){
 const records:Record<string,USWaiverRecord[]>=Object.fromEntries(s.clubs.map(c=>[c.id,[]]));
 const add=(year:number,scores:readonly USScore[])=>{
  const rows:Record<string,USWaiverRecord>={};
  for(const g of scores)if(g.level==='MLB')for(const [club,won] of [[g.home,g.hs>g.as],[g.away,g.as>g.hs]] as const){const row=rows[club]??={year,wins:0,losses:0};if(g.hs!==g.as)won?row.wins++:row.losses++}
  for(const [club,row] of Object.entries(rows))records[club]!.push(row);
 };
 for(const a of s.records.archives)add(a.year,a.regular);
 for(const a of s.records.completedSeasons??[])add(a.year,a.scores);
 if(s.playing)add(s.playing.year,s.playing.season.scores);
 const year=Number(claimsCloseOn.slice(0,4)),window=usWinterMajorWindow(s,year),firstMajor=s.setup.foundingYear+(s.setup.entry==='immediate'?1:2);
 const previousClaimsThisSpring=s.winter!.transactions.events.filter(e=>e.id===playerId&&e.kind==='claim'&&e.date>=window.voluntaryReportDate&&e.date<window.majorOpening&&e.toClub).map(e=>e.toClub!);
 return usWaiverPriority({clubs:s.clubs.map(c=>c.id),waivingClub,claimsCloseOn,...window,firstExpansionMajorOpening:`${firstMajor}${s.setup.calendars.MLB.opening.slice(4)}`,expansion:s.setup.expansion.map(c=>c.id) as [string,string],records,previousClaimsThisSpring:[...new Set(previousClaimsThisSpring)]});
}
