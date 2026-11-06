/** V-depth: current unsigned players only, source public valuation and bidding
 * ranges. Capacity, financial fit and the player's waiting time still apply. */
import {rng} from '../../draftroom';
import {keepValue,currentValue,isPitcher} from '../../league/players';
import {FA} from '../../league/tuning';
import type {USPersonnel} from './personnel';
import type {USMinorFAMarket,USMinorFAOffer,USMinorFATalk} from './minor-free-agency';
import {usFAMarketDate} from './fa-market-clock';
export function inviteUSMinorDepthCandidates(p:USPersonnel,m:USMinorFAMarket,scaled:(t:USMinorFATalk,c:string,k:number)=>USMinorFAOffer,fits:(id:string,c:string,o:USMinorFAOffer)=>boolean,setOffer:(t:USMinorFATalk,c:string,o:USMinorFAOffer)=>void):void {
 if(m.vacancyPolicy!=='V-depth'||m.pendingRoster?.length)return;
 const candidates=m.order.filter(id=>!m.talks[id]!.signed&&!m.talks[id]!.unsigned).sort((a,b)=>keepValue(p.players[b]!,m.year)-keepValue(p.players[a]!,m.year)||a.localeCompare(b,'en'));
 for(const club of Object.keys(m.budgets).sort()){
  if(club===m.userClubId)continue;
  let remaining=175-p.rights[club]!.length-(m.reservedOrganizationSlots?.[club]??0)-candidates.filter(id=>!!m.talks[id]!.offers[club]).length;
  if(remaining<=0)continue;
  for(const id of candidates){
   if(remaining<=0)break;const t=m.talks[id]!;if(t.offers[club])continue;
   const player=p.players[id]!,same=p.rights[club]!.map(pid=>p.players[pid]!).filter(q=>isPitcher(player)?q.role===player.role:q.position===player.position).map(currentValue).sort((a,b)=>b-a);
   const gain=currentValue(player)-(same[isPitcher(player)?player.role==='SP'?3:5:0]??40),need=Math.max(.8,Math.min(1.25,.9+gain*.02)),r=rng(`${m.seed}|us-minor-fa-depth|${m.year}|${id}|${club}`);
   const ratio=(range:readonly[number,number])=>(range[0]+(range[1]-range[0])*r())*need;
   const interest=t.interest[club]??{enter:m.round,open:ratio(FA.ai.open),most:ratio(FA.ai.most)},offer=scaled(t,club,interest.open);
   if(!fits(id,club,offer))continue;
   t.interest[club]=interest;setOffer(t,club,offer);remaining--;
   m.decisions.push({round:m.round,date:usFAMarketDate(m),id,clubId:club,kind:'offer',offer:structuredClone(offer)});
  }
 }
}
