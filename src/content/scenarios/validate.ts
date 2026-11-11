import {leagueScenario} from './catalog';
import type {LeagueScenarioRun} from './state';
export function validLeagueScenario(value:unknown):boolean {
  if(value===undefined)return true;
  const r=value as LeagueScenarioRun;
  return !!r&&!!leagueScenario(r.id)&&Number.isInteger(r.since)&&r.since>=1800&&r.since<=9999&&
    Number.isFinite(r.initialPayroll)&&r.initialPayroll>=0&&Array.isArray(r.events)&&r.events.every(x=>typeof x==='string')&&
    Array.isArray(r.seasons)&&r.seasons.length<=1000&&new Set(r.seasons.map(s=>s?.year)).size===r.seasons.length&&
    r.seasons.every(s=>s&&typeof s==='object'&&Number.isInteger(s.year)&&s.year>=r.since&&['rank','leagueRank','wins','seriesWon','crowdAvg','homegrown'].every(key=>Number.isFinite(s[key as keyof typeof s])&&Number(s[key as keyof typeof s])>=0))&&
    [r.scoreFrom,r.temporaryParkUntil,r.rivalStreak].every(n=>n===undefined||Number.isSafeInteger(n)&&n>=0)&&
    (r.rival===undefined||typeof r.rival==='string')&&
    [r.developmentPlayers,r.postingPlayers].every(ids=>ids===undefined||Array.isArray(ids)&&ids.every(id=>typeof id==='string'));
}
