/** Fixed 2026 reference dates/opponents for the existing thirty clubs' fictional careers.
 * Weather and real results are not replayed. The eighteen complex-game length exceptions
 * are explicitly approved and retained as evidence in the reference data.
 */
import minor from './data/historical-minor-schedule-2026.json';
import major from './data/historical-major-schedule-2026.json';
import {historicalAffiliates} from './historical-affiliates';
import {orderUSFixtures,type USSeasonGame} from './fixtures';
import {USRuleError} from './types';

export function historicalUSSchedule(year:number):USSeasonGame[]{
 if(!Number.isSafeInteger(year)||year<1||year>9999||minor.unresolved.length)throw new USRuleError('calendar');
 const yearText=String(year).padStart(4,'0');
 const affiliates=historicalAffiliates(),map=new Map(affiliates.map(a=>[a.id,a]));
 const games:USSeasonGame[]=minor.games.map(row=>{
  const [id,monthDay,homeId,awayId,regulation,number]=row as [number,string,number,number,7|9,1|2];
  const home=map.get(homeId),away=map.get(awayId);
  if(!home||!away||home.level!==away.level)throw new USRuleError('calendar');
  return {id:`us-history:${year}:minor:${id}`,date:`${yearText}-${monthDay}`,round:0,level:home.level,home:home.club,away:away.club,regulationInnings:regulation,gameNumber:number};
 });
 for(const row of major.games){
  const [id,monthDay,home,away,gameNumber]=row as [number,string,string,string,1|2];
  games.push({id:`us-history:${year}:major:${id}`,date:`${yearText}-${monthDay}`,round:0,level:'MLB',home,away,gameNumber});
 }
 const dates=[...new Set(games.map(g=>g.date))].sort(),rounds=new Map(dates.map((date,i)=>[date,i]));
 for(const g of games)g.round=rounds.get(g.date)!;
 return orderUSFixtures(games,year,new Set(affiliates.map(a=>a.club)));
}

export function historicalCalendarEvidence(){
 return {baseYear:2026,weatherReplayed:false,realResultsImported:false,originalDateEvidence:minor.dateEvidence,
  acceptedSevenInningExceptions:structuredClone(minor.acceptedLengthExceptions),
  sourceHashes:{major:major.sourceSHA256,minor:minor.sourceSHA256}};
}
