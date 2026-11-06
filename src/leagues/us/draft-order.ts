/** Official draft ordering with explicitly approved DL1/DS1/DE3 adaptations.
 * Monetary classifications and earned supplemental rights are supplied as facts.
 * This module never infers a QO, PPI award, revenue receipt or missing rookie history. */
import {rng} from '../../draftroom';
import {US_OFFICIAL_LOTTERY_WEIGHTS_18,US_EXPANDED_LOTTERY_WEIGHTS_20,drawUSAmateurLottery,usLotteryEligible,usQOSigningPenalty,type USLotteryDraw,type USLotteryEligibility,type USQOClassification} from './amateur-rules';
import {usAmateurSlotUSD} from './amateur-slots';
import type {USAmateurDraftSlot,USUnsignedDraftCompensation} from './draft-session';
import {USRuleError} from './types';

export interface USDraftClubHistory {
 clubId:string;payee:boolean;cbtPayor:boolean;
 /** 0:no playoffs,1:WC loss,2:DS loss,3:LCS loss,4:WS loss,5:champion. */
 postseason:0|1|2|3|4|5;
 records:{year:number;wins:number;losses:number}[];
 lottery:Pick<USLotteryEligibility,'previousPayee'|'previousLottery'|'twoYearsAgoLottery'>;
 cbRound:'A'|'B'|null;
}
export interface USQODraftAward {id:string;clubId:string;band:'afterRound1'|'afterCBB'|'afterRound4'}
export interface USAmateurOrderInput {
 seed:string;year:number;clubs:USDraftClubHistory[];
 /** DE3: [user,cpu] from founding-year July until first completed MLB season; [] afterward. */
 priorityClubs:string[];
 /** No prior MLB record exists for founding clubs; the supplemental placement is a separate explicit policy. */
 unrankedSupplementalPlacement:'first'|'last';
 ppiClubs:string[];qoAwards:USQODraftAward[];unsignedAwards:USUnsignedDraftCompensation[];
 bonusPenaltyForfeitures:{clubId:string;round:1|2;award?:{id:string;clubId:string}}[];
 qoSignings:({id:string;clubId:string}&USQOClassification)[];
 cbtDropClubs:string[];
 /** Only actual completed CB trades. Original recipient determines exemption and yearly allocation. */
 cbTrades:{from:string;to:string}[];
 /** MLR3(c)(4) forfeiture lottery recipients must be resolved outside this module. */
 forfeitureAwards:{id:string;clubId:string;round:1|2;overall:number}[];
}
export interface USAmateurDraftOrder {
 version:1;year:number;lottery:USLotteryDraw;firstRound:string[];laterRounds:string[];
 tieDraws:{clubId:string;roll:number}[];slots:USAmateurDraftSlot[];
 forfeited:{slotId:string;clubId:string;reason:'bonusPool'|'qualifyingOffer';sourceId?:string}[];
 cbtMoves:{slotId:string;fromOverall:number;toOverall:number}[];
}
type PendingSlot=Omit<USAmateurDraftSlot,'overall'|'date'|'slotUSD'>&{originalClub:string};
const unique=(ids:string[])=>new Set(ids).size===ids.length;
const validCount=(n:number)=>Number.isSafeInteger(n)&&n>=0;

export function buildUSAmateurDraftOrder(input:USAmateurOrderInput):USAmateurDraftOrder {
 const {seed,year,clubs,priorityClubs}=input,ids=clubs.map(c=>c.clubId),known=new Set(ids);
 if(!seed||!Number.isSafeInteger(year)||year<2||year>9998||![30,32].includes(clubs.length)||!unique(ids)||ids.some(c=>!c)||![0,2].includes(priorityClubs.length)||!unique(priorityClubs)||priorityClubs.some(c=>!known.has(c))||priorityClubs.length&&clubs.length!==32||!['first','last'].includes(input.unrankedSupplementalPlacement))throw new USRuleError('draftState');
 for(const c of clubs){
  if(typeof c.payee!=='boolean'||typeof c.cbtPayor!=='boolean'||!Number.isInteger(c.postseason)||c.postseason<0||c.postseason>5||c.cbRound!==null&&c.cbRound!=='A'&&c.cbRound!=='B'||!unique(c.records.map(r=>String(r.year)))||c.records.some(r=>!validCount(r.wins)||!validCount(r.losses)||!Number.isSafeInteger(r.year)||r.year>=year)||Object.values(c.lottery).some(v=>typeof v!=='boolean'))throw new USRuleError('draftState');
  if(!priorityClubs.includes(c.clubId)&&!c.records.some(r=>r.year===year-1&&r.wins+r.losses>0))throw new USRuleError('draftState');
  if(priorityClubs.includes(c.clubId)&&c.postseason!==0)throw new USRuleError('draftState');
 }
 const byId=Object.fromEntries(clubs.map(c=>[c.clubId,c])),ties=new Map<string,number>();
 const tied=(id:string)=>{if(!ties.has(id))ties.set(id,rng(`${seed}|us-amateur-order-final-tie|${year}|${id}`)());return ties.get(id)!};
 const recordOrder=(a:string,b:string,highFirst=false):number=>{
  const x=byId[a]!,y=byId[b]!;
  const xr=x.records.some(r=>r.year===year-1&&r.wins+r.losses>0),yr=y.records.some(r=>r.year===year-1&&r.wins+r.losses>0);
  if(!xr||!yr){if(xr!==yr)return (input.unrankedSupplementalPlacement==='first'?1:-1)*(Number(xr)-Number(yr));return priorityClubs.indexOf(a)-priorityClubs.indexOf(b)}
  const years=[...new Set([...x.records,...y.records].map(r=>r.year))].sort((a,b)=>b-a);
  for(const at of years){const ar=x.records.find(r=>r.year===at),br=y.records.find(r=>r.year===at);if(!ar||!br||!ar.wins&&!ar.losses||!br.wins&&!br.losses)break;const d=ar.wins*(br.wins+br.losses)-br.wins*(ar.wins+ar.losses);if(d)return highFirst?-d:d}
  return tied(a)-tied(b)||a.localeCompare(b,'en');
 };
 const ordinary=ids.filter(id=>!priorityClubs.includes(id));
 const nonplayoff=ordinary.filter(id=>byId[id]!.postseason===0).sort((a,b)=>recordOrder(a,b));
 const playoff=ordinary.filter(id=>byId[id]!.postseason!==0).sort((a,b)=>byId[a]!.postseason-byId[b]!.postseason||Number(byId[b]!.payee)-Number(byId[a]!.payee)||recordOrder(a,b));
 const weights=nonplayoff.length===18?US_OFFICIAL_LOTTERY_WEIGHTS_18:nonplayoff.length===20?US_EXPANDED_LOTTERY_WEIGHTS_20:null;
 if(!weights||playoff.length!==12)throw new USRuleError('draftState');
 const firstForfeited=new Set(input.bonusPenaltyForfeitures.filter(x=>x.round===1).map(x=>x.clubId));
 const eligible=(id:string)=>usLotteryEligible({...byId[id]!.lottery,payee:byId[id]!.payee,firstRoundForfeited:firstForfeited.has(id)});
 const lottery=drawUSAmateurLottery(`${seed}|${year}`,nonplayoff.map((club,i)=>({club,weight:weights[i]!,eligible:eligible(club)})));
 const rest=nonplayoff.filter(id=>!lottery.picks.includes(id)),firstRound=[...priorityClubs,...lottery.picks];
 // Floor concerns the standard first-round slot, before supplemental insertions.
 while(rest.length){
  const next=firstRound.length+1,index=rest.findIndex(id=>next>=10||eligible(id)||firstForfeited.has(id));
  if(index<0)throw new USRuleError('draftState');firstRound.push(rest.splice(index,1)[0]!);
 }
 firstRound.push(...playoff);const laterRounds=[...priorityClubs,...nonplayoff,...playoff];
 if(!unique(input.ppiClubs)||input.ppiClubs.some(c=>!known.has(c))||!unique(input.cbtDropClubs)||input.cbtDropClubs.some(c=>!known.has(c))||!unique(input.cbTrades.map(t=>t.from))||input.cbTrades.some(t=>!known.has(t.from)||!known.has(t.to)||t.from===t.to||!byId[t.from]!.cbRound))throw new USRuleError('draftState');
 if(!unique(input.qoAwards.map(a=>a.id))||input.qoAwards.some(a=>!a.id||!known.has(a.clubId)||!['afterRound1','afterCBB','afterRound4'].includes(a.band))||!unique(input.qoSignings.map(a=>a.id))||input.qoSignings.some(a=>!a.id||!known.has(a.clubId))||input.bonusPenaltyForfeitures.some(p=>!known.has(p.clubId)||![1,2].includes(p.round)))throw new USRuleError('draftState');
 if(input.unsignedAwards.some(a=>!known.has(a.clubId)||a.sourceDraftYear!==year-1||!a.id||!Number.isSafeInteger(a.sourceOverall)||a.sourceOverall<1))throw new USRuleError('draftState');
 const slots:PendingSlot[]=[],add=(id:string,clubId:string,round:number,kind:PendingSlot['kind'],originalClub=clubId)=>slots.push({id,clubId,round,kind,originalClub});
 const qoa=(band:USQODraftAward['band'],round:number)=>{
  const rows=input.qoAwards.filter(a=>a.band===band).sort((a,b)=>recordOrder(a.clubId,b.clubId)||a.id.localeCompare(b.id,'en'));
  for(const a of rows)add(`qo:${year}:${a.id}`,a.clubId,round,'qo');
 };
 for(let round=1;round<=20;round++){
  for(const club of round===1?firstRound:laterRounds)add(`standard:${year}:${round}:${club}`,club,round,'standard');
  if(round===1){
   for(const club of [...input.ppiClubs].sort((a,b)=>Number(byId[b]!.payee)-Number(byId[a]!.payee)||recordOrder(a,b)))add(`ppi:${year}:${club}`,club,1,'ppi');
   qoa('afterRound1',1);
  }
  if(round===1||round===2){
   const band=round===1?'A':'B';
   for(const club of ids.filter(id=>byId[id]!.cbRound===band).sort((a,b)=>recordOrder(a,b,true))){const to=input.cbTrades.find(t=>t.from===club)?.to??club;add(`cb${band}:${year}:${club}`,to,round,round===1?'cbA':'cbB',club)}
   if(round===2)qoa('afterCBB',2);
  }
  if(round===3){
   for(const a of input.unsignedAwards.filter(a=>a.placement.kind==='afterRound3').sort((a,b)=>Number(a.placement.repeat)-Number(b.placement.repeat)||a.sourceOverall-b.sourceOverall||a.id.localeCompare(b.id,'en')))add(`unsigned:${year}:${a.id}`,a.clubId,3,'unsignedComp');
  }
  if(round===4)qoa('afterRound4',4);
 }
 const placed:{id:string;clubId:string;overall:number;repeat:boolean;kind:'unsignedComp'|'forfeitureAward';round:number}[]=input.unsignedAwards.flatMap(a=>a.placement.kind==='overall'?[{id:`unsigned:${year}:${a.id}`,clubId:a.clubId,overall:a.placement.overall,repeat:a.placement.repeat,kind:'unsignedComp' as const,round:0}]:[]);
 for(const a of input.forfeitureAwards){if(!known.has(a.clubId)||!Number.isSafeInteger(a.overall)||a.overall<1||![1,2].includes(a.round))throw new USRuleError('draftState');placed.push({...a,repeat:false,kind:'forfeitureAward'})}
 placed.sort((a,b)=>a.overall-b.overall||Number(a.repeat)-Number(b.repeat)||recordOrder(a.clubId,b.clubId)||a.id.localeCompare(b.id,'en'));
 let lastTarget=0,collision=0;
 for(const a of placed){
  if(!Number.isSafeInteger(a.overall)||a.overall<1||a.overall>slots.length+1)throw new USRuleError('draftState');
  collision=a.overall===lastTarget?collision+1:0;lastTarget=a.overall;const index=a.overall-1+collision;
  const inferredRound=a.round||slots[Math.min(index,slots.length-1)]!.round;
  if(inferredRound>2)throw new USRuleError('draftState');
  slots.splice(index,0,{id:a.id,clubId:a.clubId,round:inferredRound,kind:a.kind,originalClub:a.clubId});
 }
 if(!unique(slots.map(s=>s.id)))throw new USRuleError('draftState');
 const removed=new Set<string>(),forfeited:USAmateurDraftOrder['forfeited']=[];
 for(const f of input.bonusPenaltyForfeitures){
  const slot=slots.find(s=>s.clubId===f.clubId&&s.kind==='standard'&&s.round===f.round&&!removed.has(s.id));if(!slot)throw new USRuleError('draftState');
  forfeited.push({slotId:slot.id,clubId:f.clubId,reason:'bonusPool'});
  if(f.award){
   if(!f.award.id||!known.has(f.award.clubId)||slots.some(s=>s.id===f.award!.id))throw new USRuleError('draftState');
   slots.splice(slots.indexOf(slot),1,{id:f.award.id,clubId:f.award.clubId,round:f.round,kind:'forfeitureAward',originalClub:f.award.clubId});
  }else removed.add(slot.id);
 }
 const afterBonus=slots.filter(s=>!removed.has(s.id));
 for(const signing of input.qoSignings){
  const clubSlots=afterBonus.filter(s=>s.clubId===signing.clubId);
  for(const rank of usQOSigningPenalty(signing).selectionRanks){
   const slot=clubSlots.slice(rank-1).find(s=>!removed.has(s.id)&&s.kind!=='unsignedComp'&&!(['cbA','cbB'].includes(s.kind)&&s.originalClub===s.clubId));
   if(!slot)throw new USRuleError('draftState');removed.add(slot.id);forfeited.push({slotId:slot.id,clubId:signing.clubId,reason:'qualifyingOffer',sourceId:signing.id});
  }
 }
 const afterQO=slots.filter(s=>!removed.has(s.id)),targets=new Map<number,PendingSlot>(),cbtMoves:USAmateurDraftOrder['cbtMoves']=[];
 for(const club of input.cbtDropClubs){
  const own=afterQO.filter(s=>s.clubId===club),first=own[0];if(!first)throw new USRuleError('draftState');
  const standardPosition=afterQO.filter(s=>s.kind!=='unsignedComp').findIndex(s=>s.id===first.id)+1;
  const selected=first.kind!=='unsignedComp'&&first.round===1&&standardPosition<=6?own[1]:first;if(!selected)throw new USRuleError('draftState');
  const from=afterQO.indexOf(selected),to=from+10;if(to>=afterQO.length||targets.has(to))throw new USRuleError('draftState');targets.set(to,selected);cbtMoves.push({slotId:selected.id,fromOverall:from+1,toOverall:to+1});
 }
 const moved=new Set([...targets.values()].map(s=>s.id)),unmoved=afterQO.filter(s=>!moved.has(s.id));let cursor=0;
 const final=afterQO.map((_,i)=>targets.get(i)??unmoved[cursor++]!);
 const dated=final.map((s,i):USAmateurDraftSlot=>({id:s.id,clubId:s.clubId,round:s.round,kind:s.kind,overall:i+1,slotUSD:usAmateurSlotUSD(i+1,s.round),date:`${year}-${s.round<=4?'07-11':'07-12'}`}));
 // A moved early-round pick cannot make a later calendar date precede an earlier date.
 for(let i=1;i<dated.length;i++)if(dated[i]!.date<dated[i-1]!.date)dated[i]!.date=dated[i-1]!.date;
 return {version:1,year,lottery,firstRound,laterRounds,tieDraws:[...ties].map(([clubId,roll])=>({clubId,roll})),slots:dated,forfeited,cbtMoves};
}
