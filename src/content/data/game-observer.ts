/** Compact, observational game packet. Indices refer to the finished box score, including substitutions.
 * pa: batter, opposite pitcher, encoded result/count/pitch, outs*8+runs, optional EV x10 and LA.
 * b/p are estimated tool snapshots, d actual chance/out/error, r actual extra-base opportunities/successes.
 * The packet is independent of equipment ownership: buying hardware exposes already recorded data. */
import type { BatterIn, PitcherIn, TeamBox, Split } from '../../league/engine/types';
import type { BattedBall } from '../../league/battedball';
import { packRows,unpackRows } from './observation-codec';
import { packBits,unpackBits } from './observation-bits';
import { batterModel,pitcherModel,spinModel,terminalModelFor } from './observation-model';
export const OBS_POS=['P','C','1B','2B','3B','SS','LF','CF','RF','DH'] as const;
export interface ObservedTeam { pa:string; b:string; p:string; d?:string; r?:string }
export interface ObservedGame { v:1; home:ObservedTeam; away:ObservedTeam }
interface RawPa { b:string;p:string;row:number[] }
export class MatchObserver {
 private pa:RawPa[]=[];
 private bat=new Map<string,number[]>();
 private pit=new Map<string,number[]>();
 private field=new Map<string,number[]>();
 private running=new Map<string,number[]>();
 private terminal:ReturnType<typeof terminalModelFor>;
 constructor(gameId:string){this.terminal=terminalModelFor(gameId);}
 batter(b:BatterIn){if(!this.bat.has(b.id))this.bat.set(b.id,batterModel(b));}
 appearance(b:BatterIn,p:PitcherIn,pa:number,d:Split,outs:number,runs:number,ball?:BattedBall,dp=false,error=false) {
  this.batter(b);
  if(!this.pit.has(p.id)) {
   const mix=p.observation?.mix??[[0,1000]];
   this.pit.set(p.id,[...pitcherModel(p),...mix.flatMap(([type])=>[type!,...spinModel(p,type!)])]);
  }
  const result=d.hr?4:d.h?d.tb===3?3:d.tb===2?2:1:d.bb?5:d.hbp?6:d.k?7:dp?8:d.sf?9:error?10:!d.ab?11:0;
  const model=this.terminal(b,p,pa,result),code=result+12*(model.count+12*model.pitch);
  this.pa.push({b:b.id,p:p.id,row:[code,outs*8+runs,...ball?[Math.round(ball.ev*10),ball.la]:[]]});
 }
 defense(b:BatterIn,chance:number,made:boolean,error:boolean){this.batter(b);const key=`${b.id}\0${b.pos}`,row=this.field.get(key)??[0,0,0,0];row[0]!++;row[1]!+=Math.round(chance*1000);row[2]!+=+made;row[3]!+=+error;this.field.set(key,row);}
 run(id:string,extra:boolean){const r=this.running.get(id)??[0,0];r[0]!++;r[1]!+=+extra;this.running.set(id,r);}
 finish(own:TeamBox,other:TeamBox):ObservedTeam {
  const bats=new Map(own.batting.map((b,i)=>[b.id,i])),op=new Map(other.pitching.map((p,i)=>[p.id,i]));
  const at=(m:Map<string,number>,id:string)=>{const i=m.get(id);if(i===undefined)throw Error('Observation player missing from box');return i;};
  const rows:RawObservation={pa:this.pa.map(x=>[at(bats,x.b),at(op,x.p),...x.row]),
    b:[...this.bat].map(([id,r])=>[at(bats,id),...r.map((n,i)=>[0,2,3,5,6].includes(i)?Math.round(n/10)*10:n)]),
    p:[...this.pit].map(([id,row])=>[at(op,id),...row]),
    d:[...this.field].map(([key,row])=>{const [id,pos]=key.split('\0');return [at(bats,id!),OBS_POS.indexOf(pos as typeof OBS_POS[number]),...row];}),r:[...this.running].map(([id,row])=>[at(bats,id),...row])};
  // Most games immediately feed season sums and are never serialized as a full engine packet.
  // Keep encoding lazy: serialized observations still have the identical, versioned JSON shape.
  const packet={} as ObservedTeam;
  const codecs:Record<keyof RawObservation,()=>string>={
    pa:()=>packBits(rows.pa.map(r=>r.length>4?[...r.slice(0,5),r[5]!+90]:r),[6,5,12,5],[12,8]),
    b:()=>packBits(rows.b.map(r=>[r[0]!,r[1]!/10-90,r[2]!-170,r[3]!/10-20,r[4]!/10+10,r[5]!-360,r[6]!/10-70,r[7]!/10-95,r[8]!-170]),[6,6,7,7,6,8,5,6,7]),
    p:()=>packRows(rows.p),d:()=>packBits(rows.d,[6,4,10,20,10,10]),r:()=>packBits(rows.r,[6,10,10])};
  for(const key of ['pa','b','p','d','r'] as const)if(rows[key].length||['pa','b','p'].includes(key)){
    let value:string|undefined;Object.defineProperty(packet,key,{enumerable:true,get:()=>value??=codecs[key]()});
  }
  rawPackets.set(packet,rows);return packet;
 }
}

export const decodePa=(s:string)=>unpackBits(s,[6,5,12,5],[12,8]).map(r=>r.length>4?[...r.slice(0,5),r[5]!-90]:r);
export const decodeBats=(s:string)=>unpackBits(s,[6,6,7,7,6,8,5,6,7]).map(r=>[r[0]!, (r[1]!+90)*10,r[2]!+170,(r[3]!+20)*10,(r[4]!-10)*10,r[5]!+360,(r[6]!+70)*10,(r[7]!+95)*10,r[8]!+170]);
export const decodeDefense=(s:string)=>unpackBits(s,[6,4,10,20,10,10]);
export const decodeRunning=(s:string)=>unpackBits(s,[6,10,10]);

interface RawObservation {pa:number[][];b:number[][];p:number[][];d:number[][];r:number[][]}
const rawPackets=new WeakMap<ObservedTeam,RawObservation>();
export function observationRows(packet:ObservedTeam):RawObservation {
 const cached=rawPackets.get(packet);if(cached)return cached;
 const rows={pa:decodePa(packet.pa),b:decodeBats(packet.b),p:unpackRows(packet.p),d:packet.d?decodeDefense(packet.d):[],r:packet.r?decodeRunning(packet.r):[]};
 rawPackets.set(packet,rows);return rows;
}
