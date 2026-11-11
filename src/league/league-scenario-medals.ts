import {careerDepartures} from './league-scenario-events';
import {medalLabel} from './scenarios';
import {k} from '../i18n';
import {decided,type SeasonRecord} from '../content/scenarios/rules';
import {careerScenario} from './league-scenario-effects';
import type {LeagueState} from './state';
import {addAlert} from './alerts';

/** Reads actual season results once. No draws, rewritten history, or fabricated game statistics. */
export function scoreCareerSeason(s:LeagueState,year:number):void {
  const u=s.user,run=u?.leagueScenario,def=careerScenario(s);
  if(!u||!run||!def?.medals||u.scenario?.status!=='active'||run.seasons.some(r=>r.year===year))return;
  const history=s.history.find(h=>h.year===year),me=u.teamId;
  if(!history||year<run.since||year<u.firstTeamYear)return;
  if(def.scoreFrom==='afterPosting'){
    const departures=careerDepartures(s);if(new Set(departures.map(w=>w.playerId)).size<2)return;
    run.scoreFrom??=Math.max(...departures.map(w=>Number(w.resolvedOn!.slice(0,4))))+1;if(year<run.scoreFrom)return;
  }
  const row=history.table.find(r=>r.teamId===me);if(!row)return;
  const assignments=s.profileAssignments;
  const side=(id:string)=>assignments?.leagues[id]??history.leagues?.[id];
  const group=history.table.filter(r=>side(r.teamId)===side(me));
  const series=history.series.filter(r=>r.high===me||r.low===me);
  const report=s.clubs?.[me]?.reports.find(r=>r.year===year);
  const division=assignments?.divisions?.[me];
  if(run.rival)run.rivalStreak=history.champion===run.rival?(run.rivalStreak??0)+1:0;
  const record:SeasonRecord={year,rank:row.rank,leagueRank:group.findIndex(r=>r.teamId===me)+1,wins:row.w,
    postseason:series.length>0,seriesWon:series.filter(r=>r.winner===me).length,final:series.some(r=>r.round==='ks'),title:history.champion===me,
    division:!!division&&history.table.find(r=>assignments?.divisions?.[r.teamId]===division)?.teamId===me,
    crowdAvg:report?.homeGames?report.fans/report.homeGames:0,
    homegrown:Object.values(s.players).filter(p=>p.teamId===me&&run.developmentPlayers?.includes(p.id)&&p.career.some(c=>c.year===year&&!c.level&&((c.bat?.pa??0)>=Math.ceil((row.w+row.l+row.t)*3.1)||(c.pit?.outs??0)>=(row.w+row.l+row.t)*3))).length,
    ownPark:!!u.projects?.some(p=>p.kind==='newPark'&&p.opens<=year),
    ...(run.rival?{rivalStreak:run.rivalStreak}:{}),employed:!u.fired};
  run.seasons.push(record);
  const verdict=decided(def.medals,run.seasons);
  if(!verdict.done)return;
  const title=k(`port.content.scenario.${def.id}.title` as Parameters<typeof k>[0]);
  const text=k('port.content.scenario.result',{title,medal:verdict.medal?medalLabel(verdict.medal):k('port.content.scenario.noMedal')});
  u.scenario={status:verdict.medal?'won':'lost',...(verdict.medal?{medal:verdict.medal}:{}),decided:year,text};
  addAlert(s,{id:`league-scenario:${def.id}:${year}`,date:`${year}-11-30`,kind:'achievement',title,lines:[text],tone:verdict.medal?'good':'bad'});
}
