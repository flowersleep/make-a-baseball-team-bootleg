import {afterEach,expect,it,vi} from 'vitest';
const gate=vi.hoisted(()=>({enabled:false}));
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import {loadSave} from './helpers';
import {rng} from '../src/draftroom';
import {aiOffers,blockOffers} from '../src/league/offers';
import {setEra} from '../src/league/era';
import type {LeagueState} from '../src/league/state';
import * as strategy from '../src/league/strategy';
afterEach(()=>{gate.enabled=false;setEra(null);vi.restoreAllMocks();});
it('reuses only a read-only offer batch and preserves full KBO state and random draws',()=>{
 const base=loadSave('2.0.83');base.phase='regular';base.offseason=null;
 const run=(cached:boolean,seed:string)=>{
  const s=structuredClone(base);setEra(s);gate.enabled=cached;
  const r=rng(seed),draws:number[]=[];
  aiOffers(s,`${s.year}-06-01`,()=>{const n=r();draws.push(n);return n;});
  return {s,draws,next:r()};
 };
 const calls=vi.spyOn(strategy,'clubStrategy');let original=0,cached=0,offers=0;
 for(let i=0;i<24;i++){
  calls.mockClear();const before=run(false,`offer-cache-${i}`);original+=calls.mock.calls.length;
  calls.mockClear();const after=run(true,`offer-cache-${i}`);cached+=calls.mock.calls.length;
  expect(after).toEqual(before);offers+=after.s.user!.tradeOffers?.length??0;
 }
 expect(offers).toBeGreaterThan(0);expect(cached).toBeLessThan(original);
});
it('rebuilds the read-only context after the roster or public report changes between offer batches',()=>{
 const initial=loadSave('2.0.83');initial.phase='regular';initial.offseason=null;
 const id=initial.rosters[initial.user!.teamId]!.active.find(id=>initial.players[id]!.proSince<=initial.year)!;
 const run=(cached:boolean)=>{const s=structuredClone(initial);setEra(s);gate.enabled=cached;
  blockOffers(s,id,`${s.year}-06-01`);s.user!.tradeOffers=[];
  for(const p of Object.values(s.players))if(p.teamId!==s.user!.teamId){p.scouting.current=25;p.scouting.tools.contact=25;}
  blockOffers(s,id,`${s.year}-06-02`);return s;};
 expect(run(true)).toEqual(run(false));
});
