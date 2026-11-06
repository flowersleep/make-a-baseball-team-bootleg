/** Actual domestic league/division boundaries for pre-expansion history only.
 * Display rankings never award half-season titles or invent postseason tiebreaks.
 */
import {historicalAffiliates,historicalMinorLeagues} from './historical-affiliates';
import {USRuleError,type MinorLevel} from './types';
import {usStandings,type USSeason} from './season';

export function historicalMinorStandings(s:Pick<USSeason,'year'|'clubs'|'scores'>,level:MinorLevel,half:'full'|'first'|'second'='full'){
 const affiliates=historicalAffiliates().filter(a=>a.level===level),clubs=new Set(s.clubs.map(c=>c.id));
 if(clubs.size!==30||affiliates.length!==30||affiliates.some(a=>!clubs.has(a.club))||!['full','first','second'].includes(half))throw new USRuleError('clubs');
 return historicalMinorLeagues().filter(l=>l.level===level).map(league=>{
  const members=affiliates.filter(a=>a.league===league.id),ids=new Set(members.map(a=>a.club));
  if(half!=='full'&&(!league.firstHalfEnd||!league.secondHalfStart))throw new USRuleError('calendar');
  const firstEnd=league.firstHalfEnd?`${String(s.year).padStart(4,'0')}${league.firstHalfEnd.slice(4)}`:null;
  const secondStart=league.secondHalfStart?`${String(s.year).padStart(4,'0')}${league.secondHalfStart.slice(4)}`:null;
  const scores=s.scores.filter(g=>half==='full'||half==='first'&&g.date<=firstEnd!||half==='second'&&g.date>=secondStart!);
  const table=usStandings({...s,scores},level).filter(c=>ids.has(c.id));
  return {league:league.id,level,half,divisions:league.divisions.map(d=>({division:d.id,rows:table.filter(c=>members.some(a=>a.club===c.id&&a.division===d.id))}))};
 });
}
