import { isForeign } from '../../league/players';
/** Memoized only by the original repertoire object and immutable identity. Reads never advance RNG. */
import type { Player } from '../../model/types';
import { armAngle } from '../../league/tracking';
import { fastballOf,repertoire } from '../../league/pitches';
import type { PitcherIn } from '../../league/engine/types';
import { OBS_PITCHES } from './observation-model';
const cache=new WeakMap<Player,{id:string;archetype:string;foreign:boolean;custom?:string;hasBreaking:boolean;mix:ReturnType<typeof repertoire>;fastball:string;value:NonNullable<PitcherIn['observation']>}>();
export function observationalRepertoire(p:Player):NonNullable<PitcherIn['observation']>{
 const mix=repertoire(p),old=cache.get(p),foreign=isForeign(p),custom=p.custom?.fastball,hasBreaking=p.hidden.current.breaking!=null;
 if(old?.mix===mix&&old.id===p.id&&old.archetype===p.archetype&&old.foreign===foreign&&old.custom===custom&&old.hasBreaking===hasBreaking)return old.value;
 const fastball=fastballOf(p);
 const value={angle:armAngle(p)??35,mix:[[Math.max(0,OBS_PITCHES.indexOf(fastball)),Math.round(Math.max(0,1-mix.reduce((n,x)=>n+x.usage,0))*1000)],
 ...mix.map(x=>[OBS_PITCHES.indexOf(x.type),Math.round(x.usage*1000)])] as [number,number][]};
 cache.set(p,{id:p.id,archetype:p.archetype,foreign,custom,hasBreaking,mix,fastball,value});return value;
}
