import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState, UserClub } from '../src/league/state';
import { setEra } from '../src/league/era';
import { futuresSquad } from '../src/league/futures';
import { emergencyFarmPitcher, matchInputs, rotationFor } from '../src/league/manager';
import { playFuturesDay } from '../src/league/season';
import { pitchedProfileFarmToday } from '../src/league/profile-farm';
import { isPitcher } from '../src/league/players';
import { postProfileWaiver } from '../src/league/profile-waivers';

const home='npb-c01', away='npb-p01', date='2026-08-26';
beforeEach(()=>{ vi.stubEnv('VITE_LEAGUES','npb'); setEra({league:'npb'}); });
afterEach(()=>{ setEra(null); vi.unstubAllEnvs(); });

/** Minimal shape of the native failure: fourteen healthy pitchers are registered, the remaining
 * nine pitchers cannot play, and the farm squad contains seventeen healthy position players. */
function fixture(): LeagueState {
  const s=buildNpbProfileFixture().snapshot!.state as LeagueState;
  const template=structuredClone(Object.values(s.players)[0]!);
  s.players={}; s.rosters={}; s.teams=s.teams.filter(t=>[home,away].includes(t.id)); s.phase='regular';
  s.schedule=[{id:'major',date,home,away}]; s.profileCalendar={year:2026,date,completed:[]};
  for(const teamId of [home,away]) {
    const roster=s.rosters[teamId]={active:[],futures:[],third:[]} as LeagueState['rosters'][string];
    for(let n=0;n<70;n++) {
      const p=structuredClone(template), pitcher=n<23;
      p.id=`${teamId}-${n}`; p.teamId=teamId; p.status='active'; p.proSince=2020; p.birthday='2000-01-01'; p.twoWay=false;
      p.role=pitcher?(n<5?'SP':'RP'):n%8===0?'C':'IF';
      p.position=pitcher?null:(['C','1B','2B','3B','SS','LF','CF','RF'] as const)[n%8]!;
      p.origin={...p.origin,kind:'draftClass',nationality:'일본',asiaQuota:false};
      p.contract={teamId,kind:'standard',signedIn:2025,signingBonus:0,salaries:[{season:2026,amount:420}]};
      const tools={contact:50,power:50,eye:50,speed:50,defense:50,stuff:50,command:50,breaking:50,stamina:50};
      p.hidden.current={...tools}; p.hidden.potential={...tools}; p.scouting.tools={...tools}; p.scouting.futureTools={...tools}; p.scouting.current=50;
      s.players[p.id]=p;
      const squad=n<14 || (n>=40&&n<57)?'active':n<23?'third':n<40?'futures':'third';
      roster[squad].push(p.id);
      if(n>=14&&n<23) s.injuries[p.id]={until:'2026-10-01',days:60,onList:false,part:'test'};
    }
  }
  // The opponent has an ordinary farm pitcher, so only the affected club needs emergency cover.
  delete s.injuries[`${home}-14`]; s.rosters[home]!.third=s.rosters[home]!.third.filter(id=>id!==`${home}-14`); s.rosters[home]!.futures.push(`${home}-14`);
  s.futures={teams:[home,away],schedule:['26','27','28','29','30'].map(day=>({id:`farm-${day}`,date:`2026-08-${day}`,home,away})),next:0,scores:[],lines:{},training:{}};
  return s;
}

it('adds exactly one existing unused registered pitcher only when a dated farm squad has none',()=>{
  const s=fixture(), roster=structuredClone(s.rosters), before=JSON.stringify(s);
  const usual=futuresSquad(s,away), actual=futuresSquad(s,away,date);
  expect(usual).toHaveLength(17); expect(usual.some(id=>isPitcher(s.players[id]!))).toBe(false);
  expect(actual).toHaveLength(18); expect(actual.slice(0,-1)).toEqual(usual);
  const cover=actual.at(-1)!;
  expect(s.rosters[away]!.active).toContain(cover); expect(rotationFor(s,s.rosters[away]!.active).map(p=>p.id)).not.toContain(cover);
  expect(futuresSquad(s,home,date)).toEqual(futuresSquad(s,home));
  expect(s.rosters).toEqual(roster); expect(JSON.stringify(s)).toBe(before);
});

it('keeps injuries, suspension, absence, pending waivers and same-day actual pitching unavailable',()=>{
  const s=fixture();
  const exclude=(run:(id:string)=>void)=>{const id=emergencyFarmPitcher(s,away,date)!;expect(id).toBeTruthy();run(id);expect(emergencyFarmPitcher(s,away,date)).not.toBe(id);};
  exclude(id=>{s.injuries[id]={until:'2026-09-01',days:6,onList:false,part:'test'};});
  exclude(id=>{(s.suspended??={})[id]={reason:'test',since:date,until:'2026-09-01',games:1};});
  exclude(id=>{s.away[id]='2026-09-01';});
  exclude(id=>{(s.abroad??={})[id]='2026-09-01';});
  exclude(id=>postProfileWaiver(s,id,date));
  exclude(id=>{s.arms[id]={lastDate:date,lastPitches:10,streak:1};});
  exclude(id=>{s.players[id]!.service.profileFaDeclaration={year:2026,declaredOn:date,from:away,overseasEligible:false,retainedBy:away};});
});

it('protects all fixed rotation entries and the user-selected chosen postseason starter',()=>{
  const s=fixture(), first=emergencyFarmPitcher(s,away,date)!;
  s.user={teamId:away,lineup:{rotation:[first]},postPlan:{starter:`${away}-13`}} as unknown as UserClub;
  const selected=emergencyFarmPitcher(s,away,date)!;
  expect(selected).not.toBe(first); expect(selected).not.toBe(`${away}-13`);
  expect(rotationFor(s,s.rosters[away]!.active,undefined,[first]).map(p=>p.id)).not.toContain(selected);
});

it('plays all five affected dates, saves real farm pitching and keeps registration unchanged',()=>{
  const s=fixture(), active=[...s.rosters[away]!.active];
  for(const day of ['26','27','28','29','30']) playFuturesDay(s,`2026-08-${day}`);
  expect(s.futures!.next).toBe(5); expect(s.futures!.scores.map(g=>g.id)).toEqual(['farm-26','farm-27','farm-28','farm-29','farm-30']);
  expect(s.rosters[away]!.active).toEqual(active); expect(s.demoted).toBeUndefined();
  for(const day of ['26','27','28','29','30']) expect(active.some(id=>pitchedProfileFarmToday(s,id,`2026-08-${day}`))).toBe(true);
});

it('uses saved farm appearances to prevent a later first-team appearance on the same day',()=>{
  const s=fixture(); playFuturesDay(s,date);
  const cover=s.rosters[away]!.active.find(id=>pitchedProfileFarmToday(s,id,date))!;
  expect(cover).toBeTruthy();
  const input=matchInputs(s,date,{teamId:home},{teamId:away}).away!;
  expect([input.starter.id,...input.bullpen.map(p=>p.id)]).not.toContain(cover);
  const untouched=s.rosters[away]!.active.find(id=>isPitcher(s.players[id]!)&&!pitchedProfileFarmToday(s,id,date))!;
  expect(pitchedProfileFarmToday(s,untouched,date)).toBe(false);
  expect(pitchedProfileFarmToday(s,cover,'2026-08-27')).toBe(false);
});

it('leaves the failed fixture and rotation cursors intact on an explicit error, including retries',()=>{
  const s=fixture();
  for(const id of s.rosters[away]!.active.filter(id=>isPitcher(s.players[id]!))) s.injuries[id]={until:'2026-09-01',days:6,onList:false,part:'test'};
  const before=JSON.stringify(s);
  expect(()=>playFuturesDay(s,date)).toThrow(/Farm game farm-26.*no legal lineup/);
  expect(JSON.stringify(s)).toBe(before);
  expect(()=>playFuturesDay(s,date)).toThrow(/Farm game farm-26/); expect(JSON.stringify(s)).toBe(before);
});

it('does not add emergency registered players for the legacy KBO policy',()=>{
  const s=fixture(); setEra(null); const before=JSON.stringify(s);
  expect(emergencyFarmPitcher(s,away,date)).toBeUndefined();
  expect(futuresSquad(s,away,date)).toEqual(futuresSquad(s,away)); expect(JSON.stringify(s)).toBe(before);
});

it('fills only an unplayable nine from healthy reserves and registered bench bats without changing registration',()=>{
  const s=fixture(), r=s.rosters[home]!;
  r.futures=r.futures.slice(0,5).concat(`${home}-14`);
  const reserves=r.third.filter(id=>!s.injuries[id]).slice(0,2);
  r.third=reserves;
  const unavailable=r.active.find(id=>!isPitcher(s.players[id]!))!;
  s.injuries[unavailable]={until:'2026-09-01',days:6,onList:false,part:'test'};
  const before=JSON.stringify(s), ids=futuresSquad(s,home,date);
  expect(ids).toHaveLength(9);
  expect(ids).toEqual(expect.arrayContaining(reserves));
  expect(ids.filter(id=>r.active.includes(id))).toHaveLength(1);
  expect(ids).not.toContain(unavailable);
  expect(JSON.stringify(s)).toBe(before);
  expect(matchInputs(s,date,{teamId:home,ids},{teamId:away,ids:futuresSquad(s,away,date)}).home?.lineup).toHaveLength(9);
  expect(s.rosters[home]).toEqual(JSON.parse(before).rosters[home]);
});
