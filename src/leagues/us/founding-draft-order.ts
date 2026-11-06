/** First live draft: use observed standings and the separately approved lottery
 * history. H1 has no selections, unsigned prospects or bonus-pool overages to import. */
import type {USProgressionRecords} from './state';
import type {USMajorPostseason} from './postseason-flow';
import {buildUSAmateurDraftOrder,type USDraftClubHistory} from './draft-order';
import {validateUSHistoricalLotteries} from './historical-lottery';
import {usFixedClubClassification,usInitialCompetitiveBalanceRound} from './club-classification';
import {usQOSigningPenalty} from './amateur-rules';
import {USRuleError} from './types';

export function usDraftPostseasonFinish(post:USMajorPostseason,clubId:string):USDraftClubHistory['postseason'] {
 if(!post.champion||post.series.some(s=>!s.winner))throw new USRuleError('calendar');
 if(post.champion===clubId)return 5;
 const lost=post.series.find(s=>(s.high===clubId||s.low===clubId)&&s.winner!==clubId);
 if(lost)return ({wc:1,ds:2,lcs:3,ws:4} as const)[lost.round];
 if(Object.values(post.seeds).flat().includes(clubId))throw new USRuleError('draftState');
 return 0;
}
export function buildUSFoundingDraftOrder(input:{seed:string;year:number;priorityClubs:[string,string];records:USProgressionRecords}) {
 const {seed,year,priorityClubs,records}=input,lotteries=records.historicalLottery,budget=records.budget;
 if(!lotteries||!budget||!records.prospects||records.archives.length!==11||records.archives.at(-1)?.year!==year-1)throw new USRuleError('draftState');
 validateUSHistoricalLotteries(lotteries);
 const last=records.archives.at(-1)!,financial=budget.actuals?.find(r=>r.year===year-1),winter=budget.winters.find(r=>r.year===year-1);
 if(!financial||!winter||!records.prospects.closedYears.includes(year-1))throw new USRuleError('contract');
 const oldClubs=Object.keys(financial.cbt),clubs=[...oldClubs,...priorityClubs];
 if(oldClubs.length!==30||new Set(clubs).size!==32)throw new USRuleError('clubs');
 const standings=new Map(records.archives.map(a=>{
  const rows:Record<string,{wins:number;losses:number}>={};
  for(const g of a.regular)if(g.level==='MLB'){
   if(g.hs===g.as)throw new USRuleError('draftState');
   const h=rows[g.home]??={wins:0,losses:0},away=rows[g.away]??={wins:0,losses:0};
   if(g.hs>g.as){h.wins++;away.losses++}else{away.wins++;h.losses++}
  }
  if(oldClubs.some(c=>!rows[c])||Object.keys(rows).length!==30)throw new USRuleError('draftState');
  return [a.year,rows];
 }));
 const classifications=Object.fromEntries(clubs.map(c=>[c,usFixedClubClassification(c,(financial.cbt[c]?.tax.total??0)>0,priorityClubs)]));
 const history:USDraftClubHistory[]=clubs.map(clubId=>{
  const cls=classifications[clubId]!,newClub=priorityClubs.includes(clubId);
  return {clubId,...cls,postseason:newClub?0:usDraftPostseasonFinish(last.postseason,clubId),records:newClub?[]:[...standings].map(([year,rows])=>({year,...rows[clubId]!})),lottery:{previousPayee:cls.payee,previousLottery:lotteries.years.find(r=>r.draftYear===year-1)?.draw.picks.includes(clubId)??false,twoYearsAgoLottery:lotteries.years.find(r=>r.draftYear===year-2)?.draw.picks.includes(clubId)??false},cbRound:usInitialCompetitiveBalanceRound(clubId,priorityClubs)};
 });
 const qo= winter.qo.signings.filter(r=>r.compensation?.draftYear===year);
 for(const r of qo)if(JSON.stringify(r.compensation!.penalty)!==JSON.stringify(usQOSigningPenalty(classifications[r.toClub]!)))throw new USRuleError('contract');
 const order=buildUSAmateurDraftOrder({seed,year,clubs:history,priorityClubs,unrankedSupplementalPlacement:'first',ppiClubs:records.prospects.awards.filter(a=>a.year===year-1).map(a=>a.clubId),qoAwards:qo.map(r=>({id:r.id,clubId:r.fromClub,band:r.compensation!.awardBand})),qoSignings:qo.map(r=>({id:r.id,clubId:r.toClub,...classifications[r.toClub]!})),cbtDropClubs:oldClubs.filter(c=>financial.cbt[c]!.tax.draftPickPenalty),unsignedAwards:[],bonusPenaltyForfeitures:[],cbTrades:[],forfeitureAwards:[]});
 const reconstructed=lotteries.years.find(r=>r.draftYear===year);
 if(!reconstructed||JSON.stringify(reconstructed.draw)!==JSON.stringify(order.lottery))throw new USRuleError('draftState');
 return order;
}
