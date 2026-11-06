/** Domestic 2026 structures only. Real winners/scores never enter the simulator.
 * Procedures: https://www.mlb.com/milb/events/playoffs/procedures
 * Original calendar slots and hosting divisions: official StatsAPI 2026 postseason
 * games (see docs/us-historical-minor-postseason-sources.txt).
 */
import type {ArmState,SeasonLine} from '../../league/state';
import type {USSeason,USScore} from './season';
import {USRuleError,MINOR_LEVELS,type MinorLevel} from './types';
import {historicalAffiliates,historicalMinorLeagues} from './historical-affiliates';
import {validateClubs} from './schedule';
import {validISODate} from './calendar';
import {resolveUSMinorPlace,type USMinorTieDecision} from './minor-tiebreak';
import {playUSMatch} from './engine-adapter';
import {addUSPostseasonBox} from './postseason-stats';
import {INITIAL_ROSTER_TARGETS} from './economy';

export interface HistoricalMinorSeries {
 id:string;league:number|'national';level:MinorLevel;round:'division'|'semifinal'|'championship'|'national';
 high:string;low:string;winsNeeded:1|2|3;homeOrder:('high'|'low')[];dates:string[];
 wins:Record<string,number>;gameIds:string[];winner:string|null;rosters:Record<string,string[]>;
}
export interface HistoricalMinorLeaguePost {
 league:number;level:MinorLevel;kind:'tripleA'|'splitDivisions'|'northwest'|'complex';
 /** In split formats: each first-half winner precedes its distinct second-half qualifier. */
 qualifiers:Record<string,string[]>;seeds:string[];decisions:USMinorTieDecision[];series:HistoricalMinorSeries[];champion:string|null;
}
export interface USHistoricalMinorPostseason {
 version:1;seed:string;year:number;policy:{exhausted:'draw'|'unresolved'};
 leagues:Record<string,HistoricalMinorLeaguePost>;national:HistoricalMinorSeries|null;
 scores:USScore[];arms:Record<string,ArmState>;rotation:Record<string,number>;lines:Record<MinorLevel,Record<string,SeasonLine>>;completed:boolean;
}
export interface HistoricalMinorFixture {id:string;seriesId:string;league:number|'national';level:MinorLevel;round:HistoricalMinorSeries['round'];number:number;date:string;home:string;away:string}
const definitions=historicalMinorLeagues();
const affiliates=historicalAffiliates();
const definition=(id:number)=>{const d=definitions.find(v=>v.id===id);if(!d)throw new USRuleError('clubs');return d;};
const kind=(id:number):HistoricalMinorLeaguePost['kind']=>[112,117].includes(id)?'tripleA':id===126?'northwest':[121,124].includes(id)?'complex':'splitDivisions';
const dated=(year:number,dates:string[])=>dates.map(d=>`${year}-${d}`);
export function historicalMinorPostseasonLeagueIds():number[]{return definitions.map(d=>d.id);}
/** First-half club hosts the final two division games; 2026 divisional champion
 * hosting order is fixed by the reference-year calendar, not chosen from simulated wins. */
export function historicalMinorPostseasonCalendar(year:number,id:number){
 const d=definition(id),format=kind(id),aa=d.level==='AA';
 return format==='complex'?{first:dated(year,['07-25']),final:dated(year,['07-26','07-27','07-28'])}:
  format==='tripleA'?{first:dated(year,['09-22','09-23','09-24']),final:[]}:
  format==='northwest'?{first:dated(year,['09-08','09-09','09-11','09-12','09-13']),final:[]}:
  {first:dated(year,aa?['09-15','09-17','09-18']:['09-08','09-10','09-11']),final:dated(year,aa?['09-20','09-22','09-23']:['09-13','09-15','09-16'])};
}
function members(id:number){return affiliates.filter(a=>a.league===id);}
export function readyHistoricalMinorLeagues(s:USSeason):number[]{
 const played=new Set(s.scores.map(g=>g.id));
 return definitions.filter(d=>{const clubs=new Set(members(d.id).map(a=>a.club)),fixtures=s.schedule.filter(g=>g.level===d.level&&clubs.has(g.home)&&clubs.has(g.away));return fixtures.length>0&&fixtures.every(g=>played.has(g.id));}).map(d=>d.id);
}
class PendingMinorTie extends Error {constructor(readonly decision:USMinorTieDecision){super('Unresolved historical minor tiebreak');}}
function qualify(s:USSeason,id:number,policy:USHistoricalMinorPostseason['policy']):HistoricalMinorLeaguePost {
 const d=definition(id),format=kind(id),own=members(id),level=d.level as MinorLevel,decisions:USMinorTieDecision[]=[],qualifiers:Record<string,string[]>={},seeds:string[]=[];
 const choose=(ids:string[],from?:string,through?:string)=>{
  const result=resolveUSMinorPlace(ids,s.scores,level,`${s.seed}|historical|${id}`,{recent:'extend',exhausted:policy.exhausted},from,through);decisions.push(result);if(result.status!=='resolved')throw new PendingMinorTie(result);return result.winner;
 };
 const pair=(ids:string[])=>{
  if(!d.firstHalfEnd||!d.secondHalfStart)throw new USRuleError('calendar');
  const first=choose(ids,undefined,`${s.year}${d.firstHalfEnd.slice(4)}`),second=choose(ids.filter(v=>v!==first),`${s.year}${d.secondHalfStart.slice(4)}`);
  return [first,second];
 };
 if(format==='complex'){
  for(const div of d.divisions)seeds.push(choose(own.filter(a=>a.division===div.id).map(a=>a.club)));
  seeds.push(choose(own.map(a=>a.club).filter(v=>!seeds.includes(v))));
  const unordered=[...seeds];seeds.length=0;while(unordered.length){const selected=choose(unordered);seeds.push(selected);unordered.splice(unordered.indexOf(selected),1);}
 }else if(format==='splitDivisions')for(const div of d.divisions)qualifiers[String(div.id)]=pair(own.filter(a=>a.division===div.id).map(a=>a.club));
 else qualifiers.league=pair(own.map(a=>a.club));
 return {league:id,level,kind:format,qualifiers,seeds,decisions,series:[],champion:null};
}
function match(id:string,league:number|'national',level:MinorLevel,round:HistoricalMinorSeries['round'],high:string,low:string,winsNeeded:1|2|3,homeOrder:HistoricalMinorSeries['homeOrder'],dates:string[]):HistoricalMinorSeries {
 if(!high||!low||high===low||dates.length!==winsNeeded*2-1||homeOrder.length!==dates.length||dates.some((d,i)=>!validISODate(d)||i>0&&d<=dates[i-1]!))throw new USRuleError('calendar');
 return {id,league,level,round,high,low,winsNeeded,homeOrder,dates,wins:{[high]:0,[low]:0},gameIds:[],winner:null,rosters:{}};
}
function startLeague(s:USSeason,id:number,policy:USHistoricalMinorPostseason['policy']):HistoricalMinorLeaguePost {
 const q=qualify(s,id,policy),calendar=historicalMinorPostseasonCalendar(s.year,id),pre=`us-historical-post:${s.year}:${id}`;
 const clubIds=new Set(members(id).map(a=>a.club)),regularEnd=s.schedule.filter(g=>g.level===q.level&&clubIds.has(g.home)&&clubIds.has(g.away)).map(g=>g.date).sort().at(-1)!;
 if(calendar.first[0]!<=regularEnd)throw new USRuleError('calendar');
 if(q.kind==='complex')q.series.push(match(pre+':semi14',id,q.level,'semifinal',q.seeds[0]!,q.seeds[3]!,1,['high'],calendar.first),match(pre+':semi23',id,q.level,'semifinal',q.seeds[1]!,q.seeds[2]!,1,['high'],calendar.first));
 else if(q.kind==='splitDivisions')for(const [division,pair] of Object.entries(q.qualifiers))q.series.push(match(`${pre}:division${division}`,id,q.level,'division',pair[0]!,pair[1]!,2,['low','high','high'],calendar.first));
 else {const pair=q.qualifiers.league!;q.series.push(match(pre+':championship',id,q.level,'championship',pair[0]!,pair[1]!,q.kind==='northwest'?3:2,q.kind==='northwest'?['low','low','high','high','high']:['high','high','high'],calendar.first));}
 return q;
}
/** The saved-draw exception is the user's approved US-wide exhausted-tie fallback. */
export function createUSHistoricalMinorPostseason(s:USSeason,policy:USHistoricalMinorPostseason['policy']={exhausted:'draw'}):USHistoricalMinorPostseason {
 validateClubs(s.clubs,'historical30');if(!['draw','unresolved'].includes(policy.exhausted))throw new USRuleError('clubs');
 return {version:1,seed:s.seed,year:s.year,policy:{...policy},leagues:{},national:null,scores:[],arms:{},rotation:{},lines:Object.fromEntries(MINOR_LEVELS.map(l=>[l,{}])) as USHistoricalMinorPostseason['lines'],completed:false};
}
/** Call after regular games/roster actions; all fully completed leagues can start independently. */
export function refreshUSHistoricalMinorPostseason(p:USHistoricalMinorPostseason,s:USSeason):{created:number[];unresolved:{league:number;decision:USMinorTieDecision}[]} {
 assertContext(p,s);const created:number[]=[],unresolved:{league:number;decision:USMinorTieDecision}[]=[];
 for(const id of readyHistoricalMinorLeagues(s))if(!p.leagues[id]){
  try{p.leagues[id]=startLeague(s,id,p.policy);created.push(id);}catch(error){if(error instanceof PendingMinorTie)unresolved.push({league:id,decision:error.decision});else throw error;}
 }
 return {created,unresolved};
}
function assertContext(p:USHistoricalMinorPostseason,s:USSeason){if(p.version!==1||p.seed!==s.seed||p.year!==s.year)throw new USRuleError('calendar');}
const series=(p:USHistoricalMinorPostseason)=>[...Object.values(p.leagues).flatMap(q=>q.series),...(p.national?[p.national]:[])];
export function nextHistoricalMinorFixture(p:USHistoricalMinorPostseason):HistoricalMinorFixture|null {
 return series(p).filter(v=>!v.winner).map(v=>{const i=v.gameIds.length,date=v.dates[i],host=v.homeOrder[i];if(!date||!host)throw new USRuleError('calendar');return {id:`${v.id}:g${i+1}`,seriesId:v.id,league:v.league,level:v.level,round:v.round,number:i+1,date,home:host==='high'?v.high:v.low,away:host==='high'?v.low:v.high};}).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id,'en'))[0]??null;
}
export function autoSubmitUSHistoricalMinorPostseasonRosters(p:USHistoricalMinorPostseason,s:USSeason):void {
 assertContext(p,s);const pending:{match:HistoricalMinorSeries;club:string;ids:string[]}[]=[];
 for(const m of series(p))if(!m.winner&&!m.gameIds.length)for(const club of [m.high,m.low])if(!m.rosters[club]){
  const ids=s.organizations[club]?.[m.level];if(!ids||ids.length<18||ids.length>INITIAL_ROSTER_TARGETS[m.level]||new Set(ids).size!==ids.length||ids.some(id=>!s.players[id]))throw new USRuleError('roster');pending.push({match:m,club,ids:[...ids]});
 }
 for(const v of pending)v.match.rosters[v.club]=v.ids;
}
function advance(p:USHistoricalMinorPostseason,q:HistoricalMinorLeaguePost):void {
 const championship=q.series.find(v=>v.round==='championship');
 if(championship?.winner)q.champion=championship.winner;
 if(!championship&&q.series.length===2&&q.series.every(v=>v.winner)){
  const ids=q.series.map(v=>v.winner!),calendar=historicalMinorPostseasonCalendar(p.year,q.league);
  // Every 2026 full-season championship hosts the first game in the second
  // listed division (South/West/Southwest), then the first division twice.
  const high=q.kind==='complex'?[...ids].sort((a,b)=>q.seeds.indexOf(a)-q.seeds.indexOf(b))[0]!:ids.find(id=>members(q.league).find(a=>a.club===id)!.division===definition(q.league).divisions[0]!.id)!;
  q.series.push(match(`us-historical-post:${p.year}:${q.league}:championship`,q.league,q.level,'championship',high,ids.find(v=>v!==high)!,2,['low','high','high'],calendar.final));
 }
 const pcl=p.leagues[112]?.champion,international=p.leagues[117]?.champion;
 if(!p.national&&pcl&&international)p.national=match(`us-historical-post:${p.year}:national`,'national','AAA','national',pcl,international,1,['high'],[`${p.year}-09-26`]);
 p.completed=definitions.every(d=>!!p.leagues[d.id]?.champion)&&!!p.national?.winner;
}
function record(p:USHistoricalMinorPostseason,f:HistoricalMinorFixture,score:USScore){
 const m=series(p).find(v=>v.id===f.seriesId)!,winner=score.hs>score.as?score.home:score.away;m.gameIds.push(score.id);m.wins[winner]=(m.wins[winner]??0)+1;if(m.wins[winner]===m.winsNeeded)m.winner=winner;p.scores.push(score);
 if(m.league!=='national')advance(p,p.leagues[m.league]!);else p.completed=definitions.every(d=>!!p.leagues[d.id]?.champion)&&!!p.national?.winner;
}
/** Date ordering belongs to the career coordinator. Merge returned arms into season.arms,
 * then compare this module's peek with the next regular/major postseason fixture. */
export function nextUSHistoricalMinorPostseasonGame(p:USHistoricalMinorPostseason,s:USSeason,framing:0|0.5|1,keepLog=false){
 assertContext(p,s);const f=nextHistoricalMinorFixture(p);if(!f)return null;
 const m=series(p).find(v=>v.id===f.seriesId)!;
 for(const club of [f.home,f.away]){const ids=m.rosters[club];if(!ids||ids.length<18||ids.length>INITIAL_ROSTER_TARGETS[f.level]||new Set(ids).size!==ids.length||ids.some(id=>!s.organizations[club]![f.level].includes(id)||!s.players[id]||s.firstSignedOn?.[id]&&s.firstSignedOn[id]!>f.date))throw new USRuleError('roster');}
 const arms={...s.arms};for(const [id,a] of Object.entries(p.arms))if(!arms[id]||a.lastDate>arms[id]!.lastDate)arms[id]=a;
 const rotation=Object.fromEntries([f.home,f.away].map(club=>[club,p.rotation[club+':'+f.level]??s.rotation[club+':'+f.level]??0]));
 const result=playUSMatch({...s,arms,rotation,lines:p.lines[f.level]},{id:f.id,date:f.date,home:{id:f.home,players:m.rosters[f.home]!},away:{id:f.away,players:m.rosters[f.away]!},postseason:true,minorLeague:true,extraInnings:'automaticRunner',framing,keepLog});
 const draft=structuredClone(p);addUSPostseasonBox(draft.lines[f.level],result.box.home);addUSPostseasonBox(draft.lines[f.level],result.box.away);Object.assign(draft.arms,result.arms);
 const rotations=Object.fromEntries(Object.entries(result.rotation).map(([club,n])=>[club+':'+f.level,n]));Object.assign(draft.rotation,rotations);
 record(draft,f,{id:f.id,date:f.date,level:f.level,home:f.home,away:f.away,hs:result.box.home.runs,as:result.box.away.runs,innings:result.box.innings});Object.assign(p,draft);return {box:result.box,log:result.log,fixture:f,arms:result.arms,rotation:rotations};
}
export function checkUSHistoricalMinorPostseason(p:USHistoricalMinorPostseason,s:USSeason):boolean {
 try{
  assertContext(p,s);const finite=(v:unknown):boolean=>typeof v==='number'?Number.isFinite(v):Array.isArray(v)?v.every(finite):v&&typeof v==='object'?Object.values(v).every(finite):true;if(!finite(p))return false;
  const fresh=createUSHistoricalMinorPostseason(s,p.policy),ready=new Set(readyHistoricalMinorLeagues(s));
  for(const id of Object.keys(p.leagues).map(Number)){if(!ready.has(id))return false;fresh.leagues[id]=startLeague(s,id,p.policy);}
  for(const score of p.scores){const f=nextHistoricalMinorFixture(fresh);if(!f||score.id!==f.id||score.date!==f.date||score.level!==f.level||score.home!==f.home||score.away!==f.away||![score.hs,score.as,score.innings].every(Number.isSafeInteger)||score.hs<0||score.as<0||score.hs===score.as||score.innings<9)return false;record(fresh,f,score);}
  if(p.completed!==fresh.completed)return false;
  const rotationKeys=new Set(s.clubs.flatMap(c=>MINOR_LEVELS.map(level=>c.id+':'+level)));
  if(Object.entries(p.rotation).some(([id,index])=>!rotationKeys.has(id)||!Number.isSafeInteger(index)||index<0))return false;
  const strip=(q:USHistoricalMinorPostseason)=>({leagues:Object.fromEntries(Object.entries(q.leagues).map(([id,l])=>[id,{...l,series:l.series.map(({rosters,...m})=>m)}])),national:q.national?(({rosters,...m})=>m)(q.national):null});
  if(JSON.stringify(strip(p))!==JSON.stringify(strip(fresh)))return false;
  for(const m of series(p))for(const club of [m.high,m.low]){const ids=m.rosters[club];if(!ids){if(m.gameIds.length)return false;}else if(ids.length<18||ids.length>INITIAL_ROSTER_TARGETS[m.level]||new Set(ids).size!==ids.length||ids.some(id=>!s.players[id]))return false;}
  for(const level of MINOR_LEVELS)if(Object.entries(p.lines[level]).some(([id,l])=>!s.players[id]||l.days!==0||l.lost!==0)||Object.values(p.lines[level]).reduce((n,l)=>n+(l.bat?.r??0),0)!==p.scores.filter(g=>g.level===level).reduce((n,g)=>n+g.hs+g.as,0))return false;
  return Object.entries(p.arms).every(([id,a])=>!!s.players[id]&&validISODate(a.lastDate)&&Number.isSafeInteger(a.lastPitches)&&a.lastPitches>=0&&Number.isSafeInteger(a.streak)&&a.streak>=1);
 }catch{return false;}
}
