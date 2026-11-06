import {beforeAll,it,expect} from 'vitest';
import {developmentClass,chooseSquad,assignOrganization,US_LEVELS} from '../src/leagues/us/player-supply';
import {playUSMatch,type USMatchState,type USMatchRequest} from '../src/leagues/us/engine-adapter';
import {setEra} from '../src/league/era';
import {isPitcher} from '../src/league/players';
import type {Player} from '../src/model/types';
let players:Player[],state:USMatchState,request:USMatchRequest;
beforeAll(()=>{
 players=developmentClass('us-engine-test',2025,0);
 const home=chooseSquad(players,26),used=new Set(home),away=chooseSquad(players.filter(p=>!used.has(p.id)),26);
 for(const p of players)p.status='active';
 state={seed:'us-engine-test',year:2026,players:Object.fromEntries(players.map(p=>[p.id,p])),arms:{},rotation:{},lines:{}};
 request={id:'game-1',date:'2026-04-01',home:{id:'club-a',players:home},away:{id:'club-b',players:away},postseason:false,framing:0.5,keepLog:true};
},20000);
it('uses distinct stable player IDs across generated development batches',()=>{
 const second=developmentClass('us-engine-test',2025,1);
 expect(new Set([...players,...second].map(p=>p.id)).size).toBe(players.length+second.length);
 expect(players.every(p=>p.service.military==='exempt'&&p.contract===null)).toBe(true);
});
it('assigns 175 actual source players to six disjoint squads with viable batteries',()=>{
 const organization=assignOrganization(players);
 expect(new Set(Object.values(organization).flat()).size).toBe(175);
 for(const level of US_LEVELS){const squad=organization[level].map(id=>state.players[id]!);expect(squad.filter(isPitcher).length).toBeGreaterThanOrEqual(13);expect(squad.filter(p=>p.position==='C').length).toBeGreaterThanOrEqual(2);}
});
it('plays the unchanged source PA engine deterministically, with actual defense and running traces',()=>{
 const original=JSON.stringify(state),a=playUSMatch(state,request),b=playUSMatch(structuredClone(state),request);
 expect(a).toEqual(b);expect(JSON.stringify(state)).toBe(original);
 expect(a.box.result).not.toBe('tie');expect(a.log.length).toBeGreaterThan(50);
 expect(a.log.some(x=>x.trace?.play?.defense.length)).toBe(true);
 expect(a.box.home.batting.length).toBeGreaterThanOrEqual(9);
 expect(Object.keys(a.arms).length).toBeGreaterThanOrEqual(2);
});
it('US input and generation do not inherit a previously opened Korean historical scenario',()=>{
 const normal=playUSMatch(state,request);
 setEra({era:-44,historical:true});
 try{expect(playUSMatch(state,request)).toEqual(normal);expect(developmentClass('us-engine-test',2025,0).map(p=>[p.id,p.velocity])).toEqual(players.map(p=>[p.id,p.velocity]));}finally{setEra(null);}
});
it('lineup and bullpen selections use public scouting, independently of hidden abilities',()=>{
 const before=playUSMatch(state,request),other=structuredClone(state);
 for(const p of Object.values(other.players))for(const key of Object.keys(p.hidden.current))p.hidden.current[key as keyof typeof p.hidden.current]=80;
 const after=playUSMatch(other,request);
 expect(after.box.home.batting.filter(b=>!b.sub).map(b=>[b.id,b.pos])).toEqual(before.box.home.batting.filter(b=>!b.sub).map(b=>[b.id,b.pos]));
 expect(after.box.home.pitching[0]!.id).toBe(before.box.home.pitching[0]!.id);
});
it('rejects duplicate membership before consuming a game or rotation',()=>{
 expect(()=>playUSMatch(state,{...request,away:request.home})).toThrow();
 expect(state.rotation).toEqual({});
});
it('retains the original minor-league pitcher batting fallback after September call-ups',()=>{
 const shortened={...request,home:{...request.home,players:[...request.home.players.filter(id=>isPitcher(state.players[id]!)),...request.home.players.filter(id=>!isPitcher(state.players[id]!)).slice(0,8)]}};
 expect(()=>playUSMatch(state,shortened)).toThrow();
 const result=playUSMatch(state,{...shortened,minorLeague:true});
 expect(result.box.home.batting.filter(b=>!b.sub)).toHaveLength(9);
 expect(result.box.home.batting.some(b=>!b.sub&&isPitcher(state.players[b.id]!))).toBe(true);
 expect(result).toEqual(playUSMatch(JSON.parse(JSON.stringify(state)),{...shortened,minorLeague:true}));
});
it('supports scheduled seven-inning minors while explicit nine innings reproduce the original result',()=>{
 expect(playUSMatch(state,{...request,regulationInnings:9})).toEqual(playUSMatch(state,request));
 let normalEnd=0,extra=0;
 for(let n=0;n<80;n++){
  const result=playUSMatch(state,{...request,id:'seven-'+n,regulationInnings:7,keepLog:false}),b=result.box;
  expect(b.innings).toBeGreaterThanOrEqual(7);expect(b.result).not.toBe('tie');expect(b.away.lineScore).toHaveLength(b.innings);
  expect(b.home.lineScore.length).toBeGreaterThanOrEqual(b.innings-1);
  if(b.innings===7)normalEnd++;else extra++;
 }
 expect(normalEnd).toBeGreaterThan(0);expect(extra).toBeGreaterThan(0);
});
