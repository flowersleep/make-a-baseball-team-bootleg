/** Calendar validation shared by ordinary seasons and the historical affiliate adapter.
 * Same-day games need explicit order; IDs never decide which game of a doubleheader is first.
 */
import {validISODate,type DatedUSFixture} from './calendar';
import {US_LEVELS,type USLevel} from './player-supply';
import {USRuleError} from './types';

export interface USSeasonGame extends DatedUSFixture {
 level:USLevel;
 regulationInnings?:7|9;
 gameNumber?:1|2;
}

export function orderUSFixtures(fixtures:readonly USSeasonGame[],year:number,clubIds:ReadonlySet<string>):USSeasonGame[] {
 const ids=new Set<string>(),days=new Map<string,USSeasonGame[]>();
 if(!Number.isSafeInteger(year))throw new USRuleError('calendar');
 for(const g of fixtures){
  if(!g.id||ids.has(g.id)||!Number.isSafeInteger(g.round)||g.round<0||!validISODate(g.date)||Number(g.date.slice(0,4))!==year||!US_LEVELS.includes(g.level)||!clubIds.has(g.home)||!clubIds.has(g.away)||g.home===g.away||g.regulationInnings!==undefined&&![7,9].includes(g.regulationInnings)||g.level==='MLB'&&g.regulationInnings===7||g.gameNumber!==undefined&&![1,2].includes(g.gameNumber))throw new USRuleError('calendar');
  ids.add(g.id);
  for(const club of [g.home,g.away]){const key=`${g.date}|${g.level}|${club}`;const group=days.get(key)??[];group.push(g);days.set(key,group);}
 }
 for(const group of days.values()){
  if(group.length>2)throw new USRuleError('calendar');
  if(group.length===1){if(group[0]!.gameNumber===2)throw new USRuleError('calendar');continue;}
  const [a,b]=group;
  if(!a!.gameNumber||!b!.gameNumber||a!.gameNumber===b!.gameNumber||![b!.home,b!.away].includes(a!.home)||![b!.home,b!.away].includes(a!.away))throw new USRuleError('calendar');
 }
 return [...fixtures].sort((a,b)=>a.date.localeCompare(b.date)||US_LEVELS.indexOf(a.level)-US_LEVELS.indexOf(b.level)||(a.gameNumber??1)-(b.gameNumber??1)||a.id.localeCompare(b.id,'en'));
}
