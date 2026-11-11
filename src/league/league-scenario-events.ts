import {careerScenario} from './league-scenario-effects';
import {cityById} from '../club/cities';
import {approveChance} from './relocation';
import {postingCandidates} from './posting';
import {noteMove} from './moves';
import type {Decision,LeagueState} from './state';

/** Initialization only, no true-ability edits and no fabricated historical championships. */
export function startCareerEvents(s:LeagueState):void {
  const u=s.user!,run=u.leagueScenario;if(!run)return;
  if(run.id==='npbShowa'&&!run.events.includes('dynastyStart')){
    const rival=['npb-c01','npb-c05'].find(id=>id!==u.teamId)!;
    const winner=s.history.at(-1)?.table.find(row=>row.teamId!==u.teamId)?.teamId;
    if(winner&&winner!==rival){
      for(const p of Object.values(s.players))if(p.teamId===winner||p.teamId===rival){
        const from=p.teamId,to=from===winner?rival:winner;noteMove(s,p,'special',from,to);p.teamId=to;if(p.contract)p.contract.teamId=to;
      }
      [s.rosters[rival],s.rosters[winner]]=[s.rosters[winner]!,s.rosters[rival]!];
    }
    run.rival=rival;run.rivalStreak=0;run.events.push('dynastyStart');
  }
  if(run.id==='npbHokkaido')s.teams.find(t=>t.id===u.teamId)!.stadium.ownership='municipalLease';
}

/** The same owner request, vote, refusal and retry mechanism as an ordinary relocation. */
export function careerRelocationDecision(s:LeagueState,year:number):Decision|null {
  const u=s.user,run=u?.leagueScenario,def=careerScenario(s);
  const event=def?.events.find(e=>e.kind==='relocationVote');
  if(!u||!run||!event||year<run.since||run.events.includes('relocationVote'))return null;
  const from=cityById(u.settings.cityId),to=cityById(String(event.data?.city));
  if(!from||!to)throw Error('Scenario relocation city is unavailable');
  run.events.push('relocationVote');
  return {kind:'relocate',stage:'propose',from:from.id,target:to.id,chance:Math.round(approveChance(from,to,1)*100)};
}

export function careerPostingDecision(s:LeagueState,next:number):Decision|null|undefined {
  const u=s.user,run=u?.leagueScenario;
  if(!u||run?.id!=='npbPosting')return undefined;
  const departed=careerDepartures(s).map(w=>w.playerId);
  if(departed.length>=2)return undefined;
  const candidates=postingCandidates(s,u.teamId,next).filter(p=>!departed.includes(p.id)).slice(0,2-departed.length).map(p=>p.id);
  return candidates.length?{kind:'posting',candidates,max:candidates.length}:null;
}

export function careerDepartures(s:LeagueState) {
  const ids=s.user?.leagueScenario?.postingPlayers??[];
  return (s.profilePosting?.windows??[]).filter(w=>ids.includes(w.playerId)&&w.status==='signed'&&w.resolvedOn);
}

export function noteCareerPosting(s:LeagueState,ids:string[]):void {
  const run=s.user?.leagueScenario;if(run?.id!=='npbPosting')return;
  run.postingPlayers=[...new Set([...(run.postingPlayers??[]),...ids])];
}

/** Temporary-ground capacity is the original shared-city temporary model (7,000 seats).
 * At the end of three seasons the ordinary destination venue is used unless a paid project opened. */
export function careerRelocated(s:LeagueState,year:number,cityId:string):void {
  const u=s.user,run=u?.leagueScenario;
  if(!u||run?.id!=='mlbWestward'||cityId!=='losAngeles'||run.temporaryParkUntil!==undefined)return;
  run.temporaryParkUntil=year+3;
  const park=s.teams.find(t=>t.id===u.teamId)!.stadium;
  park.capacity=7_000;park.size='small';delete park.layout;
  run.events.push(`temporaryPark:${year+1}:${year+3}`);
}

export function careerWinterEvents(s:LeagueState,year:number):void {
  const u=s.user,run=u?.leagueScenario;if(!u||!run)return;
  if(run.temporaryParkUntil!==undefined&&year>=run.temporaryParkUntil&&!run.events.includes('temporaryParkEnded')){
    if(!u.projects?.some(p=>p.kind==='newPark'&&p.opens<=year+1)){
      const team=s.teams.find(t=>t.id===u.teamId)!,city=cityById(u.settings.cityId)!;
      team.stadium.capacity=city.stadium.seats;team.stadium.size='large';
    }
    run.events.push('temporaryParkEnded');
  }

}
