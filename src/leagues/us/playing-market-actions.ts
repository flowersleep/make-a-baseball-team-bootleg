/** Daily FA and the playing calendar share one observed roster/payroll clock. */
import {usSeasonView,usSeasonData,type USPlayingState} from './state';
import {copyUSLiveState} from './live-copy';
import {nextUSSeasonDate} from './season-calendar';
import {nextUSRecruitmentEvent} from './recruitment-calendar';
import {advanceUSLiveSeasonAdministration} from './live-season-administration';
import {advanceUSRegistration} from './season';
import {addCalendarDays} from './calendar';
import {usPlayingMarketView,commitUSPlayingMarketView} from './in-season-market';
import {processUSLiveMarketRound,type USLiveMarketProgress} from './live-market-round';
import {approveUSArrivalContract,withdrawUSArrivalOffer} from './live-arrival-market';
import {advanceUSArrivalNotices} from './arrival-notices';
import {startUSArrivalWaivers} from './arrival-waivers';
import {settleUSLiveMarketWaivers,answerUSLiveWaiver,resolveUSUserClaimPlacement} from './live-market-waivers';
import {submitUSOffseasonMajorOffer,submitUSOffseasonMinorOffer} from './offseason-session';
import type {USFAOffer} from './free-agency';
import type {USMinorFAOffer} from './minor-free-agency';
import {nextUSPlayingMarketEvent} from './playing-market-calendar';
import {USRuleError} from './types';
import {prepareUSSeptemberTransition,selectUSSeptemberPlayerInPlace} from './september-selection';
import {startUSLiveRule5Return,answerUSLiveRule5Return} from './live-rule5-return';
import type {MinorLevel} from './types';

export type USPlayingMarketAction={type:'playingMarket';command:
 |{kind:'advance'}|{kind:'approve';reviewId:string;major:string[]}|{kind:'withdraw';reviewId:string}
 |{kind:'majorOffer';id:string;offer:USFAOffer}|{kind:'minorOffer';id:string;offer:USMinorFAOffer}
 |{kind:'claimPlacement';jobId:string;major:string[]}
 |{kind:'septemberSelect';id:string}
 |{kind:'rule5ReturnStart';id:string;level:MinorLevel}|{kind:'rule5ReturnAnswer';noticeId:string;choice:'accept'|'reject';level:MinorLevel}
 |{kind:'waiverResponse';waiverId:string;choice:'claim'|'pass';major?:string[]}};
/** Used only on the coordinator's private copy. It never skips an earlier game
 * or recruitment event to reach a later market deadline. */
export function processUSPlayingMarketEvent(s:USPlayingState,onProgress?:(status:USLiveMarketProgress)=>void):boolean {
 const e=nextUSPlayingMarketEvent(s);if(!e||e.kind==='review'||e.kind==='blocked')return false;
 if(!prepareUSSeptemberTransition(s,e.date))return false;
 const season=usSeasonView(s),game=nextUSSeasonDate(season),recruitment=s.recruitment?nextUSRecruitmentEvent(s.recruitment):null;
 if(game&&game<e.date||recruitment&&recruitment.date<=e.date)throw new USRuleError('calendar');
 const before=addCalendarDays(e.date,-1),a=season.liveAdministration;if(!a||!s.records)throw new USRuleError('calendar');
 advanceUSLiveSeasonAdministration(season,s.personnel,s.records.entries,a,before);advanceUSRegistration(season,before);s.season=usSeasonData(season);s.date=e.date;
 const v=usPlayingMarketView(s);
 if(e.kind==='waivers')settleUSLiveMarketWaivers(v);
 else if(e.kind==='notices')advanceUSArrivalNotices(v);
 else{
  v.offseason.market!.notBefore=e.date;v.offseason.minorMarket!.notBefore=e.date;processUSLiveMarketRound(v,onProgress);advanceUSArrivalNotices(v);startUSArrivalWaivers(v);
 }
 commitUSPlayingMarketView(s,v);return true;
}
export function advanceUSPlayingMarketAction(source:USPlayingState,action:USPlayingMarketAction,onProgress?:(status:USLiveMarketProgress)=>void):USPlayingState {
 const s=copyUSLiveState(source);if(!s.freeAgency)throw new USRuleError('contract');
 const command=action.command;if(command.kind==='advance'){if(!processUSPlayingMarketEvent(s,onProgress))throw new USRuleError('roster');return s;}
 if(command.kind==='septemberSelect'){selectUSSeptemberPlayerInPlace(s,s.userClub,command.id);return s;}
 const v=usPlayingMarketView(s);
 if(command.kind==='approve')approveUSArrivalContract(v,command.reviewId,command.major);
 else if(command.kind==='withdraw')withdrawUSArrivalOffer(v,command.reviewId);
 else if(command.kind==='majorOffer')v.offseason=submitUSOffseasonMajorOffer(v.offseason,command.id,command.offer);
 else if(command.kind==='minorOffer')v.offseason=submitUSOffseasonMinorOffer(v.offseason,command.id,command.offer);
 else if(command.kind==='claimPlacement')resolveUSUserClaimPlacement(v,command.jobId,command.major);
 else if(command.kind==='rule5ReturnStart'){if(v.personnel.contracts[command.id]?.clubId!==s.userClub)throw new USRuleError('roster');startUSLiveRule5Return(v,command.id,command.level);}
 else if(command.kind==='rule5ReturnAnswer')answerUSLiveRule5Return(v,command.noticeId,command.choice,command.level);
 else answerUSLiveWaiver(v,command.waiverId,command.choice,command.major);
 commitUSPlayingMarketView(s,v);return s;
}
