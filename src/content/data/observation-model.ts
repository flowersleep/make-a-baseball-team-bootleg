/** C2b model outputs, never inputs to the match. Units and coefficients are game assumptions.
 * A stable identity offset uses a new hash namespace; no simulation/replay stream is consumed. */
import { hashUnit } from '../../draftroom';
import type { BatterIn, PitcherIn } from '../../league/engine/types';
export const OBS_PITCHES = ['4SFB','SL','SW','CB','CH','FRK','CUT','2SFB','SNK','CIR','SPL','SLV','KN','SCR','PLM','SH','KC'] as const;
export const OBS_RESULTS = ['OUT','1B','2B','3B','HR','BB','HBP','K','DP','SF','E','SH'] as const;
const clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x));
const identities=new Map<string,number>();
const identity=(id:string)=>{const old=identities.get(id);if(old!==undefined)return old;const value=hashUnit(`club-content:measurement-model:${id}`)-.5;if(identities.size>=100000)identities.clear();identities.set(id,value);return value;};
/** Bat speed km/h x10, swing length m x100, squared-up percent x10, attack angle x10,
 * home-to-first seconds x100, route efficiency percent x10, throw km/h x10, pop seconds x100. */
const bats=new Map<string,{inputs:number[];value:number[]}>();
export function batterModel(b:BatterIn):number[] {
 const old=bats.get(b.id),v=old?.inputs;
 if(v&&v[0]===b.contact&&v[1]===b.power&&v[2]===b.speed&&v[3]===b.defense&&v[4]===b.range&&v[5]===b.arm&&v[6]===b.lift)return old!.value;
 const n=identity(b.id),range=b.range??b.defense,arm=b.arm??b.defense;
 const value=[Math.round(clamp(100+(b.power-20)*.5+n*4,90,145)*10),Math.round(clamp(2.1+(b.power-b.contact)*.006+n*.15,1.7,2.8)*100),
  Math.round(clamp(55+(b.contact-50)*.6+n*8,20,90)*10),Math.round(clamp(10+(b.lift??0)*3+(b.power-50)*.08+n*3,-10,30)*10),
  Math.round(clamp(4.6-(b.speed-20)*.012+n*.12,3.6,4.9)*100),Math.round(clamp(80+(range-20)*.25+n*3,70,99)*10),
  Math.round(clamp(105+(arm-20)*.65+n*4,95,155)*10),Math.round(clamp(2.22-(arm-20)*.005+n*.05,1.7,2.4)*100)];
 if(bats.size>100000)bats.clear();bats.set(b.id,{inputs:[b.contact,b.power,b.speed,b.defense,b.range,b.arm,b.lift] as number[],value});return value;
}
/** Estimated tempo seconds x10 and arm-slot drift degrees x100 from today's (fatigue-adjusted) tools. */
export function pitcherModel(p:PitcherIn):number[] {
 const n=identity(p.id);
 return [Math.round(clamp(19+(50-p.command)*.035+n*4,13,25)*10),Math.round(clamp((50-p.command)*.035+(50-p.stamina)*.02+n*.4,-3,3)*100)];
}
/** Active spin percent x10 and modeled spin axis degrees x10; not an observed physical pitch. */
const spins=new Map<string,{breaking:number;angle:number;value:number[]}>();
export function spinModel(p:PitcherIn,type:number):number[] {
 const key=`${p.id}:${type}`,angle=p.observation?.angle??35,old=spins.get(key);if(old?.breaking===p.breaking&&old.angle===angle)return old.value;
 const n=identity(`${p.id}:${type}`),breaking=[1,2,3,11,16].includes(type),off=[4,5,9,10,12,13,14].includes(type);
 const value=[Math.round(clamp((breaking?68:off?78:90)+(p.breaking-50)*.12+n*8,40,99)*10),
  Math.round(((angle+(breaking?180:off?40:0)+n*12+360)%360)*10)];
 if(spins.size>100000)spins.clear();spins.set(key,{breaking:p.breaking,angle,value});return value;
}
/** Exact FNV/Murmur result as hashUnit(fullKey), with the repeated per-game prefix folded once. */
const fold=(h:number,text:string)=>{for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);return h;};
const finish=(h:number)=>{h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;return (h>>>0)/4294967296;};
const pitchMixes=new WeakMap<[number,number][],{mix:[number,number][];total:number}>();
const fastballMix:[number,number][]=[[0,1000]];
function terminalFromUnit(u:number,p:PitcherIn,result:number):{count:number;pitch:number}{
 const v=(u*101)%1,balls=result===5?3:Math.floor(u*4),strikes=result===7?2:Math.floor(v*3);
 const source=p.observation?.mix??fastballMix;
 let cached=pitchMixes.get(source);if(!cached){cached={mix:source,total:source.reduce((s,x)=>s+x[1],0)||1};pitchMixes.set(source,cached);}
 let pick=((u*7919)%1)*cached.total,pitch=source[0]?.[0]??0;
 for(let i=0;i<source.length;i++){const row=source[i]!;pick-=row[1];pitch=row[0];if(pick<0)break;}
 return {count:balls*3+strikes,pitch};
}
export function terminalModel(gameId:string,b:BatterIn,p:PitcherIn,pa:number,result:number){
 return terminalFromUnit(hashUnit(`club-content:terminal-count:${gameId}:${b.id}:${pa}`),p,result);
}
export function terminalModelFor(gameId:string){
 const base=fold(2166136261,`club-content:terminal-count:${gameId}:`),prefixes=new Map<string,number>();
 return (b:BatterIn,p:PitcherIn,pa:number,result:number)=>{
  let prefix=prefixes.get(b.id);if(prefix===undefined){prefix=fold(base,`${b.id}:`);prefixes.set(b.id,prefix);}
  return terminalFromUnit(finish(fold(prefix,String(pa))),p,result);
 };
}
