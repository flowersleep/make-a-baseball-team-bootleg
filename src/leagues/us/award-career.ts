/** Approved bootstrap rookie proxy: only the unplayed bootstrap uses estimated
 * service as active days. Actual seasons use AB, outs and active-list days. */
import type {USPersonnel} from './personnel';
import type {USCareerYearRecords} from './annual-career';
import type {USAnnualResults} from './annual-results';
import type {USRookieFacts} from './prospect-ranking';
import {calculateUSAnnualAwards,type USAnnualAwards} from './awards';
import {resolveUSPlace,type USTieResult} from './tiebreak';
import {majorUSSeasonView,type USSeason} from './season';
import {USRuleError} from './types';
export interface USRookieCareerEvidence {
 facts:Record<string,USRookieFacts>;
 estimated:string[];
 policy:'bootstrap-service-proxy-45';
}
export function usRookieFactsBeforeYear(personnel:USPersonnel,administration:Record<number,USCareerYearRecords>,year:number):USRookieCareerEvidence {
 const facts:Record<string,USRookieFacts>={},estimated:string[]=[];
 for(const [id,p] of Object.entries(personnel.players)){
  const history=personnel.careers[id]!.service.filter(h=>h.year<year),byYear=new Map(history.map(h=>[h.year,h]));
  let unknown=false,active=0,proxy=false;
  for(let y=p.proSince;y<year;y++){
   const service=byYear.get(y);if(!service){unknown=true;continue}
   if(service.basis==='bootstrapEstimate'){active+=service.days;proxy=true;continue}
   const row=administration[y]?.[id];
   // A known zero-service year has no actual active-list days. Positive service
   // alone cannot distinguish active, injured or designated time in legacy data.
   if(row?.majorActiveDays!==undefined)active+=row.majorActiveDays;
   else if(service.days!==0)unknown=true;
  }
  const rows=p.career.filter(r=>!r.level&&r.year<year);
  facts[id]={atBats:unknown?null:rows.reduce((n,r)=>n+(r.bat?.ab??0),0),pitchingOuts:unknown?null:rows.reduce((n,r)=>n+(r.pit?.outs??0),0),activeDays:unknown?null:active};
  if(proxy)estimated.push(id);
 }
 return {facts,estimated,policy:'bootstrap-service-proxy-45'};
}
export interface USSeasonAwards extends USAnnualAwards {
 rookieEvidence:USRookieCareerEvidence;
 firstPlace:Record<'A'|'B',Extract<USTieResult,{status:'resolved'}>>;
}
/** Called before growth/retirement so current role and saved player order are the
 * same ones used for the season. Best record is independent of playoff seeding. */
export function closeUSSeasonAwards(season:USSeason,personnel:USPersonnel,administration:Record<number,USCareerYearRecords>,results:USAnnualResults):USSeasonAwards {
 const major=majorUSSeasonView(season),qualification=major.qualification,post=major.postseason;
 if(!qualification||!post?.champion)throw new USRuleError('calendar');
 const context={clubs:major.clubs,scores:major.scores,drawSeed:major.seed,secondHalfStart:qualification.secondHalfStart};
 const firstPlace={} as USSeasonAwards['firstPlace'],champions={} as Record<'A'|'B',string>;
 for(const league of ['A','B'] as const){
  const result=resolveUSPlace(major.clubs.filter(c=>c.league===league).map(c=>c.id),context);
  const champion=post.series.find(s=>s.round==='lcs'&&s.league===league)?.winner;
  if(result.status!=='resolved'||!champion)throw new USRuleError('clubs');
  firstPlace[league]=result;champions[league]=champion;
 }
 const rookieEvidence=usRookieFactsBeforeYear(personnel,administration,season.year);
 const gamesByClub=Object.fromEntries(major.clubs.map(c=>[c.id,major.scores.filter(g=>g.level==='MLB'&&(g.home===c.id||g.away===c.id)).length]));
 return {...calculateUSAnnualAwards({year:season.year,players:personnel.players,results,clubs:major.clubs,gamesByClub,firstPlace:{A:firstPlace.A.winner,B:firstPlace.B.winner},champions,rookies:rookieEvidence.facts}),rookieEvidence,firstPlace};
}
