/** All accepted 30-club reference fixtures through the real source match engine.
 * Synthetic development squads isolate calendar/registration verification from the still
 * unfinished production career initializer, contracts, annual aging and acquisition flows.
 */
import fs from 'node:fs';
import {createUSClubNames} from '../src/leagues/us/names';
import {developmentClass,assignOrganization,US_LEVELS} from '../src/leagues/us/player-supply';
import {createUSSeason,nextUSGame,usStandings,type USSeason} from '../src/leagues/us/season';
import {historicalUSSchedule,historicalCalendarEvidence} from '../src/leagues/us/historical-calendar';
import {historicalMinorStandings} from '../src/leagues/us/historical-standings';
import {registrationLedger,registerDay,type USDayStatus} from '../src/leagues/us/service-ledger';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {isPitcher} from '../src/league/players';
import {captureUSQualification} from '../src/leagues/us/qualification';
const seed='us-history-reference-20261028',year=2015;
const clubs=createUSClubNames(seed,[{id:'us:user',league:'A',division:'east',city:{ko:'검증',en:'Audit',ja:'検証'}},{id:'us:cpu',league:'B',division:'west',city:{ko:'검증',en:'Audit',ja:'検証'}}]).filter(c=>!['us:user','us:cpu'].includes(c.id));
const players:USSeason['players']={},organizations:USSeason['organizations']={},reserve40:USSeason['reserve40']={};
for(const [i,c] of clubs.entries()){
 const pool=developmentClass(seed,year-1,i);pool.forEach(p=>{p.teamId=c.id;p.status='active'});
 const org=assignOrganization(pool);organizations[c.id]=org;
 const ids=new Set(Object.values(org).flat());for(const p of pool)if(ids.has(p.id))players[p.id]=p;
 reserve40[c.id]=[...org.MLB,...org.AAA.filter(id=>isPitcher(players[id]!)).slice(0,7),...org.AAA.filter(id=>!isPitcher(players[id]!)).slice(0,7)];
}
const schedule=historicalUSSchedule(year);
let state=createUSSeason({seed,year,clubs,players,organizations,reserve40,twoWayQualified:[],schedule});
const ledger=registrationLedger(state.registration.opening,state.registration.closing),last=schedule.at(-1)!.date;
let seven=0,doubleheaders=0,resumeChecked=false;
console.log(JSON.stringify({stage:'created',players:Object.keys(players).length,fixtures:schedule.length}));
for(let date=schedule[0]!.date;date<=last;date=addCalendarDays(date,1)){
 if(date===`${year}-09-01`)for(const c of clubs){
  const org=state.organizations[c.id]!,forty=new Set(state.reserve40[c.id]);
  const additions=[org.AAA.find(id=>forty.has(id)&&isPitcher(players[id]!))!,org.AAA.find(id=>forty.has(id)&&!isPitcher(players[id]!))!];
  if(additions.some(id=>!id))throw new Error('September shortage');
  org.MLB.push(...additions);org.AAA=org.AAA.filter(id=>!additions.includes(id));
 }
 if(date>=ledger.opening&&date<=ledger.closing){
  const statuses:Record<string,USDayStatus>={};
  for(const c of clubs)for(const level of US_LEVELS)for(const id of state.organizations[c.id]![level])statuses[id]=level==='MLB'?'active':state.reserve40[c.id]!.includes(id)?'optioned':'minor';
  registerDay(ledger,date,statuses);
 }
 while(state.schedule[state.next]?.date===date){
  const fixture=state.schedule[state.next]!;
  if(fixture.gameNumber===2){
   doubleheaders++;
   if(!resumeChecked){
    const copy=JSON.parse(JSON.stringify(state)) as USSeason;
    if(JSON.stringify(nextUSGame(structuredClone(state),0.5))!==JSON.stringify(nextUSGame(structuredClone(copy),0.5)))throw new Error('Doubleheader save/resume differs');
    state=copy;resumeChecked=true;
   }
  }
  const result=nextUSGame(state,0.5)!;
  if(result.box.result==='tie'||result.box.innings<(fixture.regulationInnings??9))throw new Error('Invalid regulation result');
  if(fixture.regulationInnings===7)seven++;
 }
 if(date.endsWith('-01'))console.log(JSON.stringify({stage:'simulating',date,completed:state.next}));
}
if(state.next!==schedule.length||JSON.stringify(state.registration)!==JSON.stringify(ledger))throw new Error('Schedule/registration mismatch');
const levels=US_LEVELS.map(level=>{
 const table=usStandings(state,level),scores=state.scores.filter(g=>g.level===level);
 for(const row of table)if(row.g!==schedule.filter(g=>g.level===level&&(g.home===row.id||g.away===row.id)).length)throw new Error('Team game count mismatch');
 const runs=scores.reduce((n,s)=>n+s.hs+s.as,0),batRuns=Object.values(state.lines[level]).reduce((n,l)=>n+(l.bat?.r??0),0);
 if(runs!==batRuns||table.reduce((n,r)=>n+r.w-r.l,0)!==0)throw new Error('Stat ledger mismatch');
 return {level,games:scores.length,runs,batRuns,table,...(level==='MLB'?{}:{actualAlignment:historicalMinorStandings(state,level)})};
});
const qualification=captureUSQualification(state,`${year}-07-17`);
if(JSON.stringify(captureUSQualification(JSON.parse(JSON.stringify(state)),`${year}-07-17`))!==JSON.stringify(qualification))throw new Error('Historical qualification changed on restore');
const report={passed:true,scope:'Thirty existing fictional clubs and their 150 domestic affiliates play accepted 2026 reference fixtures shifted to 2015. Synthetic development squads: not a completed production career initializer. No real results or weather replayed.',players:Object.keys(players).length,games:state.next,sevenInningFixtures:seven,doubleheaders,resumeBetweenDoubleheaderGames:resumeChecked,registrationMatchesIndependent:true,evidence:historicalCalendarEvidence(),levels,qualification,pending:['production historical player careers/contracts','aging, retirement, acquisition and annual rollover','historical postseason games and minor qualification','full founding-to-expansion UI']};
fs.writeFileSync('../audits/us-historical-season-integration.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,games:state.next,seven,doubleheaders,resumeChecked}));
