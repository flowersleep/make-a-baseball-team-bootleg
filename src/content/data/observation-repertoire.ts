/** Memoized only by the original repertoire object and immutable identity. Reads never advance RNG. */
import type { Player } from '../../model/types';
import { armAngle } from '../../league/tracking';
import { fastballOf,repertoire } from '../../league/pitches';
import type { PitcherIn } from '../../league/engine/types';
import { OBS_PITCHES } from './observation-model';
const cache=new WeakMap<Player,{mix:ReturnType<typeof repertoire>;fastball:string;value:NonNullable<PitcherIn['observation']>}>();
export function observationalRepertoire(p:Player):NonNullable<PitcherIn['observation']>{
 const mix=repertoire(p),fastball=fastballOf(p),old=cache.get(p);if(old?.mix===mix&&old.fastball===fastball)return old.value;
 const value={angle:armAngle(p)??35,mix:[[Math.max(0,OBS_PITCHES.indexOf(fastball)),Math.round(Math.max(0,1-mix.reduce((n,x)=>n+x.usage,0))*1000)],
 ...mix.map(x=>[OBS_PITCHES.indexOf(x.type),Math.round(x.usage*1000)])] as [number,number][]};
 cache.set(p,{mix,fastball,value});return value;
}
