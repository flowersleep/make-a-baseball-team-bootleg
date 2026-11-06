/** Integration audit, not the production new-game initializer. Uses source-generated synthetic development
 * organizations and explicit test calendars. Does not claim completed contracts, aging or full-career gameplay. */
import fs from 'node:fs';
import path from 'node:path';
import {createUSClubNames} from '../src/leagues/us/names';
import {developmentClass,assignOrganization,US_LEVELS} from '../src/leagues/us/player-supply';
import {createUSSeason,nextUSGame,usStandings,type USSeason,type USSeasonGame} from '../src/leagues/us/season';
import {majorSchedule,minorSchedule} from '../src/leagues/us/schedule';
import {dateSchedule,addCalendarDays} from '../src/leagues/us/calendar';
import {registrationLedger,registerDay,playerYearService,type USDayStatus} from '../src/leagues/us/service-ledger';
import {isPitcher} from '../src/league/players';
import {US_RULES,US_FINANCE_PROFILES} from '../src/leagues/us/rules';
import {US_ECONOMY,seasonEconomy} from '../src/leagues/us/economy';
import {usAttendance} from '../src/leagues/us/attendance';
import {captureUSQualification} from '../src/leagues/us/qualification';
const seed='us-integration-20261028',year=2026;
const output=path.resolve('../audits/us-season-integration.json');
const clubs=createUSClubNames(seed,[{id:'us:user',league:'A',division:'east',city:{ko:'검증 A',en:'Audit A',ja:'検証A'}},{id:'us:cpu',league:'B',division:'west',city:{ko:'검증 B',en:'Audit B',ja:'検証B'}}]);
const players:USSeason['players']={},organizations:USSeason['organizations']={},reserve40:USSeason['reserve40']={};
for(const [i,c] of clubs.entries()){
 const pool=developmentClass(seed,year-1,i);pool.forEach(p=>{p.teamId=c.id;p.status='active'});
 const org=assignOrganization(pool);organizations[c.id]=org;
 const owned=new Set(Object.values(org).flat());for(const p of pool)if(owned.has(p.id))players[p.id]=p;
 const reserveP=org.AAA.filter(id=>isPitcher(players[id]!)).slice(0,7),reserveB=org.AAA.filter(id=>!isPitcher(players[id]!)).slice(0,7);
 reserve40[c.id]=[...org.MLB,...reserveP,...reserveB];
}
const schedule:USSeasonGame[]=dateSchedule(majorSchedule(clubs,0),{opening:'2026-03-26',closing:'2026-09-27',excluded:['2026-07-13','2026-07-14','2026-07-15','2026-07-16']}).map(g=>({...g,level:'MLB'}));
for(const level of US_LEVELS.filter(l=>l!=='MLB')){
 const groups=['A','B'].map(l=>clubs.filter(c=>c.league===l).map(c=>c.id));
 const rounds=minorSchedule(groups,level,0);
 schedule.push(...dateSchedule(rounds,{opening:level==='Rookie'?'2026-06-01':'2026-04-01',closing:level==='Rookie'?'2026-08-31':'2026-09-20',excluded:[]}).map(g=>({...g,level})));
}
let state=createUSSeason({seed,year,clubs,players,organizations,reserve40,twoWayQualified:[],schedule});
const ledger=registrationLedger('2026-03-26','2026-09-27');
const record=Object.fromEntries(clubs.map(c=>[c.id,{w:0,l:0,home:0,attendance:0}]));
let roundtrip=false,exampleTrace=false;
console.log(JSON.stringify({stage:'generated',players:Object.keys(players).length,fixtures:schedule.length}));
for(let date=ledger.opening;date<=ledger.closing;date=addCalendarDays(date,1)){
 if(date==='2026-09-01')for(const c of clubs){
  const org=state.organizations[c.id]!,forty=new Set(state.reserve40[c.id]);
  const additions=[org.AAA.find(id=>forty.has(id)&&isPitcher(state.players[id]!))!,org.AAA.find(id=>forty.has(id)&&!isPitcher(state.players[id]!))!];
  if(additions.some(id=>!id))throw new Error('September reserve shortage');
  org.MLB.push(...additions);org.AAA=org.AAA.filter(id=>!additions.includes(id));
 }
 const statuses:Record<string,USDayStatus>={};
 for(const c of clubs)for(const level of US_LEVELS)for(const id of state.organizations[c.id]![level])statuses[id]=level==='MLB'?'active':state.reserve40[c.id]!.includes(id)?'optioned':'minor';
 registerDay(ledger,date,statuses);
 while(state.schedule[state.next]?.date===date){
  const fixture=state.schedule[state.next]!;
  if(fixture.level==='MLB'){
   const r=record[fixture.home]!;
   r.attendance+=usAttendance({seed,gameId:fixture.id,date,wins:r.w,losses:r.l,interest:0,priceMultiplier:1,capacity:US_ECONOMY.capacity,baseline:US_ECONOMY.baselineAttendance,visitorBaseline:US_ECONOMY.baselineAttendance});r.home++;
  }
  const played:NonNullable<ReturnType<typeof nextUSGame>>=nextUSGame(state,0.5,!exampleTrace)!;
  if(!exampleTrace){exampleTrace=played.log.some(e=>!!e.trace?.play?.defense.length);if(!exampleTrace)throw new Error('Missing observed trace');}
  if(fixture.level==='MLB'){const h=record[fixture.home]!,a=record[fixture.away]!;if(played.box.result==='home'){h.w++;a.l++;}else if(played.box.result==='away'){a.w++;h.l++;}else throw new Error('Unexpected tie');}
  if(!roundtrip&&state.next>schedule.length/2){
   const copy=JSON.parse(JSON.stringify(state)) as USSeason;
   const a=nextUSGame(structuredClone(state),0.5),b=nextUSGame(structuredClone(copy),0.5);
   if(JSON.stringify(a)!==JSON.stringify(b))throw new Error('JSON resume differs');
   state=copy;roundtrip=true;
  }
 }
 if(date.endsWith('-01'))console.log(JSON.stringify({stage:'simulating',date,completed:state.next}));
}
if(state.next!==schedule.length)throw new Error('Unplayed fixtures');
if(JSON.stringify(state.registration)!==JSON.stringify(ledger))throw new Error('Integrated registration differs from independent daily audit');
const levels=US_LEVELS.map(level=>{
 const table=usStandings(state,level),expected=level==='MLB'?162:US_RULES.minorGames[level];
 if(table.some(t=>t.g!==expected)||table.reduce((n,t)=>n+t.w-t.l,0)!==0)throw new Error('Standings mismatch '+level);
 const games=state.scores.filter(s=>s.level===level),runs=games.reduce((n,s)=>n+s.hs+s.as,0),batRuns=Object.values(state.lines[level]).reduce((n,l)=>n+(l.bat?.r??0),0);
 if(runs!==batRuns)throw new Error('Run ledger mismatch '+level);
 return {level,games:games.length,perClub:expected,runs,batRuns,standings:table};
});
const financial=Object.entries(US_FINANCE_PROFILES).map(([profile,p])=>{
 const results=Object.entries(record).map(([id,r])=>{const books=seasonEconomy({profile:profile as keyof typeof US_FINANCE_PROFILES,homeGames:r.home,attendance:r.attendance,payroll:p.payrollBudget,minorPayroll:0,signingBonuses:0,tax:0,construction:0,postseasonNet:0});return {club:id,attendance:r.attendance,net:books.net,cashAfter30StaticYears:p.cash+books.net*30};});
 return {profile,results,min:Math.min(...results.map(r=>r.net)),max:Math.max(...results.map(r=>r.net)),mean:Math.round(results.reduce((n,r)=>n+r.net,0)/results.length),negativeClubs:results.filter(r=>r.net<0).length};
});
const service=Object.entries(ledger.players).map(([id])=>playerYearService(ledger,id));
if(service.some(s=>s.service.days>172))throw new Error('Service overcredit');
const qualification=captureUSQualification(state,'2026-07-17').leagues;
const resumedQualification=captureUSQualification(JSON.parse(JSON.stringify(state)),'2026-07-17');
if(JSON.stringify(resumedQualification)!==JSON.stringify(state.qualification))throw new Error('Qualification changed after JSON restore');
if(qualification.some(q=>q.status!=='resolved'))throw new Error('Postseason qualification needs an explicit unresolved-case rule');
const report={passed:true,scope:'Source-engine regular-season integration with synthetic R1 squads, all minor games, September registration, JSON resume and integrated service ledger checked against an independent daily audit. Postseason qualification resolves each division before division-winner ordering and wild-card selection. Finance projection repeats this season; it is NOT a 30-year career simulation.',seed,players:Object.keys(players).length,games:state.next,roundtrip,exampleTrace,levels,service:{integratedMatchesIndependent:true,players:service.length,max:Math.max(...service.map(s=>s.service.days)),fullYears:service.filter(s=>s.service.days===172).length},qualification,financial,remaining:['production initial career generation and contracts','connect complete expansion and founding runtime','actual multi-year aging/contracts/attendance feedback','postseason match loop and uncommon unresolved tie policies','full American career UI']};
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({output,passed:true,games:state.next,financial:financial.map(({profile,min,max,mean,negativeClubs})=>({profile,min,max,mean,negativeClubs}))}));
