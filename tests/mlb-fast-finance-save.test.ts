import { afterEach, beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { fillProfileHistoryVacancies } from '../src/league/profile-major-history';
import { initializeProfileHistoryFinanceEstimate, prepareProfileHistoryFinanceEstimate } from '../src/league/profile-finance-estimates';
import { closeProfileFastHistoryYear, prepareProfileFastHistoryYearEnd, requireProfileFastHistoryWinter } from '../src/league/profile-fast-finance';
import { profileFinanceBookProblem, profileSavedFinanceProblem } from '../src/league/profile-finance-validation';
import { renewSalary } from '../src/league/contracts';
import { leaveLeague, setSalary } from '../src/league/offseason';
import { makeSave, parseSave, parseSaveValue, serializeSave } from '../src/save/format';
import { migrateLeagueSnapshot } from '../src/save/profile-migrate';
import type { LeagueState } from '../src/league/state';
import manifest from './fixtures/mlb-v2-finance-boundary/manifest.json';
import { SIM_VERSION } from '../src/core/version';

let restore: () => void;
let template: LeagueState | undefined;
const sha=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex');
const now=new Date('2026-11-07T00:00:00Z');
beforeEach(()=>{restore=registerProfileForTest(MLB_PROFILE);setEra({league:'mlb'});});
afterEach(()=>{restore();setEra(null);});

function empty() {
  const state=createHistoryState('fast-finance-save-boundary');
  state.profileHistory={kind:'fast',throughYear:2014};
  return state;
}
/** A declared accounting-only fixture, not a completed baseball history. It uses real source
 * players/contracts and thirty clubs, then keeps one minor contract per club for bounded tests. */
function populated() {
  if(!template){
    const state=empty();initializeProfileHistoryFinanceEstimate(state,1995);fillProfileHistoryVacancies(state,1995);
    const selected=state.teams.map(team=>Object.values(state.players).find(p=>p.teamId===team.id)!);
    state.players=Object.fromEntries(selected.map(p=>[p.id,p]));
    state.rosters=Object.fromEntries(selected.map(p=>[p.teamId!,{active:[],futures:[],third:[p.id]}]));
    state.majorRoster={reserve:Object.fromEntries(state.teams.map(team=>[team.id,[]]))};
    template=state;
  }
  return structuredClone(template);
}
function closed(years=1) {
  const state=populated();closeProfileFastHistoryYear(state,1995,'initial-minor-contract-projection');
  for(let year=1996;year<1995+years;year++){
    state.year=year;state.profileCalendar={year,date:`${year}-01-15`,completed:[]};
    for(const p of Object.values(state.players))setSalary(p,year,renewSalary(p,year,state),state);
    closeProfileFastHistoryYear(state,year);
  }
  return state;
}
const encoded=(state:LeagueState)=>serializeSave(makeSave(state.seed,[],{at:{year:state.year,phase:'offseason'},state},now));

it('has genuine pre-runtime v2 codec evidence and rejects its populated cohort without rewriting anything',()=>{
  expect(manifest.status).toBe('actual-production-v2-codec-capture');
  for(const row of manifest.snapshots){
    const bytes=readFileSync(new URL(`./fixtures/mlb-v2-finance-boundary/${row.file}`,import.meta.url));
    expect(sha(bytes)).toBe(row.gzipSha256);
    const text=gunzipSync(bytes).toString('utf8');expect(sha(text)).toBe(row.serializedSha256);
    const raw=JSON.parse(text),before=JSON.stringify(raw);
    expect(raw.snapshot.state.leagueVersion).toBe('mlb-2026-v2');
    if(row.name==='generated-cohort'){
      expect(()=>parseSaveValue(raw)).toThrow(expect.objectContaining({problem:'leagueVersion'}));
      expect(migrateLeagueSnapshot(raw.snapshot.state)).toBeNull();
    }else{
      const loaded=parseSaveValue(raw);
      expect(loaded.migratedProfileFrom).toEqual({league:'mlb',from:'mlb-2026-v2',to:MLB_PROFILE.version});
      expect(loaded.snapshot!.state).toEqual({...raw.snapshot.state,sim:SIM_VERSION,leagueVersion:MLB_PROFILE.version});
      expect((loaded.snapshot!.state as LeagueState).profileFinanceEstimates).toBeUndefined();
      raw.inputs.push({at:raw.snapshot.at,kind:'advance',data:null});
      expect(()=>parseSaveValue(raw)).toThrow(expect.objectContaining({problem:'otherSim'}));raw.inputs=[];
    }
    expect(JSON.stringify(raw)).toBe(before);
  }
});

it('does not recreate 70,000 opening cash for a populated or progressed state with missing evidence',()=>{
  const state=populated();delete state.profileFinanceEstimates;
  for(const action of [()=>initializeProfileHistoryFinanceEstimate(state,1995),()=>prepareProfileFastHistoryYearEnd(state),()=>requireProfileFastHistoryWinter(state)]){
    const before=structuredClone(state);expect(action).toThrow();expect(state).toEqual(before);
  }
  const raw=JSON.parse(encoded(state)),before=JSON.stringify(raw);
  expect(()=>parseSaveValue(raw)).toThrow(expect.objectContaining({problem:'damaged'}));expect(JSON.stringify(raw)).toBe(before);
  const later=empty();later.year=1996;
  expect(()=>initializeProfileHistoryFinanceEstimate(later,1996)).toThrow();expect(later.profileFinanceEstimates).toBeUndefined();
  delete later.profileHistory;later.year=2026;
  expect(()=>parseSave(encoded(later))).toThrow(expect.objectContaining({problem:'damaged'}));
  const old=empty();old.leagueVersion='mlb-2026-v2';
  expect(()=>initializeProfileHistoryFinanceEstimate(old,1995)).toThrow('supported profile version');
  expect(old.profileFinanceEstimates).toBeUndefined();
});

it('accepts only the actual untouched initial opening and a fully closed fast-year checkpoint',()=>{
  const state=empty();const first=encoded(state);expect(serializeSave(parseSave(first))).toBe(first);
  initializeProfileHistoryFinanceEstimate(state,1995);
  expect(state.profileFinanceEstimates).toMatchObject({schema:1,origin:{year:1995,lastFastYear:2014,openingCash:70000}});
  const opening=encoded(state);expect(serializeSave(parseSave(opening))).toBe(opening);
  const ended=closed();const text=encoded(ended);expect(serializeSave(parseSave(text))).toBe(text);
  const snapshot=structuredClone(ended);closeProfileFastHistoryYear(ended,1995);expect(ended).toEqual(snapshot);
  const orphan=populated();orphan.profileFinanceEstimates=prepareProfileHistoryFinanceEstimate(orphan,1995,'initial-minor-contract-projection');
  expect(()=>parseSave(encoded(orphan))).toThrow(expect.objectContaining({problem:'damaged'}));
  expect(()=>closeProfileFastHistoryYear(orphan,1995)).toThrow('atomic B-pay');
  orphan.year=1996;
  const previous=structuredClone(orphan);
  expect(()=>closeProfileFastHistoryYear(orphan,1996)).toThrow('previous year lacks');
  expect(orphan).toEqual(previous);
});

it('validates complete saved estimates in recorded/live years without fast execution or current salary reconstruction',()=>{
  const state=closed(20);
  state.year=2015;state.profileHistory={kind:'simulated',throughYear:2025};
  const p=Object.values(state.players)[0]!;p.status='retired';p.teamId=null;p.contract=null;
  for(const roster of Object.values(state.rosters))roster.third=roster.third.filter(id=>id!==p.id);
  const text=encoded(state);expect(serializeSave(parseSave(text))).toBe(text);
  setEra(null);
  expect(profileSavedFinanceProblem(state,MLB_PROFILE)).toBeNull();
  expect(profileFinanceBookProblem(state.profileFinanceEstimates,{profile:MLB_PROFILE,firstYear:1995,lastFastYear:2014,latestYear:2014,clubIds:state.teams.map(t=>t.id),requireClosures:true,players:state.players})).toBeNull();
  state.year=2026;delete state.profileHistory;
  expect(profileSavedFinanceProblem(state,MLB_PROFILE)).toBeNull();
  // Save-boundary cardinality fixture only: adding two present-day clubs must not rewrite the
  // original thirty-club, closed historical book or require current history-execution context.
  for(const id of ['new','rival']){
    state.teams.push({...state.teams[0]!,id,kind:'expansion',founded:2026,firstTeamFrom:2027});
    state.rosters[id]={active:[],futures:[],third:[]};state.majorRoster!.reserve[id]=[];
  }
  const historicalBook=structuredClone(state.profileFinanceEstimates);
  expect(state.teams).toHaveLength(32);expect(historicalBook!.origin.clubIds).toHaveLength(30);
  expect(profileSavedFinanceProblem(state,MLB_PROFILE)).toBeNull();
  expect((parseSave(encoded(state)).snapshot!.state as LeagueState).profileFinanceEstimates).toEqual(historicalBook);
  expect(state.profileFinanceEstimates).toEqual(historicalBook);
  const partial=closed();partial.year=2015;partial.profileHistory={kind:'simulated',throughYear:2025};
  expect(profileSavedFinanceProblem(partial,MLB_PROFILE)).toContain('incomplete F-est predecessor');
});

it('keeps a closed estimate when original retirement prunes a minor-only player, including same-year replay and reload',()=>{
  const state=closed(),p=Object.values(state.players)[0]!,id=p.id,book=structuredClone(state.profileFinanceEstimates);
  expect(p.career.some(row=>!row.level)).toBe(false);expect(state.lines[id]).toBeUndefined();
  leaveLeague(state,p,'retired');expect(state.players[id]).toBeUndefined();
  const after=structuredClone(state);closeProfileFastHistoryYear(state,1995);expect(state).toEqual(after);
  expect(requireProfileFastHistoryWinter(state)).toBe(false);expect(state.profileFinanceEstimates).toEqual(book);
  const text=encoded(state),loaded=parseSave(text).snapshot!.state as LeagueState;
  expect(loaded.players[id]).toBeUndefined();expect(loaded.profileFinanceEstimates).toEqual(book);
  expect(loaded.profileFinanceEstimates!.fastClosures![0]!.receipts.some(row=>row.id===id)).toBe(true);
});

it.each(['schema','origin','closure','amount','duplicate-pay','tax','net','partial-year','empty-populated','missing-term','conflicting-term','duplicate-term'] as const)('rejects %s corruption before codec repair without modifying source bytes',(damage)=>{
  const state=closed(),raw=JSON.parse(encoded(state)),book=raw.snapshot.state.profileFinanceEstimates;
  if(damage==='schema')book.schema=0;
  else if(damage==='origin')book.origin.openingCash+=1;
  else if(damage==='closure')book.fastClosures=[];
  else if(damage==='amount')book.fastClosures[0].receipts[0].basePaid+=1;
  else if(damage==='duplicate-pay'){
    const id=book.fastClosures[0].receipts[0].id,rows=raw.snapshot.state.players[id].service.majorContractService.salaryPayments;rows.push({...rows[0]});
  }else if(damage==='tax')book.seasons[0].cbt.tax+=1;
  else if(damage==='net')book.seasons[0].net+=1;
  else if(damage==='partial-year')book.seasons.pop();
  else if(damage==='empty-populated'){book.seasons=[];book.fastClosures=[];for(const club of Object.values(book.clubs) as {cash:number;consecutiveOverages:number}[]){club.cash=70000;club.consecutiveOverages=0;}}
  else{
    const id=book.fastClosures[0].receipts[0].id,contract=raw.snapshot.state.players[id].contract;
    if(damage==='missing-term')delete contract.major.term;
    else if(damage==='conflicting-term')contract.major.term.salaries[0].amount+=1;
    else contract.salaries.unshift({...contract.major.term.salaries[0],amount:contract.major.term.salaries[0].amount+1});
  }
  const before=JSON.stringify(raw);
  expect(()=>parseSaveValue(raw)).toThrow(expect.objectContaining({problem:'damaged'}));expect(JSON.stringify(raw)).toBe(before);
});
