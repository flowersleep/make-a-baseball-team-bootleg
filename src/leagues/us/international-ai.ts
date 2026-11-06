/** I-week uses the source FA interest, bid ratios and patience with DB1's
 * unchanged bonus demand and the source amateur response. No salary quote is
 * substituted for a first-contract bonus. */
import {rng} from '../../draftroom';
import {ageIn} from '../../league/players';
import {FA,MARKET} from '../../league/tuning';
import {usFARosterImprovement} from './free-agency';
import {quoteUSFAPlayer} from './fa-valuation';
import type {USPlayingState} from './state';
import type {USRecruitmentYear} from './recruitment-calendar';
import {submitUSInternationalOffer,leadingUSInternationalOffer,withdrawUSInternationalOffer,finalizeUSInternationalSigning} from './international-session';
import {internationalBonusCharge,remainingUSInternationalPool} from './amateur-rules';
import {usCashBalance} from './cash-ledger';
import {assertUSRecruitmentClock,chooseUSRecruitmentPlacement,releaseUSMinorInPlace,commitUSFirstSigningInPlace} from './recruitment-transactions';
import {completeUSInternationalNegotiation} from './international-calendar';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USInternationalAI {
 version:1;policy:'I-week-source';order:string[];
 players:Record<string,{patience:number;interest:Record<string,{enter:number;open:number;most:number}>;decideOn?:string}>;
 preparedOn?:string;pending:string[];
 decisions:{date:string;playerId:string;clubId:string;kind:'signed'|'unaffordable'|'noRoom'}[];
}
const lerp=([a,b]:readonly[number,number],v:number)=>a+(b-a)*v;
export function createUSInternationalAI(s:USPlayingState,y:USRecruitmentYear):USInternationalAI {
 const market=y.international;if(!market||!y.internationalNegotiations||!s.records?.budget)throw new USRuleError('contract');
 const ai:USInternationalAI={version:1,policy:'I-week-source',order:Object.keys(market.prospects),players:{},pending:[],decisions:[]};
 for(const id of ai.order){
  const p=market.prospects[id]!,quote=quoteUSFAPlayer(s.seed,y.year,p.player),r=quote.random,interest:USInternationalAI['players'][string]['interest']={};
  for(const club of market.clubs){
   if(club===s.userClub)continue;
   const gain=usFARosterImprovement(s.personnel,club,p.player);
   let chance=MARKET.interest.base+gain*MARKET.interest.perGain;
   if(remainingUSInternationalPool(market.pools[club]!)<p.askUSD)chance*=MARKET.interest.overCap;
   if(ageIn(p.player,y.year)>=34)chance*=0.6;chance=Math.max(0,Math.min(MARKET.interest.max,chance));
   if(r()>=chance)continue;
   const need=Math.max(0.8,Math.min(1.25,0.9+gain*0.02));
   interest[club]={enter:Math.floor(r()**2*(quote.war>=3?3:7)),open:lerp(FA.ai.open,r())*need,most:lerp(FA.ai.most,r())*need};
  }
  ai.players[id]={patience:quote.patience,interest};
 }
 return ai;
}
/** Validate persisted decisions without drawing a second random stream. */
export function validateUSInternationalAI(ai:USInternationalAI,y:USRecruitmentYear):void {
 if(!ai||ai.version!==1||ai.policy!=='I-week-source'||!y.international||!Array.isArray(ai.order)||new Set(ai.order).size!==ai.order.length||ai.order.length!==Object.keys(y.international.prospects).length||!Array.isArray(ai.pending)||new Set(ai.pending).size!==ai.pending.length||!Array.isArray(ai.decisions))throw new USRuleError('contract');
 for(const id of ai.order){const p=ai.players[id];if(!y.international.prospects[id]||!p||!Number.isSafeInteger(p.patience)||p.patience<0||p.decideOn!==undefined&&!validISODate(p.decideOn))throw new USRuleError('contract');for(const [club,it] of Object.entries(p.interest))if(!y.international.clubs.includes(club)||!Number.isSafeInteger(it.enter)||it.enter<0||![it.open,it.most].every(n=>Number.isFinite(n)&&n>0))throw new USRuleError('contract');}
 if(ai.pending.some(id=>!ai.players[id]||y.international!.signed[id])||ai.preparedOn!==undefined&&ai.preparedOn!==y.internationalNegotiations?.dates[y.internationalNegotiations.completed.length]||ai.pending.length&&!ai.preparedOn)throw new USRuleError('calendar');
 for(const d of ai.decisions)if(!validISODate(d.date)||!ai.players[d.playerId]||!y.international.clubs.includes(d.clubId)||!['signed','unaffordable','noRoom'].includes(d.kind))throw new USRuleError('contract');
}
/** Caller owns a cloned game; payroll is observed through the previous date.
 * A full user roster pauses a prepared round without rerunning CPU bids. */
export function advanceUSInternationalRoundInPlace(s:USPlayingState,y:USRecruitmentYear):void {
 const date=assertUSRecruitmentClock(s),calendar=y.internationalNegotiations;if(!calendar||!y.international||calendar.dates[calendar.completed.length]!==date)throw new USRuleError('calendar');
 const ai=y.internationalAI??=createUSInternationalAI(s,y),round=calendar.completed.length,last=round===calendar.dates.length-1;
 validateUSInternationalAI(ai,y);
 let market=y.international;
 const cash=(club:string)=>Math.max(0,usCashBalance(s.records!.budget!.cash,club));
 const fits=(club:string,id:string,bonus:number)=>{
  const plan=chooseUSRecruitmentPlacement(s,club,market.prospects[id]!.player);
  return !!plan&&bonus+plan.releaseUSD<=cash(club)&&internationalBonusCharge(bonus,false)<=remainingUSInternationalPool(market.pools[club]!);
 };
 if(!ai.preparedOn){
  const r=rng(`${s.seed}|us-international-round|${y.year}|${date}`);
  for(const id of ai.order){
   if(market.signed[id])continue;const talk=ai.players[id]!,p=market.prospects[id]!,lead=leadingUSInternationalOffer(market,id);
   for(const club of Object.keys(talk.interest).sort()){
    const it=talk.interest[club]!,bid=market.offers[id]?.[club];if(date<market.activeFrom[club]!)continue;
    if(bid&&['refused','withdrawn'].includes(bid.status))continue;
    let amount:number;
    if(!bid){
     if(round<it.enter)continue;
     if(usFARosterImprovement(s.personnel,club,p.player)<-3&&r()<0.6){delete talk.interest[club];continue;}
     amount=Math.max(1,Math.round(p.askUSD*it.open));
    }else if(bid.status==='counter'){
     if(bid.askUSD>p.askUSD*it.most)continue;amount=bid.askUSD;
    }else{
     const now=bid.acceptedUSD!/p.askUSD,k=lead&&lead.clubId!==club&&r()<FA.ai.raise?now*(lead.acceptedUSD!/bid.acceptedUSD!)*(1.01+r()*0.04):!lead&&r()<FA.ai.nudge?now*(1+lerp(FA.ai.step,r())):0;
     if(!k||k>it.most&&now>=it.most)continue;amount=Math.round(p.askUSD*Math.min(k,it.most));if(amount<=bid.acceptedUSD!)continue;
    }
    if(fits(club,id,amount))market=submitUSInternationalOffer(market,club,id,amount,date,'normal',cash(club));
   }
  }
  ai.preparedOn=date;
 }
 ai.pending=[];
 for(const id of ai.order){
  if(market.signed[id])continue;const talk=ai.players[id]!,p=market.prospects[id]!;
  let lead=leadingUSInternationalOffer(market,id);
  while(lead&&lead.clubId!==s.userClub&&!fits(lead.clubId,id,lead.acceptedUSD!)){
   ai.decisions.push({date,playerId:id,clubId:lead.clubId,kind:'unaffordable'});market=withdrawUSInternationalOffer(market,lead.clubId,id,date);lead=leadingUSInternationalOffer(market,id);
  }
  if(!lead){delete talk.decideOn;continue;}
  talk.decideOn??=addCalendarDays(date,talk.patience);
  if(!last&&lead.acceptedUSD!<p.askUSD*FA.overwhelm&&date<talk.decideOn)continue;
  const club=lead.clubId,plan=club===s.userClub?(s.personnel.rights[club]!.length<175?{level:'Rookie' as const,releaseUSD:0}:null):chooseUSRecruitmentPlacement(s,club,p.player);
  if(!plan||lead.acceptedUSD!+plan.releaseUSD>cash(club)||internationalBonusCharge(lead.acceptedUSD!,false)>remainingUSInternationalPool(market.pools[club]!)){ai.pending.push(id);continue;}
  // Validate first, then release/sign atomically on the coordinator's snapshot.
  const result=finalizeUSInternationalSigning(market,club,id,date,{availableCashUSD:cash(club)-plan.releaseUSD,ownedCount:s.personnel.rights[club]!.length-Number('releaseId' in plan&&!!plan.releaseId),maximumOwned:175,level:plan.level});
  if('releaseId' in plan&&plan.releaseId)releaseUSMinorInPlace(s,plan.releaseId,true);
  commitUSFirstSigningInPlace(s,result.signing);market=result.session;ai.decisions.push({date,playerId:id,clubId:club,kind:'signed'});
 }
 y.international={...market,clockDate:date};
 if(!ai.pending.length){y.internationalNegotiations=completeUSInternationalNegotiation(calendar,date);delete ai.preparedOn;}
}
