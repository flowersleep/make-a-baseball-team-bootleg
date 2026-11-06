/** Calendar transitions are committed before roster changes, so rest days retain the
 * roster that actually covered them. The same helper is used by history and live play. */
import {addCalendarDays,validISODate} from './calendar';
import {advanceUSRegistration,nextUSGame,majorUSSeasonView,type USSeason} from './season';
import {currentValue,isPitcher} from '../../league/players';
import {recallEligible} from './roster';
import {US_LEVELS} from './player-supply';
import {USRuleError,MINOR_LEVELS} from './types';
import {autoSubmitUSPostseasonRosters,nextUSPostseasonFixture,nextUSMajorPostseasonGame,type USPostseasonEligibility} from './postseason-flow';
import {createUSM1Postseason,autoSubmitUSMinorPostseasonRosters,nextUSMinorPostseasonFixture,nextUSMinorPostseasonGame} from './minor-postseason';
import {createUSHistoricalMinorPostseason,refreshUSHistoricalMinorPostseason,nextHistoricalMinorFixture,autoSubmitUSHistoricalMinorPostseasonRosters,nextUSHistoricalMinorPostseasonGame} from './historical-minor-postseason';

export function captureUSPostseasonEligibility(s:USSeason):USPostseasonEligibility {
 const cutoff=`${s.year}-08-31`;
 if(s.registration.through!==cutoff)throw new USRuleError('calendar');
 const snapshot:USPostseasonEligibility={cutoff,clubs:Object.fromEntries(s.clubs.filter(c=>!s.majorParticipants||s.majorParticipants.includes(c.id)).map(c=>[c.id,[...s.reserve40[c.id]!]]))};
 // This roster model currently has no IL transaction. Never infer a 60-day IL exception.
 if(s.postseasonEligibility&&JSON.stringify(s.postseasonEligibility)!==JSON.stringify(snapshot))throw new USRuleError('roster');
 return s.postseasonEligibility??=snapshot;
}

/** Routine CPU/public-scouting selection; promotion stays within the saved 40-man list.
 * Existing 26 remain active. No player is quietly optioned or released. */
export function expandUSSeptemberRoster(s:USSeason,club:string,date:string):void {
 const org=s.organizations[club];if(!org||!validISODate(date)||date.slice(5)<'09-01')throw new USRuleError('roster');
 if(org.MLB.length===28)return;
 if(![26,27].includes(org.MLB.length))throw new USRuleError('roster');
 const needed=28-org.MLB.length,existing=new Set(org.MLB),pitcher=(id:string)=>isPitcher(s.players[id]!)&&!s.twoWayQualified.includes(id),pitchers=org.MLB.filter(pitcher).length;
 const pool=s.reserve40[club]!.filter(id=>!existing.has(id)).filter(id=>{
  const last=s.registration.players[id]?.at(-1);
  if(s.players[id]!.injuries?.some(i=>i.date<=date&&addCalendarDays(i.date,i.days)>=date))return false;
  if(last?.status!=='optioned')return false;
  const days=Math.round((Date.parse(date)-Date.parse(last.from))/86400000);
  return recallEligible(isPitcher(s.players[id]!)?'pitcher':'position',days,'none');
 }).sort((a,b)=>currentValue(s.players[b]!)-currentValue(s.players[a]!)||a.localeCompare(b,'en'));
 const selected:string[]=[];
 // Preserve the source manager's balanced staff preference within the September limit.
 for(const role of [true,false]){
  if(selected.length===needed)break;
  const id=pool.find(id=>!selected.includes(id)&&isPitcher(s.players[id]!)===role&&(!role||pitchers<14));
  if(id)selected.push(id);
 }
 for(const id of pool)if(selected.length<needed&&!selected.includes(id)&&(!pitcher(id)||pitchers+selected.filter(pitcher).length<14))selected.push(id);
 if(selected.length!==needed)throw new USRuleError('roster');
 // Validate the entire transition before changing any affiliate.
 for(const id of selected){const level=US_LEVELS.find(l=>l!=='MLB'&&org[l].includes(id));if(!level||org[level].length-selected.filter(p=>org[level].includes(p)).length<18)throw new USRuleError('roster');}
 for(const id of selected){for(const level of US_LEVELS)if(level!=='MLB')org[level]=org[level].filter(p=>p!==id);org.MLB.push(id);}
}

export function prepareUSSeasonDate(s:USSeason,date:string):void {
 if(!validISODate(date)||Number(date.slice(0,4))!==s.year)throw new USRuleError('calendar');
 const cutoff=`${s.year}-08-31`,previous=addCalendarDays(date,-1);
 if(date>cutoff&&!s.postseasonEligibility){
  if(s.registration.opening>cutoff||s.registration.closing<cutoff)throw new USRuleError('calendar');
  advanceUSRegistration(s,cutoff);captureUSPostseasonEligibility(s);
 }
 if(date>=`${s.year}-09-01`&&date<=s.registration.closing)for(const club of s.clubs.filter(c=>!s.trainingReserve?.includes(c.id)))expandUSSeptemberRoster(s,club.id,`${s.year}-09-01`);
 if(previous>=s.registration.opening&&(!s.registration.through||previous>s.registration.through))advanceUSRegistration(s,previous);
}

function openCompletedMinorLevels(s:USSeason):void {
 if(s.clubs.length===30&&s.schedule.some(g=>g.level!=='MLB')){
  s.historicalMinorPostseason??=createUSHistoricalMinorPostseason(s);
  if(refreshUSHistoricalMinorPostseason(s.historicalMinorPostseason,s).unresolved.length)throw new USRuleError('clubs');
  return;
 }
 if(s.clubs.length!==32)return; // Historical 30-club postseason has its own official league structure.
 for(const level of MINOR_LEVELS){
  if(s.minorPostseasons?.[level]||!s.schedule.some(g=>g.level===level)||s.schedule.slice(s.next).some(g=>g.level===level))continue;
  (s.minorPostseasons??={})[level]=createUSM1Postseason(s,level);
 }
}
export function nextUSSeasonDate(s:USSeason):string|null {
 const dates=[s.schedule[s.next]?.date,s.postseason?nextUSPostseasonFixture(s.postseason)?.date:undefined,s.historicalMinorPostseason?nextHistoricalMinorFixture(s.historicalMinorPostseason)?.date:undefined,...Object.values(s.minorPostseasons??{}).map(p=>nextUSMinorPostseasonFixture(p)?.date)].filter((d):d is string=>!!d);
 return dates.sort()[0]??null;
}
export function advanceUSSeasonDate(s:USSeason,keepLog=false){
 openCompletedMinorLevels(s);
 const date=nextUSSeasonDate(s);if(!date)return {date:null,games:0,last:null};
 prepareUSSeasonDate(s,date);
 let games=0,last:ReturnType<typeof nextUSGame>=null;
 while(s.schedule[s.next]?.date===date){last=nextUSGame(s,0.5,keepLog);games++;}
 openCompletedMinorLevels(s);
 for(const level of MINOR_LEVELS){const post=s.minorPostseasons?.[level];if(!post)continue;
  while(nextUSMinorPostseasonFixture(post)?.date===date){
   autoSubmitUSMinorPostseasonRosters(post,s);const result=nextUSMinorPostseasonGame(post,s,0.5,keepLog);if(!result)throw new USRuleError('calendar');
   for(const p of [...result.box.home.pitching,...result.box.away.pitching])if(result.arms[p.id])s.arms[p.id]=result.arms[p.id]!;
   for(const [id,rotation] of Object.entries(result.rotation))s.rotation[id+':'+level]=rotation;
   last=result;games++;
  }
 }
 if(s.historicalMinorPostseason)while(nextHistoricalMinorFixture(s.historicalMinorPostseason)?.date===date){
  autoSubmitUSHistoricalMinorPostseasonRosters(s.historicalMinorPostseason,s);const result=nextUSHistoricalMinorPostseasonGame(s.historicalMinorPostseason,s,0.5,keepLog);if(!result)throw new USRuleError('calendar');
  for(const p of [...result.box.home.pitching,...result.box.away.pitching])if(result.arms[p.id])s.arms[p.id]=result.arms[p.id]!;
  for(const [id,rotation] of Object.entries(result.rotation))s.rotation[id]=rotation;
  last=result;games++;
 }
 if(s.postseason)while(nextUSPostseasonFixture(s.postseason)?.date===date){
  const major=majorUSSeasonView(s);autoSubmitUSPostseasonRosters(s.postseason,major);const result=nextUSMajorPostseasonGame(s.postseason,major,0.5,keepLog);if(!result)throw new USRuleError('calendar');
  for(const p of [...result.box.home.pitching,...result.box.away.pitching])if(s.postseason.arms[p.id])s.arms[p.id]=s.postseason.arms[p.id]!;
  last=result;games++;
 }
 if(s.next===s.schedule.length)advanceUSRegistration(s,s.registration.closing);
 return {date,games,last};
}
