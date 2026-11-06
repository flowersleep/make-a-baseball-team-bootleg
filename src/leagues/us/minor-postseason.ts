/** Explicit M1 extension policies. No proposed variant is selected as a hidden default. */
import type {ArmState,SeasonLine} from '../../league/state';
import type {USSeason,USScore} from './season';
import {USRuleError,type MinorLevel,type USLeague} from './types';
import {validateClubs} from './schedule';
import {addCalendarDays,validISODate} from './calendar';
import {US_RULES} from './rules';
import {INITIAL_ROSTER_TARGETS} from './economy';
import {resolveUSMinorPlace,type USMinorTieDecision} from './minor-tiebreak';
import {playUSMatch} from './engine-adapter';
import {addUSPostseasonBox} from './postseason-stats';
export interface USM1Policy {version:1;variant:'M1-C'|'M1-W';tie:'headToHead-last20-draw';extraInnings:'automaticRunner'}
/** User confirmed M1-C on 2026-10-28. MiLB extra-inning rule: OBR 7.01(b)(2),
 * with 7.02(g)'s postseason exception limited to MLB; confirmed by official
 * 2026 ACL final game843850 and AA division game851001 runner_placed events. */
export const US_M1_POSTSEASON_POLICY:Readonly<USM1Policy>={version:1,variant:'M1-C',tie:'headToHead-last20-draw',extraInnings:'automaticRunner'};
export interface USMinorSeries {id:string;round:'semifinal'|'final';high:string;low:string;homeOrder:('high'|'low')[];dates:string[];wins:Record<string,number>;gameIds:string[];winner:string|null;rosters:Record<string,string[]>}
export interface USM1Postseason {
 version:1;seed:string;year:number;level:MinorLevel;policy:USM1Policy;regularEnd:string;
 seeds:Record<USLeague,string[]>;decisions:USMinorTieDecision[];series:USMinorSeries[];scores:USScore[];
 arms:Record<string,ArmState>;rotation:Record<string,number>;lines:Record<string,SeasonLine>;champion:string|null;
}
export interface USMinorPostseasonFixture {id:string;seriesId:string;date:string;home:string;away:string;number:number;round:USMinorSeries['round'];level:MinorLevel}
const tiePolicy={recent:'last20' as const,exhausted:'draw' as const};
const roundDates=(end:string,round:USMinorSeries['round'])=>[1,2,3].map(n=>addCalendarDays(end,n+(round==='final'?4:0)));
function resolve(p:Pick<USM1Postseason,'seed'|'level'|'decisions'>,s:USSeason,ids:string[]):string {
 const d=resolveUSMinorPlace(ids,s.scores,p.level,p.seed,tiePolicy);if(d.status!=='resolved')throw new USRuleError('calendar');p.decisions.push(d);return d.winner;
}
function addSeries(p:USM1Postseason,s:USSeason,id:string,round:USMinorSeries['round'],pair:string[]):void {
 const high=resolve(p,s,pair),low=pair.find(id=>id!==high)!;
 p.series.push({id,round,high,low,homeOrder:p.policy.variant==='M1-C'?['high','high','high']:['low','high','high'],dates:roundDates(p.regularEnd,round),wins:{[high]:0,[low]:0},gameIds:[],winner:null,rosters:{}});
}
export function createUSM1Postseason(s:USSeason,level:MinorLevel,policy:USM1Policy=US_M1_POSTSEASON_POLICY):USM1Postseason {
 validateClubs(s.clubs);if(policy?.version!==1||!['M1-C','M1-W'].includes(policy.variant)||policy.tie!=='headToHead-last20-draw'||policy.extraInnings!=='automaticRunner')throw new USRuleError('clubs');
 const expected=s.schedule.filter(g=>g.level===level),played=s.scores.filter(g=>g.level===level);
 if(!expected.length||expected.length!==played.length||expected.some(g=>!played.some(v=>g.id===v.id))||s.clubs.some(c=>played.filter(g=>g.home===c.id||g.away===c.id).length!==US_RULES.minorGames[level]))throw new USRuleError('calendar');
 const regularEnd=expected.map(g=>g.date).sort().at(-1)!;
 if(Number(roundDates(regularEnd,'final').at(-1)!.slice(0,4))!==s.year)throw new USRuleError('calendar');
 const p:USM1Postseason={version:1,seed:s.seed,year:s.year,level,policy:structuredClone(policy),regularEnd,seeds:{A:[],B:[]},decisions:[],series:[],scores:[],arms:structuredClone(s.arms),rotation:Object.fromEntries(s.clubs.map(c=>[c.id,s.rotation[c.id+':'+level]??0])),lines:{},champion:null};
 for(const group of ['A','B'] as const){let ids=s.clubs.filter(c=>c.league===group).map(c=>c.id);for(let i=0;i<2;i++){const winner=resolve(p,s,ids);p.seeds[group].push(winner);ids=ids.filter(id=>id!==winner);}}
 const pairs=policy.variant==='M1-C'?[[p.seeds.A[0]!,p.seeds.B[1]!],[p.seeds.B[0]!,p.seeds.A[1]!]]:[[...p.seeds.A],[...p.seeds.B]];
 pairs.forEach((pair,i)=>addSeries(p,s,`us-minor-post:${s.year}:${level}:semi${i+1}`,'semifinal',pair));return p;
}
function assertContext(p:USM1Postseason,s:USSeason){if(p.version!==1||p.year!==s.year||p.seed!==s.seed)throw new USRuleError('calendar');}
export function submitUSMinorPostseasonRoster(p:USM1Postseason,s:USSeason,seriesId:string,club:string,ids:readonly string[]):void {
 assertContext(p,s);const match=p.series.find(v=>v.id===seriesId),owned=s.organizations[club]?.[p.level]??[];
 if(!match||match.gameIds.length||match.winner||![match.high,match.low].includes(club)||ids.length<18||ids.length>INITIAL_ROSTER_TARGETS[p.level]||new Set(ids).size!==ids.length||ids.some(id=>!owned.includes(id)||!s.players[id]))throw new USRuleError('roster');
 match.rosters[club]=[...ids];
}
export function autoSubmitUSMinorPostseasonRosters(p:USM1Postseason,s:USSeason):void {
 assertContext(p,s);for(const m of p.series)if(!m.winner&&!m.gameIds.length)for(const id of [m.high,m.low])if(!m.rosters[id])submitUSMinorPostseasonRoster(p,s,m.id,id,s.organizations[id]![p.level]);
}
export function nextUSMinorPostseasonFixture(p:USM1Postseason):USMinorPostseasonFixture|null {
 return p.series.filter(v=>!v.winner).map(v=>{
  const i=v.gameIds.length,date=v.dates[i],host=v.homeOrder[i];if(!date||!host)throw new USRuleError('calendar');
  return {id:`${v.id}:g${i+1}`,seriesId:v.id,date,home:host==='high'?v.high:v.low,away:host==='high'?v.low:v.high,number:i+1,round:v.round,level:p.level};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id,'en'))[0]??null;
}
function record(p:USM1Postseason,s:USSeason,f:USMinorPostseasonFixture,score:USScore){
 const match=p.series.find(v=>v.id===f.seriesId)!,winner=score.hs>score.as?score.home:score.away;
 match.gameIds.push(score.id);match.wins[winner]=(match.wins[winner]??0)+1;if(match.wins[winner]===2)match.winner=winner;p.scores.push(score);
 if(match.round==='final'&&match.winner)p.champion=match.winner;
 const semifinals=p.series.filter(v=>v.round==='semifinal');
 if(p.series.length===2&&semifinals.every(v=>v.winner))addSeries(p,s,`us-minor-post:${p.year}:${p.level}:final`,'final',semifinals.map(v=>v.winner!));
}
export function nextUSMinorPostseasonGame(p:USM1Postseason,s:USSeason,framing:0|0.5|1,keepLog=false){
 assertContext(p,s);const f=nextUSMinorPostseasonFixture(p);if(!f){if(!p.champion)throw new USRuleError('clubs');return null;}
 const match=p.series.find(v=>v.id===f.seriesId)!;
 for(const club of [f.home,f.away]){const ids=match.rosters[club];if(!ids||ids.length<18||ids.length>INITIAL_ROSTER_TARGETS[p.level]||new Set(ids).size!==ids.length||ids.some(id=>!s.organizations[club]![p.level].includes(id)||!s.players[id]||s.firstSignedOn?.[id]&&s.firstSignedOn[id]!>f.date))throw new USRuleError('roster');}
 const arms={...s.arms};for(const [id,a] of Object.entries(p.arms))if(!arms[id]||a.lastDate>arms[id]!.lastDate)arms[id]=a;
 const r=playUSMatch({...s,arms,rotation:p.rotation,lines:p.lines},{id:f.id,date:f.date,home:{id:f.home,players:match.rosters[f.home]!},away:{id:f.away,players:match.rosters[f.away]!},postseason:true,minorLeague:true,extraInnings:p.policy.extraInnings,framing,keepLog});
 const draft=structuredClone(p);addUSPostseasonBox(draft.lines,r.box.home);addUSPostseasonBox(draft.lines,r.box.away);Object.assign(draft.arms,r.arms);Object.assign(draft.rotation,r.rotation);
 record(draft,s,f,{id:f.id,date:f.date,level:p.level,home:f.home,away:f.away,hs:r.box.home.runs,as:r.box.away.runs,innings:r.box.innings});Object.assign(p,draft);
 // Minor postseason overlaps other levels' regular play. The career coordinator
 // commits these fatigue updates into season.arms after chronological scheduling.
 return {box:r.box,log:r.log,fixture:f,arms:r.arms,rotation:r.rotation};
}
export function checkUSM1Postseason(p:USM1Postseason,s:USSeason):boolean {
 try{
  const finite=(v:unknown):boolean=>typeof v==='number'?Number.isFinite(v):Array.isArray(v)?v.every(finite):v&&typeof v==='object'?Object.values(v).every(finite):true;if(!finite(p))return false;
  assertContext(p,s);const fresh=createUSM1Postseason(s,p.level,p.policy);
  for(const score of p.scores){const f=nextUSMinorPostseasonFixture(fresh);if(!f||score.id!==f.id||score.date!==f.date||score.home!==f.home||score.away!==f.away||score.level!==p.level||![score.hs,score.as,score.innings].every(Number.isSafeInteger)||score.hs<0||score.as<0||score.hs===score.as||score.innings<9)return false;record(fresh,s,f,score);}
  if(fresh.champion!==p.champion||fresh.regularEnd!==p.regularEnd||JSON.stringify(fresh.seeds)!==JSON.stringify(p.seeds)||JSON.stringify(fresh.decisions)!==JSON.stringify(p.decisions)||fresh.series.length!==p.series.length)return false;
  if(Object.entries(p.lines).some(([id,l])=>!s.players[id]||l.days!==0||l.lost!==0)||Object.values(p.lines).reduce((n,l)=>n+(l.bat?.r??0),0)!==p.scores.reduce((n,g)=>n+g.hs+g.as,0))return false;
  if(Object.entries(p.rotation).some(([id,index])=>!s.clubs.some(c=>c.id===id)||!Number.isSafeInteger(index)||index<0))return false;
  if(Object.entries(p.arms).some(([id,a])=>!s.players[id]||!validISODate(a.lastDate)||!Number.isSafeInteger(a.lastPitches)||a.lastPitches<0||!Number.isSafeInteger(a.streak)||a.streak<1))return false;
  return fresh.series.every((v,i)=>{const {rosters,...want}=v,{rosters:actual,...got}=p.series[i]!;return JSON.stringify(want)===JSON.stringify(got)&&[v.high,v.low].every(id=>!actual[id]?!v.gameIds.length:actual[id]!.length>=18&&actual[id]!.length<=INITIAL_ROSTER_TARGETS[p.level]&&new Set(actual[id]).size===actual[id]!.length&&actual[id]!.every(pid=>!!s.players[pid]));});
 }catch{return false;}
}
