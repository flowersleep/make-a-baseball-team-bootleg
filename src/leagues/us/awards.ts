/** WA1: original MVP/rookie scoring, with US rookie eligibility and a pitching-WAR
 * award per league. Scores are game criteria, never fictional writers' votes. */
import type {Player} from '../../model/types';
import {isPitcher} from '../../league/players';
import {avg,era,obp,slg,leagueContext,pitcherWar} from '../../league/stats';
import {emptyBat,emptyPit,addInto} from '../../league/state';
import type {USAnnualResults,USLevelCareerRecord} from './annual-results';
import type {USClub} from './types';
import {USRuleError} from './types';
import {usRookieEligibility,type USRookieFacts} from './prospect-ranking';
export type USAwardTitle='avg'|'hr'|'rbi'|'runs'|'hits'|'sb'|'obp'|'slg'|'wins'|'era'|'strikeouts'|'saves'|'holds'|'winPercentage';
export interface USAwardRank {id:string;clubId:string;rank:number;score:number}
export interface USAnnualAwards {
 version:1;policy:'WA1';year:number;
 leagues:Record<'A'|'B',{mvp:USAwardRank[];rookie:USAwardRank[];pitcher:USAwardRank[];titles:{kind:USAwardTitle;id:string;value:number}[];unresolvedRookies:string[]}>;
}
export function calculateUSAnnualAwards(input:{year:number;players:Record<string,Player>;results:USAnnualResults;clubs:USClub[];gamesByClub:Record<string,number>;firstPlace:Record<'A'|'B',string>;champions:Record<'A'|'B',string>;rookies:Record<string,USRookieFacts>}):USAnnualAwards {
 const {year,players,results,clubs}=input;if(results.year!==year)throw new USRuleError('calendar');
 const byId=Object.fromEntries(results.players.filter(r=>r.level==='MLB').map(r=>[r.id,r]));
 // Object order matches source award calculation. Do not replace ties with hidden
 // attributes, fictional ballots or fresh random numbers.
 const ordered=Object.keys(players).flatMap(id=>byId[id]?[byId[id]!]:[]),bat=emptyBat(),pit=emptyPit();
 for(const r of ordered){if(r.bat)addInto(bat,r.bat);if(r.pit)addInto(pit,r.pit)}const context=leagueContext(bat,pit);
 const output:USAnnualAwards={version:1,policy:'WA1',year,leagues:{} as USAnnualAwards['leagues']};
 for(const league of ['A','B'] as const){
  const teams=clubs.filter(c=>c.league===league).map(c=>c.id),rows=ordered.filter(r=>teams.includes(r.teamId));
  if(!teams.includes(input.firstPlace[league])||!teams.includes(input.champions[league])||teams.some(c=>!Number.isSafeInteger(input.gamesByClub[c])||input.gamesByClub[c]!<1))throw new USRuleError('clubs');
  const games=Math.max(...teams.map(c=>input.gamesByClub[c]!)),hitters=rows.filter(r=>r.bat&&!isPitcher(players[r.id]!)),pitchers=rows.filter(r=>r.pit&&isPitcher(players[r.id]!));
  const qualifiedBat=hitters.filter(r=>r.bat!.pa>=games*3.1),qualifiedPit=pitchers.filter(r=>r.pit!.outs>=games*3),titles:USAnnualAwards['leagues']['A']['titles']=[];
  const title=(kind:USAwardTitle,pool:USLevelCareerRecord[],value:(r:USLevelCareerRecord)=>number,low=false)=>{
   const best=[...pool].sort((a,b)=>low?value(a)-value(b):value(b)-value(a))[0];if(best&&(low||value(best)>0))titles.push({kind,id:best.id,value:value(best)});
  };
  title('avg',qualifiedBat,r=>avg(r.bat!));title('hr',hitters,r=>r.bat!.hr);title('rbi',hitters,r=>r.bat!.rbi);title('runs',hitters,r=>r.bat!.r);title('hits',hitters,r=>r.bat!.h);title('sb',hitters,r=>r.bat!.sb);title('obp',qualifiedBat,r=>obp(r.bat!));title('slg',qualifiedBat,r=>slg(r.bat!));
  title('wins',pitchers,r=>r.pit!.w);title('era',qualifiedPit,r=>era(r.pit!),true);title('strikeouts',pitchers,r=>r.pit!.k);title('saves',pitchers,r=>r.pit!.sv);title('holds',pitchers,r=>r.pit!.hld);title('winPercentage',pitchers.filter(r=>r.pit!.w+r.pit!.l>=10),r=>r.pit!.w/(r.pit!.w+r.pit!.l));
  const rank=(pool:USLevelCareerRecord[],score:(r:USLevelCareerRecord)=>number)=>pool.map(r=>({id:r.id,clubId:r.teamId,rank:0,score:score(r)})).sort((a,b)=>b.score-a.score).map((r,i)=>({...r,rank:i+1}));
  const unresolvedRookies=rows.filter(r=>!input.rookies[r.id]||usRookieEligibility(input.rookies[r.id]!)==='unknown').map(r=>r.id);
  output.leagues[league]={mvp:rank(rows,r=>r.war+(r.teamId===input.firstPlace[league]?0.5:0)+(r.teamId===input.champions[league]?0.3:0)+titles.filter(t=>t.id===r.id).length*0.2),rookie:rank(rows.filter(r=>input.rookies[r.id]&&usRookieEligibility(input.rookies[r.id]!)==='eligible'),r=>r.war),pitcher:rank(pitchers,r=>pitcherWar(r.pit!,context)),titles,unresolvedRookies};
 }
 return output;
}
