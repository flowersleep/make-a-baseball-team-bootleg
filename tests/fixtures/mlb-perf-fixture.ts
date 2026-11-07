import { createHistoryState } from '../../src/league/history';
import { fillProfileHistoryVacancies, prepareProfileHistoryRosters } from '../../src/league/profile-major-history';
import { chooseSquad, developmentClass } from '../../src/leagues/us/player-supply';
import { currentValue } from '../../src/league/players';
import { setEra } from '../../src/league/era';
import { emptyRoster, type LeagueState } from '../../src/league/state';
import { rookieContract, renewSalary } from '../../src/league/contracts';
import { setSalary } from '../../src/league/offseason';
import { KBO_PROFILE } from '../../src/rules/profiles/kbo';
import { MLB_FOUNDING } from '../../src/rules/profiles/mlb-founding';
import { MLB_CITIES } from '../../src/rules/profiles/mlb-cities';
import { MLB_PROFILE } from '../../src/rules/profiles/mlb';

export const PERF_FIXTURE_SEED = 'league-profile-fixed-cohort-2026-v1';

/** Explicit benchmark input, not a playable founding save: a fresh source-generated 2025 cohort,
 * no recorded past season, no inferred major service. The production H1 APIs own MLB contracts/rosters. */
export function buildMlbPerfFixture(clubs: 30 | 32): LeagueState {
  setEra({league:'mlb'});
  const s=createHistoryState(PERF_FIXTURE_SEED);s.year=2025;s.profileHistory={kind:'fast',throughYear:2025};
  if(clubs===32){
    const snapshot=MLB_FOUNDING.resolveAssignments!({cityId:'portland',seed:s.seed,firstTeamYear:2026,userId:'new',companionId:'rival'});
    s.profileAssignments=snapshot;
    for(const meta of [snapshot.expansion!.user,snapshot.expansion!.companion]){
      const city=MLB_CITIES.find(row=>row.id===meta.cityId)!;
      s.teams.push({id:meta.teamId,name:`Benchmark ${meta.teamId}`,short:meta.teamId,color:'#573a72',region:city.name,kind:'expansion',founded:2025,firstTeamFrom:2026,
        parent:{type:'midsize',name:'Benchmark owner'},stadium:{name:city.stadium.name,size:'large',capacity:35000,ownership:'longTermOperation'}});
      s.rosters[meta.teamId]=emptyRoster();
    }
  }
  fillProfileHistoryVacancies(s,2025);
  prepareProfileHistoryRosters(s,2026,'2025-11-18');
  for(const p of Object.values(s.players))if(!p.contract?.salaries.some(row=>row.season===2026))setSalary(p,2026,renewSalary(p,2026,s),s);
  s.year=2026;s.profileHistory={kind:'simulated',throughYear:2026};
  return s;
}

/** Same source generator/year as MLB, with the original KBO 65-player organization. This is a
 * synthetic benchmark allocation, not claimed history: 28 active, 33 farm, four reserve players.
 * A separate 33-player source cohort fills the existing military affiliate so no empty-team games
 * disappear from the baseline. It remains owned by the ten clubs and returns after this fixture year. */
export function buildKboPerfFixture(): LeagueState {
  setEra(null);const s=createHistoryState(PERF_FIXTURE_SEED);s.year=2026;
  const activeSize=KBO_PROFILE.rules.league.firstTeam.registered;
  const farm=KBO_PROFILE.farm.settings().squad, farmSize=farm.pitchers+farm.hitters;
  for(const team of s.teams){
    const pool=developmentClass(`${s.seed}|profile-history-recruit|${team.id}`,2025,0).map(p=>({...p,id:`${team.id}:${p.id}`}));
    const active=chooseSquad(pool,activeSize);
    const rest=pool.filter(p=>!active.includes(p.id)), futures=chooseSquad(rest,farmSize);
    const third=rest.filter(p=>!futures.includes(p.id)).sort((a,b)=>currentValue(b)-currentValue(a)||a.id.localeCompare(b.id,'en')).slice(0,KBO_PROFILE.rules.league.rosterLimit-activeSize-farmSize).map(p=>p.id);
    const selected=new Set([...active,...futures,...third]);
    for(const p of pool)if(selected.has(p.id)){p.status='active';p.teamId=team.id;p.proSince=2026;p.contract=rookieContract(team.id,2026,0);s.players[p.id]=p;}
    s.rosters[team.id]={active,futures,third};
  }
  const soldiers=developmentClass(`${s.seed}|benchmark-military`,2025,0).map(p=>({...p,id:`military:${p.id}`}));
  const military=new Set(chooseSquad(soldiers,farmSize));let index=0;
  for(const p of soldiers)if(military.has(p.id)){
    const team=s.teams[index++%s.teams.length]!;p.teamId=team.id;p.status='military';p.proSince=2026;p.contract=rookieContract(team.id,2026,0);
    p.service={creditedSeasons:0,carriedDays:0,military:'serving',route:'sangmu',returnsOn:'2027-12-31'};s.players[p.id]=p;
  }
  return s;
}

export const perfFixtureSummary=(s:LeagueState)=>({league:s.league??'kbo',teams:s.teams.length,year:s.year,historySeasons:s.history.length,
  players:Object.keys(s.players).length,activePlayers:Object.values(s.players).filter(p=>p.status==='active').length,militaryPlayers:Object.values(s.players).filter(p=>p.status==='military').length,
  majorReserve:s.majorRoster?Object.fromEntries(Object.entries(s.majorRoster.reserve).map(([id,players])=>[id,players.length])):null,
  rosters:Object.fromEntries(Object.entries(s.rosters).map(([id,r])=>[id,{active:r.active.length,farm:r.futures.length,third:r.third.length}])),
  profileVersion:s.league==='mlb'?MLB_PROFILE.version:KBO_PROFILE.version,historyMode:s.profileHistory??null});
