import fs from 'node:fs';
import {postseasonFixture} from './us-postseason-fixture';
import {historicalUSSchedule} from '../src/leagues/us/historical-calendar';
import {minorSchedule} from '../src/leagues/us/schedule';
import {dateSchedule,defaultUSCalendar} from '../src/leagues/us/calendar';
import {MINOR_LEVELS} from '../src/leagues/us/types';
import {createUSHistoricalMinorPostseason,refreshUSHistoricalMinorPostseason,autoSubmitUSHistoricalMinorPostseasonRosters,nextUSHistoricalMinorPostseasonGame,checkUSHistoricalMinorPostseason} from '../src/leagues/us/historical-minor-postseason';
import {createUSM1Postseason,autoSubmitUSMinorPostseasonRosters,nextUSMinorPostseasonGame,checkUSM1Postseason} from '../src/leagues/us/minor-postseason';
const reports:unknown[]=[];
for(const count of [30,32] as const){
 const {s}=postseasonFixture(count),ranks=new Map(s.clubs.map((c,i)=>[c.id,i]));
 const groups=['A','B'].map(l=>s.clubs.filter(c=>c.league===l).map(c=>c.id));
 const minor=count===30?historicalUSSchedule(s.year).filter(g=>g.level!=='MLB'):MINOR_LEVELS.flatMap(level=>dateSchedule(minorSchedule(groups,level,0),defaultUSCalendar(s.year,level)).map(g=>({...g,level})));
 s.schedule.push(...minor);s.scores.push(...minor.map(g=>({...g,hs:ranks.get(g.home)!<ranks.get(g.away)!?2:0,as:ranks.get(g.home)!<ranks.get(g.away)!?0:2,innings:9})));s.next=s.schedule.length;
 const before=JSON.stringify(s);
 if(count===30){
  const p=createUSHistoricalMinorPostseason(s),start=refreshUSHistoricalMinorPostseason(p,s);if(start.created.length!==13||start.unresolved.length)throw new Error('Missing historical league');
  let restored=false,defense=false,extraInnings=0;
  while(!p.completed){
   autoSubmitUSHistoricalMinorPostseasonRosters(p,s);
   if(!restored&&p.scores.length===5){const copy=JSON.parse(JSON.stringify(p));if(JSON.stringify(nextUSHistoricalMinorPostseasonGame(structuredClone(p),s,0.5,true))!==JSON.stringify(nextUSHistoricalMinorPostseasonGame(copy,s,0.5,true)))throw new Error('Resume mismatch');restored=true;}
   const result:NonNullable<ReturnType<typeof nextUSHistoricalMinorPostseasonGame>>=nextUSHistoricalMinorPostseasonGame(p,s,0.5,!defense)!;defense ||= result.log.some(e=>!!e.trace?.play?.defense.length);extraInnings+=Number(result.box.innings>9);
  }
  if(!restored||!defense||!checkUSHistoricalMinorPostseason(p,s))throw new Error('Historical postseason invariant');
  reports.push({clubs:30,leagues:13,games:p.scores.length,restored,defense,extraInnings,champions:Object.values(p.leagues).map(q=>({league:q.league,champion:q.champion})),national:p.national?.winner,scores:p.scores});
  console.log(JSON.stringify({clubs:30,leagues:13,games:p.scores.length,extraInnings}));
 }else for(const level of MINOR_LEVELS){
  const p=createUSM1Postseason(s,level);let restored=false;
  while(!p.champion){autoSubmitUSMinorPostseasonRosters(p,s);if(!restored&&p.scores.length===1){const copy=JSON.parse(JSON.stringify(p));if(JSON.stringify(nextUSMinorPostseasonGame(structuredClone(p),s,0.5))!==JSON.stringify(nextUSMinorPostseasonGame(copy,s,0.5)))throw new Error('Resume mismatch');restored=true;}nextUSMinorPostseasonGame(p,s,0.5);}
  if(!restored||!checkUSM1Postseason(p,s))throw new Error('M1 postseason invariant');
  reports.push({clubs:32,level,policy:p.policy,games:p.scores.length,champion:p.champion,restored,scores:p.scores});console.log(JSON.stringify({clubs:32,level,games:p.scores.length}));
 }
 if(JSON.stringify(s)!==before)throw new Error('Regular records changed');
}
fs.writeFileSync('../audits/us-minor-postseason-integration.json',JSON.stringify({passed:true,scope:'Synthetic regular qualification; original engine games; no actual results copied; separate major/native career audit required',reports},null,2)+'\n');
