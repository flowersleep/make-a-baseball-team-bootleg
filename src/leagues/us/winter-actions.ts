/** Dates, user actions and work done by the worker share one winter coordinator. */
import type {USGameState} from './state';
import {prepareUSLiveWinter,chooseUSLiveQualifyingOffer,moveUSWinterClockBefore} from './live-winter';
import {advanceUSWinterRecruitment} from './winter-recruitment';
import {nextUSRecruitmentEvent} from './recruitment-calendar';
import {openUSLiveMarkets} from './live-market-opening';
import {advanceUSLiveMarketRound,answerUSLiveQODeadline,type USLiveMarketProgress} from './live-market-round';
import {openUSLiveExpansion} from './live-expansion';
import {usOffseasonMarketDate} from './offseason-session';
import {USRuleError} from './types';
import type {USRecruitmentAction} from './recruitment-actions';
import {settleUSLiveYear} from './live-year-settlement';
import {pendingUSMarketRosterJobs,settleUSLiveMarketWaivers,answerUSLiveWaiver,resolveUSUserClaimPlacement,canAdvanceUSMarketWhileOpeningWaivers} from './live-market-waivers';
import {protectUSRule5Major,fileUSRule5Minor} from './live-rule5-protection';
import {advanceUSLiveRule5,pickUSLiveRule5} from './live-rule5-selection';
import {nextUSRule5Club,passUSRule5} from './rule5-session';
import {prepareUSOpeningSession,approveUSOpeningRoster,reviseUSOpeningRoster,advanceUSOpeningAssignments,nextUSOpeningActionDate,usRevisableOpeningClubs} from './opening-roster-session';
import {openUSLiveNextSeason} from './live-season-opening';
import {usNextSeasonFirstGame} from './next-season-boundary';
import {usDailyMarketOpeningDate,openUSLiveDailyMarket} from './live-daily-market';
import {startUSLiveRule5Return,answerUSLiveRule5Return} from './live-rule5-return';
import {nextUSLiveRule5ReturnDate} from './live-rule5-return';
import type {MinorLevel} from './types';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export type USWinterAction={type:'winter';command:'rule5ReturnStart';id:string;level:MinorLevel}|{type:'winter';command:'rule5ReturnAnswer';noticeId:string;choice:'accept'|'reject';level:MinorLevel}|{type:'winter';command:'prepare'|'advance'|'prepareOpening'|'reviseOpening'|'openSeason'}|{type:'winter';command:'openingRoster';ids:string[]}|{type:'winter';command:'qo';id:string;choice:'offer'|'noOffer'}|{type:'winter';command:'waiverResponse';waiverId:string;choice:'claim'|'pass';major?:string[]}|{type:'winter';command:'claimPlacement';jobId:string;major:string[]}|{type:'winter';command:'rule5Major'|'rule5Pick';id:string}|{type:'winter';command:'rule5File';ids:string[]}|{type:'winter';command:'rule5Pass'};
export function nextUSWinterEvent(s:Winter):{date:string;kind:'recruitment'|'marketOpening'|'dailyMarketOpening'|'marketRound'|'qoResponse'|'expansion'|'yearSettlement'|'waivers'|'rule5Protection'|'rule5'|'openingReview'|'openingAssignments'}|null{
 const w=s.winter;if(!w)return null;
 const events:NonNullable<ReturnType<typeof nextUSWinterEvent>>[]=[],recruitment=s.recruitment?nextUSRecruitmentEvent(s.recruitment):null;
 if(recruitment)events.push({date:recruitment.date,kind:'recruitment'});
 const daily=usDailyMarketOpeningDate(s);if(daily)events.push({date:daily,kind:'dailyMarketOpening'});
 if(s.offseason.stage==='contracts')events.push({date:w.calendar.marketOpens,kind:'marketOpening'});
 else if(s.offseason.stage==='freeAgency'||pendingUSMarketRosterJobs(s).length){
  const jobs=pendingUSMarketRosterJobs(s);
  if(jobs.length)for(const j of jobs)events.push({date:j.stage==='waivers'?w.transactions.waivers[j.waiverId]!.claimsCloseAt.slice(0,10):j.stage==='rule5Hold'?w.rule5!.date:j.stage==='rule5Return'?nextUSLiveRule5ReturnDate(s,j):s.date,kind:'waivers'});
  if(s.offseason.stage==='freeAgency'&&(!jobs.length||canAdvanceUSMarketWhileOpeningWaivers(s)))events.push({date:usOffseasonMarketDate(s.offseason),kind:'marketRound'});
 }
 if(!w.events.some(e=>e.kind==='qoResponse'))events.push({date:w.qo.responseDeadline,kind:'qoResponse'});
 if(w.rule5){
  if(!w.events.some(e=>e.kind==='reserveList'))events.push({date:w.rule5.filedOn,kind:'rule5Protection'});
  else if(w.rule5.stage!=='complete')events.push({date:w.rule5.date,kind:'rule5'});
 }
 if(s.previousPhase==='foundingSeason'&&!s.records.expansionCompleted)events.push({date:`${s.year}-11-18`,kind:'expansion'});
 if(!w.events.some(e=>e.kind==='yearSettlement'))events.push({date:`${s.year+1}-01-01`,kind:'yearSettlement'});
 const opening=nextUSOpeningActionDate(s);if(opening)events.push({date:opening,kind:'openingAssignments'});
 if(usRevisableOpeningClubs(s).some(c=>c!==s.userClub))events.push({date:s.date,kind:'openingReview'});
 const priority={qoResponse:0,rule5Protection:1,expansion:2,rule5:3,waivers:4,recruitment:5,marketOpening:6,dailyMarketOpening:6,marketRound:7,yearSettlement:8,openingReview:8,openingAssignments:9};
 const firstGame=usNextSeasonFirstGame(s);
 return events.filter(e=>e.date<=firstGame).sort((a,b)=>a.date.localeCompare(b.date)||priority[a.kind]-priority[b.kind])[0]??null;
}
export function advanceUSWinterAction(source:Winter,action:USWinterAction|USRecruitmentAction,onMarketProgress?:(status:USLiveMarketProgress)=>void):USGameState {
 if(action.type==='recruitment')return advanceUSWinterRecruitment(source,action);
 if(action.command==='prepare')return prepareUSLiveWinter(source);
 if(action.command==='prepareOpening'||action.command==='openingRoster'||action.command==='reviseOpening'||action.command==='openSeason'){
  const s=moveUSWinterClockBefore(source,source.date);
  if(action.command==='prepareOpening')prepareUSOpeningSession(s);
  else if(action.command==='openingRoster')approveUSOpeningRoster(s,action.ids);
  else if(action.command==='reviseOpening')reviseUSOpeningRoster(s);
  else return openUSLiveNextSeason(s);
  return s;
 }
 if(action.command==='rule5ReturnStart'||action.command==='rule5ReturnAnswer'){const s=moveUSWinterClockBefore(source,source.date);if(action.command==='rule5ReturnStart'){if(s.personnel.contracts[action.id]?.clubId!==s.userClub)throw new USRuleError('roster');startUSLiveRule5Return(s,action.id,action.level);}else answerUSLiveRule5Return(s,action.noticeId,action.choice,action.level);return s;}
 if(action.command==='qo')return chooseUSLiveQualifyingOffer(source,action.id,action.choice);
 if(action.command==='waiverResponse'){const s=moveUSWinterClockBefore(source,source.date);answerUSLiveWaiver(s,action.waiverId,action.choice,action.major);return s;}
 if(action.command==='claimPlacement'){const s=moveUSWinterClockBefore(source,source.date);resolveUSUserClaimPlacement(s,action.jobId,action.major);return s;}
 if(['rule5Major','rule5File','rule5Pick','rule5Pass'].includes(action.command)){
  const s=moveUSWinterClockBefore(source,source.date),r=s.winter?.rule5;if(!r)throw new USRuleError('draftState');
  if(action.command==='rule5Major')protectUSRule5Major(s,s.userClub,action.id);
  else if(action.command==='rule5File')fileUSRule5Minor(s,s.userClub,action.ids);
  else {if(nextUSRule5Club(r)!==s.userClub)throw new USRuleError('draftState');if(action.command==='rule5Pick')pickUSLiveRule5(s,s.userClub,action.id);else passUSRule5(r,s.userClub);advanceUSLiveRule5(s);}
  return s;
 }
 const event=nextUSWinterEvent(source);if(!event||event.date<source.date)throw new USRuleError('calendar');
 // Arrive before the event first, allowing user offers on its actual date.
 if(event.date>source.date)return moveUSWinterClockBefore(source,event.date);
 if(event.kind==='recruitment'){
  const recruitment=nextUSRecruitmentEvent(source.recruitment!)!;
  return advanceUSWinterRecruitment(source,{type:'recruitment',sourceYear:recruitment.events[0]!.sourceYear,command:{kind:'advance'}});
 }
 if(event.kind==='marketOpening')return openUSLiveMarkets(source);
 if(event.kind==='dailyMarketOpening'){const s=moveUSWinterClockBefore(source,source.date);openUSLiveDailyMarket(s);return s;}
 if(event.kind==='marketRound')return advanceUSLiveMarketRound(source,onMarketProgress);
 if(event.kind==='qoResponse')return answerUSLiveQODeadline(source);
 if(event.kind==='expansion')return openUSLiveExpansion(source);
 if(event.kind==='waivers'){const s=moveUSWinterClockBefore(source,source.date);settleUSLiveMarketWaivers(s);return s;}
 if(event.kind==='rule5Protection'){
  const s=moveUSWinterClockBefore(source,source.date),r=s.winter!.rule5!;
  if(Object.keys(r.protections).some(c=>!r.filed.includes(c)))throw new USRuleError('draftProtection');
  s.winter!.events.push({date:s.date,kind:'reserveList'});return s;
 }
 if(event.kind==='rule5'){const s=moveUSWinterClockBefore(source,source.date);advanceUSLiveRule5(s);return s;}
 if(event.kind==='openingAssignments'){const s=moveUSWinterClockBefore(source,source.date);advanceUSOpeningAssignments(s);return s;}
 if(event.kind==='openingReview'){const s=moveUSWinterClockBefore(source,source.date);reviseUSOpeningRoster(s,usRevisableOpeningClubs(s).filter(c=>c!==s.userClub));return s;}
 return settleUSLiveYear(source);
}
