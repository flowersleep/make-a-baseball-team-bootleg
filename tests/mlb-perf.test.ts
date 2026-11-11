import { afterEach, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cpus, freemem, platform, release, totalmem } from 'node:os';
import { execFileSync } from 'node:child_process';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { startSeason } from '../src/league/season';
import { apply, nextDate, regularOver } from '../src/league/actions';
import { exhibitionDate } from '../src/league/exhibition';
import { majorActiveProblem, majorReserveProblem } from '../src/league/profile-major-roster';
import { makeSave, serializeSave } from '../src/save/format';
import type { LeagueState } from '../src/league/state';
import { buildKboPerfFixture, buildMlbPerfFixture, perfFixtureSummary, PERF_FIXTURE_SEED } from './fixtures/mlb-perf-fixture';
import { canonicalJsonHash, digest as hash, median, PERF_SAVE_TIMESTAMP, summarizeDaily, type DailyObservation, type PerfCursor } from './fixtures/mlb-perf-metrics';

const enabled=process.env.MLB_PERF==='1';
const KEYS=['kbo','mlb32'] as const;
type RunKey=typeof KEYS[number];
let remove:(()=>void)|undefined;
afterEach(()=>{remove?.();remove=undefined;setEra(null);});
function sourceHash(){
 const files:string[]=[];
 const scan=(dir:string)=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const file=resolve(dir,entry.name);if(entry.isSymbolicLink())continue;if(entry.isDirectory())scan(file);else files.push(file);}};
 scan(resolve('src'));
 files.push(resolve('tests/mlb-perf.test.ts'),resolve('tests/fixtures/mlb-perf-fixture.ts'),resolve('tests/fixtures/mlb-perf-metrics.ts'));
 return hash(files.sort().map(file=>`${relative(process.cwd(),file).replaceAll('\\','/')} ${hash(readFileSync(file))}`).join('\n'));
}
function assertGameIds(label:string,scheduled:readonly {id:string}[],scores:readonly {id:string}[]){
 const expected=scheduled.map(game=>game.id).sort(),actual=scores.map(game=>game.id).sort();
 if(new Set(expected).size!==expected.length||new Set(actual).size!==actual.length||JSON.stringify(expected)!==JSON.stringify(actual))throw new Error(`Missing or duplicate ${label} game IDs`);
}
function assertComplete(s:LeagueState){
 if(s.pending||!regularOver(s)||s.next!==s.schedule.length)throw new Error(`Unfinished common season: ${s.league??'kbo'} ${s.next}/${s.schedule.length} ${s.pending?.kind??''}`);
 assertGameIds('regular',s.schedule,s.scores);
 if(!s.futures||s.futures.next!==s.futures.schedule.length)throw new Error(`Missing farm completion: ${s.futures?.next}/${s.futures?.schedule.length}`);
 assertGameIds('farm',s.futures.schedule,s.futures.scores);
 if(s.exhibition)assertGameIds('exhibition',s.exhibition.games,s.exhibition.scores);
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
function resultEvidence(s:LeagueState){
 const raw=JSON.stringify(s),save=serializeSave(makeSave(s.seed,[],{at:{year:s.year,phase:'regularSeason'},state:s},new Date(PERF_SAVE_TIMESTAMP)));
 const regularGames=s.scores.length,farmGames=s.futures!.scores.length,exhibitionGames=s.exhibition?.scores.length??0;
 return {regularGames,farmGames,exhibitionGames,totalGames:regularGames+farmGames+exhibitionGames,
  regularDates:new Set(s.scores.map(g=>g.date)).size,endDate:s.profileCalendar?.date??s.scores.at(-1)?.date,
  scoreHash:hash(JSON.stringify({regular:s.scores,farm:s.futures!.scores,exhibition:s.exhibition?.scores})),
  stateHash:hash(raw),canonicalStateHash:canonicalJsonHash(raw),fixedSaveHash:hash(save),canonicalFixedSaveHash:canonicalJsonHash(save),fixedSaveTimestamp:PERF_SAVE_TIMESTAMP,
  players:Object.keys(s.players).length,boxes:Object.keys(s.boxes??{}).length,pbp:Object.keys(s.pbp??{}).length,
  calendarEvents:[...(s.profileCalendar?.completed??[])],processMemory:process.memoryUsage()};
}
function runSeason(s:LeagueState,onProgress:(s:LeagueState)=>void){
 setEra(s);const began=performance.now(),cpuBefore=process.cpuUsage();
 startSeason(s);const initialized=performance.now();
 // Preserve the original public full-season action. Daily observations use independent clones below.
 apply(s,{kind:'regularEnd'});
 const ended=performance.now(),cpu=process.cpuUsage(cpuBefore);
 onProgress(s);assertComplete(s);
 const evidence=resultEvidence(s),elapsedMs=ended-began,playMs=ended-initialized;
 if(evidence.totalGames<=0||!Number.isFinite(elapsedMs)||elapsedMs<=0)throw new Error('Invalid season timing denominator');
 return {...evidence,elapsedMs,initializationMs:initialized-began,playMs,cpuMs:(cpu.user+cpu.system)/1000,
  perGameMs:elapsedMs/evidence.totalGames,playPerGameMs:playMs/evidence.totalGames};
}
type RunEvidence=ReturnType<typeof resultEvidence>;
function cursor(s:LeagueState):PerfCursor{return {next:s.next,farmNext:s.futures?.next??0,exhibitionNext:s.exhibition?.next??0,calendarDate:s.profileCalendar?.date??null,closedThrough:s.profileCalendar?.closedThrough??null};}
function count(s:LeagueState){return {regularGames:s.scores.length,farmGames:s.futures?.scores.length??0,exhibitionGames:s.exhibition?.scores.length??0};}
function runDaily(s:LeagueState,rows:DailyObservation[],onProgress:(s:LeagueState)=>void){
 setEra(s);const init=performance.now();startSeason(s);const initializationMs=performance.now()-init;
 const maximumCalls=s.schedule.length+(s.exhibition?.games.length??0)+1;
 while(!regularOver(s)){
  if(s.pending)throw new Error(`Daily benchmark paused at ${nextDate(s)}: ${s.pending.kind}`);
  if(rows.length>=maximumCalls)throw new Error('Daily benchmark exceeded the unchanged schedule boundary');
  const targetDate=nextDate(s);if(!targetDate)throw new Error('Daily benchmark has no next date');
  const phase=exhibitionDate(s)?'exhibition':'regular',before=cursor(s),scores=count(s);
  const began=performance.now();let failure:unknown;
  try{apply(s,{kind:'days',days:1});}catch(error){failure=error;}
  const elapsedMs=performance.now()-began,after=cursor(s),finished=count(s);
  rows.push({sequence:rows.length+1,phase,targetDate,before,after,elapsedMs,
   regularGames:finished.regularGames-scores.regularGames,farmGames:finished.farmGames-scores.farmGames,exhibitionGames:finished.exhibitionGames-scores.exhibitionGames});
  if(failure)throw failure;
  if(s.pending)throw new Error(`Daily benchmark created an unresolved ${(s.pending as NonNullable<LeagueState['pending']>).kind} decision`);
  if(JSON.stringify(before)===JSON.stringify(after))throw new Error(`Daily benchmark made no progress on ${targetDate}`);
 }
 onProgress(s);assertComplete(s);
 return {...resultEvidence(s),initializationMs,actionMs:rows.reduce((total,row)=>total+row.elapsedMs,0)};
}
interface ReferenceRun {scoreHash:string;stateHash:string;canonicalStateHash:string;fixedSaveHash:string;canonicalFixedSaveHash:string;regularGames:number;farmGames:number;exhibitionGames:number;}
function loadBaseline(){
 const requested=process.env.MLB_PERF_BASELINE;
 if(!requested)throw new Error('Set MLB_PERF_BASELINE to the verified pre-optimization Node report.json; no external path is hard-coded');
 const path=resolve(requested),bytes=readFileSync(path),report=JSON.parse(bytes.toString('utf8'));
 if(report.status!=='captured-results-identical'||report.seed!==PERF_FIXTURE_SEED||report.sourceHashBefore!==report.sourceHashAfter||!/^[a-f0-9]{64}$/.test(report.sourceHashBefore))throw new Error('Invalid or unfrozen Node baseline report');
 const runs={} as Record<RunKey,ReferenceRun>,artifacts:Record<string,string>={};
 for(const key of KEYS){
  const expected=report.runs?.[key];
  if(!expected||expected.fixedSaveTimestamp!==PERF_SAVE_TIMESTAMP)throw new Error(`Missing fixed-time ${key} baseline`);
  const statePath=resolve(dirname(path),`${key}-final.json.gz`),savePath=resolve(dirname(path),`${key}-fixed-save.json.gz`);
  const stateBytes=readFileSync(statePath),saveBytes=readFileSync(savePath),raw=gunzipSync(stateBytes).toString('utf8'),save=gunzipSync(saveBytes).toString('utf8');
  if(hash(raw)!==expected.stateHash||canonicalJsonHash(raw)!==expected.canonicalStateHash||hash(save)!==expected.fixedSaveHash)throw new Error(`Node baseline artifacts do not match ${key} report`);
  const state=JSON.parse(raw),saved=JSON.parse(save);
  if(saved.savedAt!==PERF_SAVE_TIMESTAMP||canonicalJsonHash(JSON.stringify(saved.snapshot?.state))!==expected.canonicalStateHash||
   hash(JSON.stringify({regular:state.scores,farm:state.futures?.scores,exhibition:state.exhibition?.scores}))!==expected.scoreHash)throw new Error(`Node baseline state/save/score disagree for ${key}`);
  if(state.scores.length!==expected.major||state.futures?.scores.length!==expected.farm||(state.exhibition?.scores.length??0)!==expected.spring)throw new Error(`Invalid Node baseline counts for ${key}`);
  runs[key]={scoreHash:expected.scoreHash,stateHash:expected.stateHash,canonicalStateHash:expected.canonicalStateHash,fixedSaveHash:expected.fixedSaveHash,
   canonicalFixedSaveHash:canonicalJsonHash(save),regularGames:expected.major,farmGames:expected.farm,exhibitionGames:expected.spring};
  artifacts[`${key}-final.json.gz`]=hash(stateBytes);artifacts[`${key}-fixed-save.json.gz`]=hash(saveBytes);
 }
 return {path,reportSha256:hash(bytes),sourceHash:report.sourceHashBefore,head:report.head,fixtureHashes:report.fixtureHashes,artifacts,runs};
}
function assertEquivalent(actual:RunEvidence,expected:ReferenceRun|RunEvidence,label:string){
 for(const field of ['scoreHash','stateHash','canonicalStateHash','fixedSaveHash','canonicalFixedSaveHash','regularGames','farmGames','exhibitionGames'] as const)
  if(actual[field]!==expected[field])throw new Error(`${label} changed ${field}: ${actual[field]} != ${expected[field]}`);
 return {score:true,canonicalState:true,canonicalFixedSave:true,rawStateIdentical:actual.stateHash===expected.stateHash,rawFixedSaveIdentical:actual.fixedSaveHash===expected.fixedSaveHash};
}

it.skipIf(!enabled)('measures three unchanged full-season pairs and three equivalent daily clones against per-game and daily limits',()=>{
 const startedAt=new Date().toISOString();
 const output=resolve(process.env.MLB_PERF_OUT??`../audits/league-profile-step8-20261107/performance-per-game-daily-${startedAt.replaceAll(':','-').replaceAll('.','-')}`);
 if(existsSync(resolve(output,'report.json')))throw new Error('Performance output already contains a report; choose a fresh directory');
 mkdirSync(output,{recursive:true});
 const before=sourceHash();const report:any={protocol:'fixed-fixture-common-season-v2-per-game-daily',startedAt,status:'running',sourceHashBefore:before,
  head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),seed:PERF_FIXTURE_SEED,
  scope:'Synthetic source-generated 2025 cohort; 2026 public startSeason + regularEnd, including default exhibitions and one playing farm. Independent MLB days:1 clones must preserve complete state/save. No full history, founding, annual contracts, postseason, user PBP or full-play completion claim.',
  fixtureNotes:['Actual MLB_PROFILE, H1/R1 supply and 175/40/26/28 allocation.','No prior recorded season; simulated-history July stores the unavailable lottery-history marker, not a live draft.','KBO: original 10 clubs/65-player organization plus a separate source-generated 33-player military fixture.','32-club saved geography snapshot; no actual expansion draft or entry-fee payment.','One discarded first-day warmup per profile. Three full pairs: KBO/MLB, MLB/KBO, KBO/MLB; then three independent MLB daily clones.','All three pairs and daily clones finish before threshold evaluation. A runtime, completion, state or source mismatch fails immediately.'],
  timingDefinition:'Primary = (startSeason + unmodified regularEnd wall time) / actual regular+farm+exhibition scores. Calendar/side-event overhead included. Not pure engine-call speed.',
  dailyDefinition:'Real apply(days:1), including ensureNumbers and all intervening idle-date farm/calendar work. Regular calls only for the 150ms gate; exhibitions reported separately. No division by calendar span.',
  hashDefinition:'Raw hashes retained; semantic full-state/save comparison sorts object keys only, preserves array order and every JSON value. Only makeSave savedAt is fixed by its public now argument.',
  machine:{node:process.version,platform:platform(),osRelease:release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,totalMemoryBytes:totalmem(),freeMemoryBefore:freemem()},samples:[],dailySamples:[],
  thresholds:{perGameRatio:1.3,maxDateMedianMs:150},thresholdEvaluation:'After all three valid primary pairs and three valid daily runs; median normalized MLB cost / median normalized KBO cost, and maximum matched-date three-run median.'};
 const write=()=>writeFileSync(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');write();
 let current:LeagueState|undefined;
 const progress=(s:LeagueState)=>{report.lastState={league:s.league??'kbo',date:s.profileCalendar?.date,next:s.next,regularScores:s.scores.length,farmNext:s.futures?.next,farmScores:s.futures?.scores.length,pending:s.pending?.kind??null};};
 try{
  const baseline=loadBaseline();report.baseline=baseline;write();
  remove=registerProfileForTest(MLB_PROFILE);
  const preparation=performance.now();
  const kbo=buildKboPerfFixture(),mlb30=buildMlbPerfFixture(30),mlb32=buildMlbPerfFixture(32);
  report.fixturePreparationMs=performance.now()-preparation;
  report.fixtures={kbo:perfFixtureSummary(kbo),mlb30:perfFixtureSummary(mlb30),mlb32:perfFixtureSummary(mlb32)};
  report.fixtureHashes={kbo:hash(JSON.stringify(kbo)),mlb30:hash(JSON.stringify(mlb30)),mlb32:hash(JSON.stringify(mlb32))};
  if(mlb30.teams.length!==30||mlb32.teams.length!==32||mlb32.history.length||kbo.history.length)throw new Error('Invalid fixture boundaries');
  for(const key of KEYS)if(report.fixtureHashes[key]!==baseline.fixtureHashes?.[key])throw new Error(`Optimization changed the ${key} input fixture`);
  for(const fixture of [kbo,mlb32]){current=structuredClone(fixture);setEra(current);startSeason(current);apply(current,{kind:'days',days:1});if(current.pending)throw new Error('Warmup produced an unresolved decision');}
  report.warmup='One first common day per profile, discarded and excluded from timings; current default includes spring games';write();
  const firstRuns:Partial<Record<RunKey,ReturnType<typeof runSeason>>>={};
  for(let repetition=0;repetition<3;repetition++){
   const sample:any={repetition:repetition+1,order:repetition%2?['mlb32','kbo']:['kbo','mlb32'],runs:{}};report.samples.push(sample);write();
   for(const key of sample.order as RunKey[]){
    current=structuredClone(key==='kbo'?kbo:mlb32);
    const run=runSeason(current,progress);sample.runs[key]=run;write();
    sample.runs[key].baselineEquality=assertEquivalent(run,baseline.runs[key],`${key} baseline`);
    if(firstRuns[key])sample.runs[key].repeatEquality=assertEquivalent(run,firstRuns[key]!,`${key} repetition`);
    else firstRuns[key]=run;
    console.log(`PERF ${sample.repetition} ${key} ${run.elapsedMs.toFixed(2)}ms / ${run.totalGames} games = ${run.perGameMs.toFixed(4)}ms/game`);write();
   }
   sample.perGameRatio=sample.runs.mlb32.perGameMs/sample.runs.kbo.perGameMs;
   sample.elapsedRatioDiagnosticOnly=sample.runs.mlb32.elapsedMs/sample.runs.kbo.elapsedMs;write();
  }
  for(let repetition=0;repetition<3;repetition++){
   const rows:DailyObservation[]=[];const daily:any={repetition:repetition+1,actions:rows};report.dailySamples.push(daily);write();
   current=structuredClone(mlb32);daily.result=runDaily(current,rows,progress);write();
   daily.primaryEquality=assertEquivalent(daily.result,firstRuns.mlb32!,'daily clone versus regularEnd');
   daily.baselineEquality=assertEquivalent(daily.result,baseline.runs.mlb32,'daily clone versus Node baseline');
   console.log(`PERF DAILY ${repetition+1} ${rows.length} actions, full state/save equivalent`);write();
  }
  report.sourceHashAfter=sourceHash();if(report.sourceHashAfter!==before)throw new Error('Source changed during benchmark; timings are invalid');
  const kboCost=median(report.samples.map((sample:any)=>sample.runs.kbo.perGameMs)),mlbCost=median(report.samples.map((sample:any)=>sample.runs.mlb32.perGameMs));
  report.dailySummary=summarizeDaily(report.dailySamples.map((sample:any)=>sample.actions));
  report.summary={medianKboPerGameMs:kboCost,medianMlbPerGameMs:mlbCost,medianPerGameRatio:mlbCost/kboCost,
   medianKboElapsedMs:median(report.samples.map((sample:any)=>sample.runs.kbo.elapsedMs)),medianMlbElapsedMs:median(report.samples.map((sample:any)=>sample.runs.mlb32.elapsedMs)),
   medianKboInitializationMs:median(report.samples.map((sample:any)=>sample.runs.kbo.initializationMs)),medianMlbInitializationMs:median(report.samples.map((sample:any)=>sample.runs.mlb32.initializationMs)),
   medianKboPlayPerGameMs:median(report.samples.map((sample:any)=>sample.runs.kbo.playPerGameMs)),medianMlbPlayPerGameMs:median(report.samples.map((sample:any)=>sample.runs.mlb32.playPerGameMs)),
   worstPairPerGameRatio:Math.max(...report.samples.map((sample:any)=>sample.perGameRatio)),maxDateMedianMs:report.dailySummary.maxDateMedianMs,medianWorstDailyMsDiagnosticOnly:report.dailySummary.medianWorstMs};
  report.required={perGamePassed:report.summary.medianPerGameRatio<=report.thresholds.perGameRatio,dailyPassed:report.summary.maxDateMedianMs<=report.thresholds.maxDateMedianMs};
  const passed=report.required.perGamePassed&&report.required.dailyPassed;
  report.status=passed?'passed-initial-fixture-scope':'performance-failed';report.finishedAt=new Date().toISOString();write();
  if(!passed)throw new Error(`Performance limits failed after all repetitions: per-game ${report.summary.medianPerGameRatio.toFixed(4)} / 1.3; maximum dated median ${report.summary.maxDateMedianMs.toFixed(3)}ms / 150ms`);
 }catch(error){
  report.status=report.status==='performance-failed'?report.status:'runtime-or-validation-failed';report.error=error instanceof Error?{message:error.message,stack:error.stack}:String(error);
  report.failedState=current?{league:current.league??'kbo',year:current.year,date:current.profileCalendar?.date,next:current.next,schedule:current.schedule.length,regularScores:current.scores.length,farmNext:current.futures?.next,farmSchedule:current.futures?.schedule.length,farmScores:current.futures?.scores.length,pending:current.pending}:null;
  report.sourceHashAfter=sourceHash();report.finishedAt=new Date().toISOString();write();throw error;
 }
},900_000);
