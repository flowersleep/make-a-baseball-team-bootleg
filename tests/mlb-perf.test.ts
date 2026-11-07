import { afterEach, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { cpus, freemem, platform, release, totalmem } from 'node:os';
import { execFileSync } from 'node:child_process';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { startSeason } from '../src/league/season';
import { apply, regularOver } from '../src/league/actions';
import { majorActiveProblem, majorReserveProblem } from '../src/league/profile-major-roster';
import type { LeagueState } from '../src/league/state';
import { buildKboPerfFixture, buildMlbPerfFixture, perfFixtureSummary, PERF_FIXTURE_SEED } from './fixtures/mlb-perf-fixture';

const enabled=process.env.MLB_PERF==='1';
let remove:(()=>void)|undefined;
afterEach(()=>{remove?.();remove=undefined;setEra(null);});
const hash=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
function sourceHash(){
 const files:string[]=[];
 const scan=(dir:string)=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const file=resolve(dir,entry.name);if(entry.isSymbolicLink())continue;if(entry.isDirectory())scan(file);else files.push(file);}};
 scan(resolve('src'));
 files.push(resolve('tests/mlb-perf.test.ts'),resolve('tests/fixtures/mlb-perf-fixture.ts'));
 return hash(files.sort().map(file=>`${relative(process.cwd(),file).replaceAll('\\','/')} ${hash(readFileSync(file))}`).join('\n'));
}
function assertComplete(s:LeagueState){
 if(s.pending||!regularOver(s)||s.next!==s.schedule.length)throw new Error(`Unfinished common season: ${s.league??'kbo'} ${s.next}/${s.schedule.length} ${s.pending?.kind??''}`);
 if(s.scores.length!==s.schedule.length)throw new Error(`Missing regular scores ${s.scores.length}/${s.schedule.length}`);
 if(!s.futures||s.futures.next!==s.futures.schedule.length||s.futures.scores.length!==s.futures.schedule.length)throw new Error(`Missing farm scores ${s.futures?.scores.length}/${s.futures?.schedule.length}; next ${s.futures?.next}`);
 if(s.exhibition&&s.exhibition.scores.length!==s.exhibition.games.length)throw new Error('Missing exhibition scores');
 if(s.league==='mlb'){
  const date=s.profileCalendar!.date;
  for(const team of s.teams){
   if(majorActiveProblem(s,team.id,s.rosters[team.id]!.active,date,true)||majorReserveProblem(s,team.id,s.majorRoster!.reserve[team.id]!))throw new Error(`End-of-season roster violation: ${team.id}`);
   const games=s.scores.filter(g=>g.home===team.id||g.away===team.id),home=games.filter(g=>g.home===team.id);
   if(games.length!==162||home.length!==81)throw new Error(`Invalid actual 162/81 count: ${team.id} ${games.length}/${home.length}`);
  }
  if(s.scores.some(g=>g.hs===g.as))throw new Error('MLB tie in actual scores');
  if(!s.profileCalendar?.completed.includes('draft-history-unavailable:2026'))throw new Error('First historical season must not invent previous standings');
 }
}
function runSeason(s:LeagueState,onProgress:(s:LeagueState)=>void){
 setEra(s);const began=performance.now(),cpuBefore=process.cpuUsage();
 startSeason(s);const initialized=performance.now();
 // Exactly the public action used by the game, including its normal spring/farm/calendar side effects.
 apply(s,{kind:'regularEnd'});
 const ended=performance.now(),cpu=process.cpuUsage(cpuBefore);
 onProgress(s);assertComplete(s);
 return {elapsedMs:ended-began,initializationMs:initialized-began,playMs:ended-initialized,cpuMs:(cpu.user+cpu.system)/1000,
  regularGames:s.scores.length,farmGames:s.futures!.scores.length,exhibitionGames:s.exhibition?.scores.length??0,
  regularDates:new Set(s.scores.map(g=>g.date)).size,endDate:s.profileCalendar?.date??s.scores.at(-1)?.date,
  scoreHash:hash(JSON.stringify({regular:s.scores,farm:s.futures!.scores,exhibition:s.exhibition?.scores})),
  players:Object.keys(s.players).length,boxes:Object.keys(s.boxes??{}).length,pbp:Object.keys(s.pbp??{}).length,
  calendarEvents:s.profileCalendar?.completed??[],processMemory:process.memoryUsage()};
}

it.skipIf(!enabled)('measures fixed-cohort KBO and shared MLB seasons sequentially without changing the simulation loop',()=>{
 const output=resolve(process.env.MLB_PERF_OUT??'../audits/league-profile-step8-20261107/performance-fixed-fixture');mkdirSync(output,{recursive:true});
 const before=sourceHash();const report:any={protocol:'fixed-fixture-common-season-v1',startedAt:new Date().toISOString(),status:'running',sourceHashBefore:before,
  head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),seed:PERF_FIXTURE_SEED,
  scope:'Synthetic source-generated 2025 cohort; 2026 common startSeason + regularEnd including default exhibitions and one playing farm. No full history, founding, offseason, postseason, user PBP or final calibration claim.',
  fixtureNotes:['MLB uses real assembled MLB_PROFILE registered only for this test, production H1/R1 supply and actual 175/40/26/28 allocation.','Both fixtures have no previous recorded season. MLB simulated-history July records the explicit unavailable lottery-history marker.','KBO uses its original 10 clubs, 65-player rosters and a separate source-generated 33-player military affiliate fixture.','32-club alignment is the approved saved geography snapshot; no real expansion draft or entry-fee payment is claimed.','One untimed first-day warmup per league; three paired samples in KBO/MLB then MLB/KBO then KBO/MLB order. Stop and preserve evidence on the first >4x paired ratio.'],
  machine:{node:process.version,platform:platform(),osRelease:release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,totalMemoryBytes:totalmem(),freeMemoryBefore:freemem()},samples:[],threshold:4};
 const write=()=>writeFileSync(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');write();
 let current:LeagueState|undefined;
 try{
  remove=registerProfileForTest(MLB_PROFILE);
  const preparation=performance.now();
  const kbo=buildKboPerfFixture(),mlb30=buildMlbPerfFixture(30),mlb32=buildMlbPerfFixture(32);
  report.fixturePreparationMs=performance.now()-preparation;
  report.fixtures={kbo:perfFixtureSummary(kbo),mlb30:perfFixtureSummary(mlb30),mlb32:perfFixtureSummary(mlb32)};
  report.fixtureHashes={kbo:hash(JSON.stringify(kbo)),mlb30:hash(JSON.stringify(mlb30)),mlb32:hash(JSON.stringify(mlb32))};
  if(mlb30.teams.length!==30||mlb32.teams.length!==32||mlb32.history.length||kbo.history.length)throw new Error('Invalid fixture boundaries');
  for(const fixture of [kbo,mlb32]){current=structuredClone(fixture);setEra(current);startSeason(current);apply(current,{kind:'days',days:1});if(current.pending)throw new Error('Warmup produced an unresolved decision');}
  report.warmup='One first common day completed for each profile, excluded from timed samples';write();
  for(let repetition=0;repetition<3;repetition++){
   const sample:any={repetition:repetition+1,order:repetition%2?['mlb32','kbo']:['kbo','mlb32'],runs:{}};report.samples.push(sample);write();
   for(const key of sample.order as ('kbo'|'mlb32')[]){
    current=structuredClone(key==='kbo'?kbo:mlb32);
    const run=runSeason(current,state=>{report.lastState={league:state.league??'kbo',date:state.profileCalendar?.date,next:state.next,regularScores:state.scores.length,farmNext:state.futures?.next,farmScores:state.futures?.scores.length,pending:state.pending?.kind??null};});
    sample.runs[key]=run;console.log(`PERF ${sample.repetition} ${key} ${run.elapsedMs.toFixed(2)}ms regular=${run.regularGames} farm=${run.farmGames} exhibition=${run.exhibitionGames}`);write();
   }
   sample.ratio=sample.runs.mlb32.elapsedMs/sample.runs.kbo.elapsedMs;
   sample.passed=sample.ratio<=report.threshold;write();
   if(!sample.passed){report.status='performance-failed';report.finishedAt=new Date().toISOString();write();throw new Error(`MLB fixed-fixture ratio ${sample.ratio.toFixed(4)} exceeds 4.0; evidence preserved, further samples stopped`);}
  }
  report.sourceHashAfter=sourceHash();if(report.sourceHashAfter!==before)throw new Error('Source changed during benchmark; timings are not a frozen-source comparison');
  const median=(xs:number[])=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)]!;
  report.summary={medianKboMs:median(report.samples.map((s:any)=>s.runs.kbo.elapsedMs)),medianMlbMs:median(report.samples.map((s:any)=>s.runs.mlb32.elapsedMs)),worstPairRatio:Math.max(...report.samples.map((s:any)=>s.ratio))};
  report.summary.medianRatio=report.summary.medianMlbMs/report.summary.medianKboMs;
  for(const key of ['kbo','mlb32'])expect(new Set(report.samples.map((sample:any)=>sample.runs[key].scoreHash)).size).toBe(1);
  report.status='passed-initial-fixture-scope';report.finishedAt=new Date().toISOString();write();expect(report.summary.medianRatio).toBeLessThanOrEqual(4);
 }catch(error){
  report.status=report.status==='performance-failed'?report.status:'runtime-or-validation-failed';report.error=error instanceof Error?{message:error.message,stack:error.stack}:String(error);
  report.failedState=current?{league:current.league??'kbo',year:current.year,date:current.profileCalendar?.date,next:current.next,schedule:current.schedule.length,regularScores:current.scores.length,farmNext:current.futures?.next,farmSchedule:current.futures?.schedule.length,farmScores:current.futures?.scores.length,pending:current.pending}:null;
  report.sourceHashAfter=sourceHash();report.finishedAt=new Date().toISOString();write();throw error;
 }
},900_000);
