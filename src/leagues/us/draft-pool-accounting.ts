/** Dated MLR3(c)(4)/4(k)(1) accounting using the adopted F50 and Tax-DC1
 * game policies. Initial awards are provisional until the next closed period. */
import {addCalendarDays,validISODate} from './calendar';
import {usAmateurClosedPeriodStarts} from './amateur-deadlines';
import {drawUSForfeitedPicks,distributeUSDraftPoolTax,type USForfeitureLotteryClub,type USForfeitureDraw} from './draft-redistribution';
import {assessUSDraftPool,type USDraftPoolAssessment} from './amateur-rules';
import {USRuleError} from './types';
export interface USDraftPoolClub extends USForfeitureLotteryClub {payee:boolean;assessment:USDraftPoolAssessment}
export interface USDraftForfeitureRight {id:string;fromClub:string;firstDraftYear:number;round:1|2;toClub:string}
export interface USDraftPoolAccounting {
 version:1;seed:string;sourceYear:number;date:string;stage:'initial'|'final';
 clubs:USDraftPoolClub[];draw:USForfeitureDraw;rights:USDraftForfeitureRight[];
 revoked:string[];tax?:ReturnType<typeof distributeUSDraftPoolTax>;
}
export function usDraftPoolAccountingDates(ordinaryDeadline:string,nextDraftDate:string){
 if(!validISODate(ordinaryDeadline)||!validISODate(nextDraftDate)||ordinaryDeadline>=nextDraftDate)throw new USRuleError('calendar');
 let initial=addCalendarDays(ordinaryDeadline,1);while(new Date(initial+'T12:00:00Z').getUTCDay()!==3)initial=addCalendarDays(initial,1);
 return {initial,final:usAmateurClosedPeriodStarts(nextDraftDate)};
}
export function accountUSDraftPool(input:{seed:string;sourceYear:number;date:string;stage:'initial'|'final';ordinaryDeadline:string;nextDraftDate:string;clubs:USDraftPoolClub[];initial?:USDraftPoolAccounting}):USDraftPoolAccounting {
 const {seed,sourceYear,stage,clubs,initial}=input,dates=usDraftPoolAccountingDates(input.ordinaryDeadline,input.nextDraftDate);
 if(!seed||!Number.isSafeInteger(sourceYear)||input.date!==dates[stage]||Number(input.ordinaryDeadline.slice(0,4))!==sourceYear||Number(input.nextDraftDate.slice(0,4))!==sourceYear+1||new Set(clubs.map(c=>c.id)).size!==clubs.length||!clubs.length||stage==='initial'&&initial||stage==='final'&&(!initial||initial.stage!=='initial'||initial.seed!==seed||initial.sourceYear!==sourceYear))throw new USRuleError('draftState');
 for(const c of clubs){
  const a=c.assessment;
  if(typeof c.payee!=='boolean'||!a||!Array.isArray(a.forfeitures)||!Number.isSafeInteger(a.remainingUSD)||['allocatedUSD','removedUSD','poolUSD','chargedUSD','paidBonusUSD','overageUSD','taxCents'].some(k=>!Number.isSafeInteger(a[k as keyof USDraftPoolAssessment])||(a[k as keyof USDraftPoolAssessment] as number)<0)||a.poolUSD!==a.allocatedUSD-a.removedUSD||a.overageUSD!==Math.max(0,a.chargedUSD-a.poolUSD)||a.remainingUSD!==a.poolUSD-a.chargedUSD||a.paidBonusUSD<a.chargedUSD)throw new USRuleError('contract');
  const penalty=assessUSDraftPool([{id:'validation',round:1,slotUSD:a.poolUSD,outcome:'signed',bonusUSD:a.chargedUSD}]);
  if(a.taxCents!==penalty.taxCents||JSON.stringify(a.forfeitures)!==JSON.stringify(penalty.forfeitures))throw new USRuleError('contract');
 }
 const penalties=clubs.flatMap(c=>c.assessment.forfeitures.map(f=>({id:`pool-forfeit:${sourceYear}:${c.id}:${f.draftOffset}:${f.round}`,fromClub:c.id,firstDraftYear:sourceYear+f.draftOffset,round:f.round}))),eligible=clubs.filter(c=>!c.assessment.overageUSD);
 const retained=(initial?.rights??[]).filter(r=>penalties.some(p=>p.id===r.id)&&eligible.some(c=>c.id===r.toClub));
 const needed=penalties.filter(p=>!retained.some(r=>r.id===p.id));
 const priorWinners=[...new Set(initial?.rights.map(r=>r.toClub)??[])];
 const draw=eligible.length?drawUSForfeitedPicks(`${seed}|draft-forfeiture|${sourceYear}|${stage}`,eligible,needed.map(p=>p.id),priorWinners):needed.length?(()=>{throw new USRuleError('draftState')})():{policy:'F50' as const,seed:`${seed}|draft-forfeiture|${sourceYear}|${stage}`,weights:[],priorWinners:[],picks:[]};
 const rights=penalties.map(p=>({...p,toClub:retained.find(r=>r.id===p.id)?.toClub??draw.picks.find(r=>r.awardId===p.id)!.clubId}));
 const revoked=(initial?.rights??[]).filter(r=>!retained.includes(r)).map(r=>r.id);
 const tax=stage==='final'?distributeUSDraftPoolTax(`${seed}|draft-tax|${sourceYear}`,clubs.map(c=>({id:c.id,payee:c.payee,poolUSD:c.assessment.poolUSD,overageUSD:c.assessment.overageUSD,taxCents:c.assessment.taxCents}))):undefined;
 return {version:1,seed,sourceYear,date:input.date,stage,clubs:structuredClone(clubs),draw,rights,revoked,...(tax?{tax}:{})};
}
/** Duplicate same-round penalties carry to the next owned standard selection.
 * Allocate each right once, oldest source deadline first; never silently erase it. */
export function allocateUSForfeitureRights(receipts:readonly USDraftPoolAccounting[]):(USDraftForfeitureRight&{draftYear:number;sourceYear:number})[]{
 if(receipts.some(r=>r.stage!=='final')||new Set(receipts.map(r=>r.sourceYear)).size!==receipts.length)throw new USRuleError('draftState');
 const occupied=new Set<string>(),result:(USDraftForfeitureRight&{draftYear:number;sourceYear:number})[]=[];
 for(const r of [...receipts].sort((a,b)=>a.sourceYear-b.sourceYear))for(const p of r.rights){
  let year=p.firstDraftYear;while(occupied.has(`${p.fromClub}|${p.round}|${year}`))year++;
  if(year>9999)throw new USRuleError('calendar');occupied.add(`${p.fromClub}|${p.round}|${year}`);result.push({...p,draftYear:year,sourceYear:r.sourceYear});
 }return result;
}
