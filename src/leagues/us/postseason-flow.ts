/** Serializable major postseason progression. Only the shared source match engine decides results.
 * Eligibility facts are captured by the career on August 31, never reconstructed from a September roster.
 * https://www.mlb.com/news/mlb-postseason-roster-rules-explained (2026-09-30)
 * https://www.mlb.com/news/mlb-playoff-format-faq */
import type {ArmState,SeasonLine} from '../../league/state';
import {isPitcher,currentValue,starterValue} from '../../league/players';
import {addUSPostseasonBox as addPostBox} from './postseason-stats';
import type {USSeason,USScore} from './season';
import {USRuleError,type USLeague} from './types';
import {wildCardSeries,divisionSeries,series,type USSeries} from './postseason';
import {playUSMatch} from './engine-adapter';
import {recordUSMajorAppearances} from './season';
import {checkMajorRoster,type USRosterPlayer} from './roster';
import {chooseSquad} from './player-supply';
import {resolveUSPlace,type USTieResult} from './tiebreak';
import {majorPostseasonCalendar2026,checkUSPostseasonCalendar,type USMajorPostseasonCalendar} from './postseason-calendar';
import {validateClubs} from './schedule';
import {validISODate} from './calendar';

export interface USPostseasonEligibility {
 cutoff:string;
 /** Eligible at cutoff: 40-man, 60-day IL or explicitly approved exception. No missing-history inference. */
 clubs:Record<string,string[]>;
}
export type USPostRound='wc'|'ds'|'lcs'|'ws';
export interface USLiveSeries extends USSeries {
 round:USPostRound;league:USLeague|'world';dates:string[];
 wins:Record<string,number>;gameIds:string[];winner:string|null;
 /** Each new series requires a fresh roster submission. Locked once its first game starts. */
 rosters:Record<string,string[]>;
 rosterFacts:Record<string,USRosterPlayer[]>;
}
export interface USPostseasonFixture {id:string;seriesId:string;number:number;date:string;home:string;away:string;round:USPostRound}
export interface USMajorPostseason {
 version:1;year:number;seed:string;seeds:Record<USLeague,string[]>;
 calendar:USMajorPostseasonCalendar;eligibility:USPostseasonEligibility;
 series:USLiveSeries[];scores:USScore[];
 lines:Record<string,SeasonLine>;arms:Record<string,ArmState>;rotation:Record<string,number>;
 worldHomeDecision:Extract<USTieResult,{status:'resolved'}>|null;champion:string|null;
 firstMajorAppearances?:USSeason['firstMajorAppearances'];
}
type Context=Pick<USSeason,'seed'|'year'|'clubs'|'players'|'organizations'|'reserve40'|'twoWayQualified'|'firstSignedOn'|'scores'|'qualification'>&Partial<Pick<USSeason,'arms'>>;
const prefix=(s:Pick<USMajorPostseason,'year'>,league:USLeague)=>`us-post:${s.year}:${league}`;
function live(base:USSeries,round:USPostRound,league:USLiveSeries['league'],dates:string[]):USLiveSeries {
 return {...base,round,league,dates:[...dates],wins:{[base.high]:0,[base.low]:0},gameIds:[],winner:null,rosters:{},rosterFacts:{}};
}
/** The caller must preserve this alongside the season in its native save state. */
export function createUSMajorPostseason(s:USSeason,eligibility:USPostseasonEligibility,calendar=majorPostseasonCalendar2026(s.year)):USMajorPostseason {
 validateClubs(s.clubs,s.clubs.length===30?'historical30':'expansion32');
 if(s.next!==s.schedule.length||!s.qualification||eligibility.cutoff!==`${s.year}-08-31`)throw new USRuleError('calendar');
 const end=s.scores.filter(g=>g.level==='MLB').map(g=>g.date).sort().at(-1);
 if(!end)throw new USRuleError('calendar');checkUSPostseasonCalendar(calendar,s.year,end);
 const seeds={} as Record<USLeague,string[]>;
 for(const league of ['A','B'] as const){
  const q=s.qualification.leagues.find(q=>q.league===league);
  if(!q||q.seeds.length!==6||new Set(q.seeds).size!==6||q.seeds.some(id=>!s.clubs.some(c=>c.id===id&&c.league===league)))throw new USRuleError('clubs');
  seeds[league]=[...q.seeds];
  for(const id of q.seeds){
   const ids=eligibility.clubs[id];
   // A player may have left after cutoff. Keep that historical fact; current ownership
   // is checked when a series roster is submitted, not when eligibility is read.
   if(!ids||new Set(ids).size!==ids.length||ids.some(p=>!s.players[p]))throw new USRuleError('roster');
  }
 }
 const post:USMajorPostseason={version:1,year:s.year,seed:s.seed,seeds,calendar:structuredClone(calendar),eligibility:structuredClone(eligibility),
  series:[],scores:[],lines:{},arms:structuredClone(s.arms),rotation:Object.fromEntries(s.clubs.map(c=>[c.id,s.rotation[c.id+':MLB']??0])),worldHomeDecision:null,champion:null};
 for(const league of ['A','B'] as const)post.series.push(...wildCardSeries(seeds[league],prefix(post,league)).map(v=>live(v,'wc',league,calendar.wc)));
 return post;
}
function assertContext(p:USMajorPostseason,s:Context){
 if(p.version!==1||p.year!==s.year||p.seed!==s.seed||!s.qualification)throw new USRuleError('calendar');
 for(const league of ['A','B'] as const)if(JSON.stringify(p.seeds[league])!==JSON.stringify(s.qualification.leagues.find(q=>q.league===league)?.seeds))throw new USRuleError('clubs');
}
function rosterValid(p:USMajorPostseason,s:Context,club:string,ids:readonly string[]):boolean {
 const forty=s.reserve40[club]??[],owned=new Set(Object.values(s.organizations[club]??{}).flat()),eligible=p.eligibility.clubs[club]??[];
 if(ids.length!==26||new Set(ids).size!==26||ids.some(id=>!s.players[id]||!owned.has(id)||!eligible.includes(id)))return false;
 return checkMajorRoster(rosterFacts(s,club,ids),false,true);
}
function rosterFacts(s:Context,club:string,ids:readonly string[]):USRosterPlayer[]{
 const forty=s.reserve40[club]??[];
 return [...new Set([...forty,...ids])].map(id=>({id,role:s.twoWayQualified.includes(id)?'twoWay':isPitcher(s.players[id]!)?'pitcher':'position',on40:forty.includes(id),active:ids.includes(id),majorIL:null}));
}
export function submitUSPostseasonRoster(p:USMajorPostseason,s:Context,seriesId:string,club:string,ids:readonly string[]):void {
 assertContext(p,s);const match=p.series.find(v=>v.id===seriesId);
 if(!match||match.winner||match.gameIds.length||![match.high,match.low].includes(club)||!rosterValid(p,s,club,ids))throw new USRuleError('roster');
 match.rosters[club]=[...ids];
 match.rosterFacts[club]=rosterFacts(s,club,ids);
}
/** Source public scouting/lineup preferences, without changing player ability or pitcher probabilities. */
export function autoSubmitUSPostseasonRosters(p:USMajorPostseason,s:Context):void {
 assertContext(p,s);
 const submissions:{seriesId:string;club:string;ids:string[]}[]=[];
 for(const match of p.series)if(!match.winner&&!match.gameIds.length)for(const club of [match.high,match.low])if(!match.rosters[club]){
  const owned=new Set(Object.values(s.organizations[club]??{}).flat()),forty=s.reserve40[club]??[];
  const pool=(p.eligibility.clubs[club]??[]).filter(id=>owned.has(id)&&forty.includes(id)).map(id=>s.players[id]!);
  let ids:string[];
  const pitchers=pool.filter(isPitcher),hitters=pool.filter(v=>!isPitcher(v));
  if(pitchers.length>=13&&hitters.length>=13&&hitters.filter(v=>v.position==='C').length>=2)ids=chooseSquad(pool,26);
  else {
   // Two catchers and a 13/13 split are selection preferences, not eligibility
   // rules. Aging can remove a secondary catcher without invalidating the active26.
   const active=s.organizations[club]?.MLB.filter(id=>pool.some(v=>v.id===id))??[];
   if(active.length===26&&active.filter(id=>isPitcher(s.players[id]!)).length>=5&&rosterValid(p,s,club,active))ids=[...active];
   else {
    const order=(a:typeof pool[number],b:typeof pool[number])=>currentValue(b)-currentValue(a)||a.id.localeCompare(b.id,'en');
    const pitchingCount=Math.min(13,pitchers.length);
    if(pitchingCount<5||hitters.length<26-pitchingCount)throw new USRuleError('roster');
    const rotation=[...pitchers].sort((a,b)=>Number(b.role==='SP')-Number(a.role==='SP')||starterValue(b.scouting.tools)-starterValue(a.scouting.tools)||order(a,b)).slice(0,5);
    const rest=pitchers.filter(v=>!rotation.includes(v)).sort(order).slice(0,pitchingCount-5);
    ids=[...rotation,...rest,...hitters.sort(order).slice(0,26-pitchingCount)].map(v=>v.id);
   }
  }
  if(!rosterValid(p,s,club,ids))throw new USRuleError('roster');
  submissions.push({seriesId:match.id,club,ids});
 }
 for(const item of submissions)submitUSPostseasonRoster(p,s,item.seriesId,item.club,item.ids);
}
export function nextUSPostseasonFixture(p:USMajorPostseason):USPostseasonFixture|null {
 const fixtures=p.series.filter(v=>!v.winner).map(v=>{
  const i=v.gameIds.length,host=v.homeOrder[i],date=v.dates[i];if(!host||!date)throw new USRuleError('calendar');
  return {id:`${v.id}:g${i+1}`,seriesId:v.id,number:i+1,date,home:host==='high'?v.high:v.low,away:host==='high'?v.low:v.high,round:v.round};
 });
 return fixtures.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id,'en'))[0]??null;
}
function advanceBracket(p:USMajorPostseason,s:Context):void {
 for(const league of ['A','B'] as const){
  const own=p.series.filter(v=>v.league===league),wc=own.filter(v=>v.round==='wc'),ds=own.filter(v=>v.round==='ds'),lcs=own.find(v=>v.round==='lcs'),seeds=p.seeds[league],pre=prefix(p,league);
  if(!ds.length&&wc.every(v=>v.winner))p.series.push(...divisionSeries(seeds,wc.find(v=>v.id.endsWith('wc36'))!.winner!,wc.find(v=>v.id.endsWith('wc45'))!.winner!,pre).map(v=>live(v,'ds',league,p.calendar.ds[league])));
  if(!lcs&&ds.length===2&&ds.every(v=>v.winner)){
   const winners=ds.map(v=>v.winner!).sort((a,b)=>seeds.indexOf(a)-seeds.indexOf(b));
   p.series.push(live(series(`${pre}:lcs`,winners[0]!,winners[1]!,4),'lcs',league,p.calendar.lcs[league]));
  }
 }
 const finals=p.series.filter(v=>v.round==='lcs'),world=p.series.find(v=>v.round==='ws');
 if(!world&&finals.length===2&&finals.every(v=>v.winner)){
  const ids=finals.map(v=>v.winner!),decision=resolveUSPlace(ids,{clubs:s.clubs,scores:s.scores,drawSeed:s.seed,secondHalfStart:s.qualification!.secondHalfStart});
  if(decision.status!=='resolved')throw new USRuleError('calendar');
  p.worldHomeDecision=decision;p.series.push(live(series(`us-post:${p.year}:world`,decision.winner,ids.find(id=>id!==decision.winner)!,4),'ws','world',p.calendar.ws));
 }
 if(world?.winner)p.champion=world.winner;
}
function recordScore(p:USMajorPostseason,s:Context,fixture:USPostseasonFixture,score:USScore):void {
 const match=p.series.find(v=>v.id===fixture.seriesId)!,winner=score.hs>score.as?score.home:score.away;
 match.gameIds.push(score.id);match.wins[winner]=(match.wins[winner]??0)+1;
 if(match.wins[winner]===match.winsNeeded)match.winner=winner;
 p.scores.push(score);advanceBracket(p,s);
}
/** A whole game commits atomically. Postseason never increments regular-season service, standings or statistics. */
export function nextUSMajorPostseasonGame(p:USMajorPostseason,s:Context,framing:0|0.5|1,keepLog=false){
 assertContext(p,s);const fixture=nextUSPostseasonFixture(p);if(!fixture){if(!p.champion)throw new USRuleError('clubs');return null;}
 const match=p.series.find(v=>v.id===fixture.seriesId)!;
 for(const club of [fixture.home,fixture.away]){
  if(!rosterValid(p,s,club,match.rosters[club]??[]))throw new USRuleError('roster');
  for(const id of match.rosters[club]!)if(s.firstSignedOn?.[id]&&s.firstSignedOn[id]!>fixture.date)throw new USRuleError('contract');
 }
 const arms={...s.arms};for(const [id,a] of Object.entries(p.arms))if(!arms[id]||a.lastDate>arms[id]!.lastDate)arms[id]=a;
 const result=playUSMatch({...s,arms,rotation:p.rotation,lines:p.lines},{id:fixture.id,date:fixture.date,home:{id:fixture.home,players:match.rosters[fixture.home]!},away:{id:fixture.away,players:match.rosters[fixture.away]!},postseason:true,framing,keepLog});
 const draft=structuredClone(p);
 addPostBox(draft.lines,result.box.home);addPostBox(draft.lines,result.box.away);Object.assign(draft.arms,result.arms);Object.assign(draft.rotation,result.rotation);
 recordScore(draft,s,fixture,{id:fixture.id,date:fixture.date,level:'MLB',home:fixture.home,away:fixture.away,hs:result.box.home.runs,as:result.box.away.runs,innings:result.box.innings});
 recordUSMajorAppearances(draft,fixture.date,result.box);Object.assign(p,draft);return {box:result.box,log:result.log,fixture};
}

/** Save integrity: reconstruct bracket progression from saved scores without replaying any result engine. */
export function checkUSMajorPostseason(p:USMajorPostseason,s:USSeason):boolean {
 try {
  const finite=(v:unknown):boolean=>typeof v==='number'?Number.isFinite(v):Array.isArray(v)?v.every(finite):v&&typeof v==='object'?Object.values(v).every(finite):true;
  if(!finite(p)||!p.arms||!p.rotation||!p.lines)return false;
  assertContext(p,s);const expected=createUSMajorPostseason(s,p.eligibility,p.calendar);
  for(const score of p.scores){
   const f=nextUSPostseasonFixture(expected);
   if(!f||score.id!==f.id||score.date!==f.date||score.home!==f.home||score.away!==f.away||score.level!=='MLB'||!Number.isSafeInteger(score.hs)||!Number.isSafeInteger(score.as)||score.hs<0||score.as<0||score.hs===score.as||!Number.isSafeInteger(score.innings)||score.innings<9)return false;
   recordScore(expected,s,f,score);
  }
  if(expected.champion!==p.champion||JSON.stringify(expected.worldHomeDecision)!==JSON.stringify(p.worldHomeDecision)||expected.series.length!==p.series.length)return false;
  const latest=[...s.scores.map(g=>g.date),...p.scores.map(g=>g.date)].sort().at(-1)!;
  if(Object.entries(p.arms).some(([id,arm])=>!s.players[id]||!validISODate(arm.lastDate)||arm.lastDate>latest||!Number.isSafeInteger(arm.lastPitches)||arm.lastPitches<0||!Number.isSafeInteger(arm.streak)||arm.streak<1))return false;
  if(Object.entries(p.rotation).some(([id,index])=>!s.clubs.some(c=>c.id===id)||!Number.isSafeInteger(index)||index<0))return false;
  if(Object.entries(p.lines).some(([id,line])=>!s.players[id]||!s.clubs.some(c=>c.id===line.teamId)||line.days!==0||line.lost!==0))return false;
  // This map stores first appearances within the postseason. Regular-season
  // appearances take precedence when the career book combines both maps.
  for(const [id,a] of Object.entries(p.firstMajorAppearances??{}))if(!s.players[id]||!validISODate(a.date)||!p.scores.some(g=>g.date===a.date&&(g.home===a.clubId||g.away===a.clubId))||p.lines[id]?.teamId!==a.clubId||!(p.lines[id]?.bat?.g||p.lines[id]?.pit?.g))return false;
  if(Object.values(p.lines).reduce((n,l)=>n+(l.bat?.r??0),0)!==p.scores.reduce((n,g)=>n+g.hs+g.as,0))return false;
  return expected.series.every((match,i)=>{
   const actual=p.series[i];if(!actual)return false;
   const {rosters,rosterFacts:facts,...shape}=actual,{rosters:_unused,rosterFacts:_facts,...want}=match;
   return JSON.stringify(shape)===JSON.stringify(want)&&[actual.high,actual.low].every(id=>{
    const ids=rosters[id],snapshot=facts[id];if(!ids)return !actual.gameIds.length&&!snapshot;
    // Completed series keep their original 40-man/designation evidence even if a player
    // is legitimately removed later. Never validate a past roster against today's roster.
    return ids.length===26&&new Set(ids).size===26&&ids.every(pid=>s.players[pid]&&p.eligibility.clubs[id]?.includes(pid))&&Array.isArray(snapshot)&&checkMajorRoster(snapshot,false,true)&&snapshot.every(v=>!!s.players[v.id])&&JSON.stringify(snapshot.filter(v=>v.active).map(v=>v.id).sort())===JSON.stringify([...ids].sort());
   });
  });
 }catch{return false;}
}
