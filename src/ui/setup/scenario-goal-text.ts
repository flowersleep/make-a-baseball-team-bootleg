import {getDisplayLocale,t} from '../../i18n';
import type {Goal} from '../../content/scenarios/catalog';

/** Presentation of the saved rule definition; never changes goal evaluation. */
export function scenarioGoalText(goal:Goal):string {
 const number=(value:number)=>new Intl.NumberFormat(getDisplayLocale()).format(value);
 switch(goal.kind){
  case 'postseason':return t('port.content.medals.postseason',{within:goal.within,times:goal.times??1});
  case 'postseasonStreak':return t('port.content.medals.postseasonStreak',{seasons:goal.seasons});
  case 'seriesWin':return t('port.content.medals.seriesWin',{within:goal.within});
  case 'final':return t('port.content.medals.final',{within:goal.within,times:goal.times??1});
  case 'pennant':return t('port.content.medals.pennant',{within:goal.within,times:goal.times??1});
  case 'division':return t('port.content.medals.division',{within:goal.within});
  case 'title':return t('port.content.medals.title',{within:goal.within,times:goal.times??1});
  case 'topThree':return t('port.content.medals.topThree',{within:goal.within});
  case 'wins':return t('port.content.medals.wins',{within:goal.within,wins:goal.wins});
  case 'crowd':return t('port.content.medals.crowd',{within:goal.within,times:number(goal.times)});
  case 'crowdAvg':return t('port.content.medals.crowdAvg',{within:goal.within,avg:number(goal.avg)});
  case 'homegrown':return t('port.content.medals.homegrown',{within:goal.within,count:goal.count});
  case 'ownPark':return t('port.content.medals.ownPark',{within:goal.within});
  case 'endStreak':return t('port.content.medals.endStreak',{before:goal.before});
  case 'employed':return t('port.content.medals.employed',{through:goal.through});
 }
}
