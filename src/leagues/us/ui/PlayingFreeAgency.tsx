import {USRule5ReturnsView} from './Rule5Returns';
import {t} from '../../../i18n';
import type {USPlayingState} from '../state';
import type {USProgressAction} from '../progression';
import {usPlayingMarketView} from '../in-season-market';
import {nextUSPlayingMarketEvent} from '../playing-market-calendar';
import {nextUSRecruitmentEvent} from '../recruitment-calendar';
import {nextUSSeasonDate} from '../season-calendar';
import {usSeasonView} from '../state';
import {USOffseasonView} from './Offseason';
import {USArrivalRosterView} from './ArrivalRoster';
import {USWaiverClaimsView} from './WaiverClaims';
import {USRule5TrialsView} from './Rule5Trials';
import {USSeptemberSelectionView} from './SeptemberSelection';
export function USPlayingFreeAgencyView({state:s,busy,names,onAction}:{state:USPlayingState;busy:boolean;names:(id:string)=>string;onAction:(a:USProgressAction)=>void}){
 if(!s.freeAgency)return null;
 const view=usPlayingMarketView(s),event=nextUSPlayingMarketEvent(s),game=nextUSSeasonDate(usSeasonView(s)),recruitment=s.recruitment?nextUSRecruitmentEvent(s.recruitment):null;
 const available=event&&!['review','blocked'].includes(event.kind)&&(!game||event.date<=game)&&(!recruitment||event.date<recruitment.date);
 return <section class="us-expansion"><h2>{t('port.us.playingMarket.title')}</h2><p>{t('port.us.playingMarket.help')}</p>{event&&<p role="status">{t('port.us.playingMarket.next',{date:event.date})} · {t(event.kind==='review'?'port.us.playingMarket.review':event.kind==='blocked'?'port.us.playingMarket.blocked':'port.us.playingMarket.scheduled')}</p>}
 <USArrivalRosterView state={s} busy={busy} onApprove={(reviewId,major)=>onAction({type:'playingMarket',command:{kind:'approve',reviewId,major}})} onWithdraw={reviewId=>onAction({type:'playingMarket',command:{kind:'withdraw',reviewId}})}/>
 <USSeptemberSelectionView state={s} busy={busy} onSelect={id=>onAction({type:'playingMarket',command:{kind:'septemberSelect',id}})}/>
 <USRule5ReturnsView state={view} busy={busy} names={names} onStart={(id,level)=>onAction({type:'playingMarket',command:{kind:'rule5ReturnStart',id,level}})} onAnswer={(noticeId,choice,level)=>onAction({type:'playingMarket',command:{kind:'rule5ReturnAnswer',noticeId,choice,level}})}/>
 <USRule5TrialsView state={view} names={names}/>
 <USWaiverClaimsView state={view} busy={busy} names={names} onAnswer={(waiverId,choice,major)=>onAction({type:'playingMarket',command:{kind:'waiverResponse',waiverId,choice,...(major?{major}:{})}})} onResolve={(jobId,major)=>onAction({type:'playingMarket',command:{kind:'claimPlacement',jobId,major}})}/>
 <USOffseasonView context="playing" state={view} busy={busy} names={names} onReview={()=>{}} onReviewAll={()=>{}} onMajorOffer={(id,offer)=>onAction({type:'playingMarket',command:{kind:'majorOffer',id,offer}})} onMinorOffer={(id,offer)=>onAction({type:'playingMarket',command:{kind:'minorOffer',id,offer}})} onAdvance={available?()=>onAction({type:'playingMarket',command:{kind:'advance'}}):undefined}/>
 </section>;
}
