/** Observed prior-year standings and F1 receipts feed the dated draft ledger. */
import type {USPlayingState,USProgressionRecords} from './state';
import {accountUSDraftPool,type USDraftPoolAccounting} from './draft-pool-accounting';
import {usAmateurDraftPool} from './draft-session';
import {usFixedClubClassification} from './club-classification';
import {recordUSCashAdjustments,roundUSCashAdjustment} from './cash-ledger';
import {USRuleError} from './types';
import type {USRecruitmentCalendar} from './recruitment-calendar';
import type {USCashAdjustment} from './cash-ledger';
export function usDraftPoolCashAdjustments(receipt:USDraftPoolAccounting):USCashAdjustment[]{
 const tax=receipt.tax;if(receipt.stage!=='final'||!tax)throw new USRuleError('contract');
 const share=tax.recipients.length?tax.equalShare.numeratorCents/tax.equalShare.denominator/100:0;
 return receipt.clubs.flatMap(c=>{const charge=-c.assessment.taxCents/100,credit=tax.recipients.includes(c.id)?share:0;return ([['draftPoolTax',charge],['draftPoolDistribution',credit]] as const).filter(([,exact])=>exact!==0).map(([kind,exactUSD])=>({id:`draft-pool:${receipt.sourceYear}:${kind}:${c.id}`,clubId:c.id,date:receipt.date,kind,exactUSD,usd:roundUSCashAdjustment(exactUSD),receiptId:`draft-pool-final:${receipt.sourceYear}`}));});
}
export function settleUSLiveDraftPool(s:USPlayingState,sourceYear:number,stage:'initial'|'final'):void {
 const y=s.recruitment?.years[sourceYear],b=s.records?.budget,d=y?.draft,accounting=y?.poolAccounting;
 if(!y||!d||!accounting||accounting[stage]||!b||!s.date||stage==='final'&&!d.closed)throw new USRuleError('draftState');
 const prior=s.records!.completedSeasons?.find(a=>a.year===sourceYear-1)?.scores??s.records!.archives.find(a=>a.year===sourceYear-1)?.regular,financial=b.actuals?.find(a=>a.year===sourceYear-1);
 if(!prior||!financial)throw new USRuleError('contract');
 const expansion=s.setup.expansion.map(c=>c.id);
 const clubs=d.clubs.map(id=>{
  const games=prior.filter(g=>g.level==='MLB'&&(g.home===id||g.away===id)),revenue=financial.clubs[id]?.result.revenue;
  if(games.length&&!revenue)throw new USRuleError('contract');
  const wins=games.filter(g=>g.home===id?g.hs>g.as:g.as>g.hs).length;
  return {id,wins:games.length?wins:null,losses:games.length?games.length-wins:null,commercialRevenueUSD:games.length?revenue!.gate+revenue!.concessions+revenue!.broadcast+revenue!.sponsors+revenue!.merchandise:null,payee:usFixedClubClassification(id,false,expansion).payee,assessment:usAmateurDraftPool(d,id)};
 });
 const receipt=accountUSDraftPool({seed:s.seed,sourceYear,date:s.date,stage,ordinaryDeadline:d.ordinaryDeadline,nextDraftDate:`${sourceYear+1}-07-11`,clubs,initial:accounting.initial});
 accounting[stage]=receipt;
 if(receipt.tax){
  b.cash=recordUSCashAdjustments(b.cash,usDraftPoolCashAdjustments(receipt));
 }
}
export function validateUSDraftPoolAccounting(receipt:USDraftPoolAccounting,ordinaryDeadline:string,nextDraftDate:string,initial?:USDraftPoolAccounting):void {
 const expected=accountUSDraftPool({seed:receipt.seed,sourceYear:receipt.sourceYear,date:receipt.date,stage:receipt.stage,ordinaryDeadline,nextDraftDate,clubs:receipt.clubs,initial});
 if(JSON.stringify(receipt)!==JSON.stringify(expected))throw new USRuleError('draftState');
}
/** Reject a valid-looking receipt with missing, duplicate or altered cash entries. */
export function validateUSLiveDraftPoolState(s:{seed:string;date?:string;recruitment?:USRecruitmentCalendar;records?:USProgressionRecords}):void {
 const expected:USCashAdjustment[]=[];
 for(const y of Object.values(s.recruitment?.years??{}))for(const stage of ['initial','final'] as const){
  const r=y.poolAccounting?.[stage];if(!r)continue;
  if(r.seed!==s.seed||!s.date||r.date>s.date)throw new USRuleError('draftState');
  if(stage==='final')expected.push(...usDraftPoolCashAdjustments(r));
 }
 const cash=s.records?.budget?.cash,actual=cash?.adjustments??[];
 const byId=(a:USCashAdjustment,b:USCashAdjustment)=>a.id.localeCompare(b.id,'en');
 if(expected.length&&!cash||JSON.stringify([...expected].sort(byId))!==JSON.stringify([...actual].sort(byId)))throw new USRuleError('contract');
}
