import {afterEach,expect,it,vi} from 'vitest';
import {createHash} from 'node:crypto';
const gate=vi.hoisted(()=>({enabled:false}));
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import {loadSave} from './helpers';
import {apply} from '../src/league/actions';
import {autoDecision} from '../src/league/expansion';
import {setEra} from '../src/league/era';
import type {LeagueState} from '../src/league/state';
const originalPayload=(s:LeagueState)=>JSON.stringify(s,(key,value)=>key==='observed'||key==='campus'?undefined:value);
afterEach(()=>{gate.enabled=false;setEra(null);});
it('adds only observation books and the existing campus projection over 20 actual game days',()=>{
 const initial=loadSave('2.0.83');
 const run=(enabled:boolean)=>{
  const s=structuredClone(initial);gate.enabled=enabled;setEra(s);
  for(let day=0;day<20;){
   if(s.pending){apply(s,{kind:'decide',input:autoDecision(s)!});continue;}
   apply(s,{kind:'days',days:1});day++;
  }return s;
 };
 const old=run(false),observed=run(true);
 expect(Object.values(observed.lines).filter(l=>l.observed).length).toBeGreaterThan(100);
 expect(Object.values(observed.futures!.lines).filter(l=>l.observed).length).toBeGreaterThan(100);
 // Cache reuse may change object insertion order, never a stored value or array order.
 const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 const hash=(s:LeagueState)=>createHash('sha256').update(JSON.stringify(canonical(JSON.parse(originalPayload(s))))).digest('hex');
 expect(hash(observed)).toBe(hash(old));
});
