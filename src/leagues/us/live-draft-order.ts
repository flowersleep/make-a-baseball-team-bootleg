/** Subsequent July orders consume observed standings, tax, QO, PPI and saved
 * lottery history. Founding-priority ends only after a completed Major season. */
import type {USPlayingState} from './state';
import {buildUSAmateurDraftOrder,type USDraftClubHistory,type USAmateurOrderInput} from './draft-order';
import {usDraftPostseasonFinish} from './founding-draft-order';
import {usFixedClubClassification} from './club-classification';
import {usSavedQOSignings,usCompetitiveBalanceRound} from './live-recruitment-year';
import {usAmateurDraftPool} from './draft-session';
import {USRuleError} from './types';
import {allocateUSForfeitureRights} from './draft-pool-accounting';
export function buildUSLiveDraftOrder(s:USPlayingState,year:number,forfeitureAwards?:USAmateurOrderInput['forfeitureAwards']) {
 const r=s.records!,budget=r.budget,last=r.completedSeasons?.find(c=>c.year===year-1),financial=budget?.actuals?.find(a=>a.year===year-1);
 if(s.date!==`${year}-07-11`||!last||!financial||!r.prospects?.closedYears.includes(year-1)||!s.recruitment?.years[year-1]?.draft?.closed)throw new USRuleError('calendar');
 const seasons=[...r.archives.map(a=>({year:a.year,scores:a.regular})),...r.completedSeasons!.map(a=>({year:a.year,scores:a.scores}))].filter(a=>a.year<year);
 const standings=seasons.map(a=>{
  const rows:Record<string,{wins:number;losses:number}>={};
  for(const g of a.scores)if(g.level==='MLB'){if(g.hs===g.as)throw new USRuleError('draftState');const h=rows[g.home]??={wins:0,losses:0},v=rows[g.away]??={wins:0,losses:0};if(g.hs>g.as){h.wins++;v.losses++}else{v.wins++;h.losses++}}
  return {year:a.year,rows};
 });
 const expansion=s.setup.expansion.map(c=>c.id),prior=standings.find(a=>a.year===year-1)!,priorityClubs=expansion.filter(c=>!prior.rows[c]);
 const lottery=(y:number)=>s.recruitment?.years[y]?.evidence?.order.lottery??r.historicalLottery?.years.find(a=>a.draftYear===y)?.draw;
 const classifications=Object.fromEntries(s.clubs.map(c=>[c.id,usFixedClubClassification(c.id,(financial.cbt[c.id]?.tax.total??0)>0,expansion)]));
 const clubs:USDraftClubHistory[]=s.clubs.map(c=>({clubId:c.id,...classifications[c.id]!,records:standings.filter(a=>a.rows[c.id]).map(a=>({year:a.year,...a.rows[c.id]!})),postseason:priorityClubs.includes(c.id)?0:usDraftPostseasonFinish(last.postseason,c.id),lottery:{previousPayee:classifications[c.id]!.payee,previousLottery:lottery(year-1)?.picks.includes(c.id)??false,twoYearsAgoLottery:lottery(year-2)?.picks.includes(c.id)??false},cbRound:usCompetitiveBalanceRound(s,c.id,year)}));
 if(!lottery(year-1)||!lottery(year-2))throw new USRuleError('draftState');
 const currentReceipts=Object.values(s.recruitment.years).filter(y=>y.year<year&&y.poolAccounting);
 if(currentReceipts.some(y=>!y.poolAccounting!.final))throw new USRuleError('draftState');
 const allocated=allocateUSForfeitureRights(currentReceipts.map(y=>y.poolAccounting!.final!)).filter(r=>r.draftYear===year).map(r=>({clubId:r.fromClub,round:r.round,award:{id:`award:${year}:${r.id}`,clubId:r.toClub}}));
 const legacyPenalties=Object.values(s.recruitment.years).filter(y=>y.year<year&&y.year>=year-2&&!y.poolAccounting).flatMap(y=>{
  if(!y.draft?.closed)throw new USRuleError('draftState');return y.draft.clubs.flatMap(clubId=>usAmateurDraftPool(y.draft!,clubId).forfeitures.filter(f=>y.year+f.draftOffset===year).map(f=>({clubId,round:f.round})));
 });
 // Redistribution must be supplied by its dated lottery receipt. Never erase
 // a real penalty merely because that coordinator has not run yet.
 if(legacyPenalties.length&&!forfeitureAwards)throw new USRuleError('draftState');
 const penalties=[...allocated,...legacyPenalties];
 const qo=usSavedQOSignings(s).filter(q=>q.compensation?.draftYear===year);
 return buildUSAmateurDraftOrder({seed:s.seed,year,clubs,priorityClubs,unrankedSupplementalPlacement:'first',ppiClubs:r.prospects.awards.filter(a=>a.year===year-1).map(a=>a.clubId),qoAwards:qo.map(q=>({id:q.id,clubId:q.fromClub,band:q.compensation!.awardBand})),qoSignings:qo.map(q=>({id:q.id,clubId:q.toClub,...classifications[q.toClub]!})),cbtDropClubs:s.clubs.filter(c=>financial.cbt[c.id]!.tax.draftPickPenalty).map(c=>c.id),unsignedAwards:s.recruitment.years[year-1]!.draft!.compensation,bonusPenaltyForfeitures:penalties,cbTrades:[],forfeitureAwards:forfeitureAwards??[]});
}
