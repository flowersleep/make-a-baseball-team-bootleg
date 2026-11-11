import { packBallPairs,readBallPairs } from '../content/data/observation-balls';
/** Season measurement book. Existing box scores stay byte-for-byte unchanged. Per-event BIP pairs are compact;
 * other readings are summed once per game, split by host club so a home-game license cannot expose road games.
 * Free terminal-count summaries are global and never require equipment. All count/pitch assignments are models. */
import type { ObservedTeam } from '../content/data/game-observer';
import type { GameOut } from './engine/types';
import type { SeasonLine } from './state';
import { observationRows } from '../content/data/game-observer';
import { packRows,unpackRows } from '../content/data/observation-codec';
export interface ObservationPark {
 /** Weight, then summed eight batter-model metrics. */
 b?:number[];
 /** Batters faced, estimated tempo sum, estimated arm-slot drift sum. */
 p?:number[];
 /** Latest model by repertoire code: active spin x10, axis degrees x10. */
 spin?:Record<string,number[]>;
 /** Individual actual engine EV x10 / LA pairs, one compact chunk per game. */
 ev?:string; against?:string;
 /** Chances, actual chance sum x1000, made, errors, modeled route/throw/pop sums. */
 f?:number[];
 field?:Record<string,number[]>;
 attack?:Record<string,number>;
 /** Actual extra-base opportunities and advances. */
 r?:number[];
 /** ISO date -> [estimated arm-slot drift x100, BF], no backfilled days. */
 form?:Record<string,number[]>;
}
export interface ObservationSeason {
 v:1;
 /** PA, AB, H, TB, HR, BB, HBP, K, SF, SH, outs, runs on the resolved PA. */
 bat?:Record<string,number[]>;pit?:Record<string,number[]>;
 /** repertoire code*12+terminal count -> PA, outs, runs on the resolved PA. */
 pitchCounts?:Record<string,number[]>;
 parks:Record<string,ObservationPark>;
}
const add=(into:number[]|undefined,values:readonly number[])=>{const row=into??values.map(()=>0);for(let i=0;i<values.length;i++)row[i]=(row[i]??0)+values[i]!;return row;};
const append=(old:string|undefined,rows:number[][])=>`${!old?'~':old.startsWith('~')?old:'~'+packBallPairs(observationBalls(old))}${packBallPairs(rows)}`;
export const observationBalls=(text:string|undefined)=>text?text.startsWith('~')?readBallPairs(text.slice(1)):text.split('.').flatMap(chunk=>unpackRows(chunk)):[];
/** Fixed numeric counters avoid allocating three temporary arrays for every plate appearance. */
const countInto=(rows:Record<string,number[]>,key:number,res:number,outs:number,runs:number)=>{
 const r=rows[key]??= [0,0,0,0,0,0,0,0,0,0,0,0];r[0]!++;
 if(res!==5&&res!==6&&res!==9&&res!==11)r[1]!++;
 if(res>=1&&res<=4){r[2]!++;r[3]!+=res;}
 if(res===4)r[4]!++;else if(res===5)r[5]!++;else if(res===6)r[6]!++;else if(res===7)r[7]!++;else if(res===9)r[8]!++;else if(res===11)r[9]!++;
 r[10]!+=outs;r[11]!+=runs;
};
export function recordObservations(out:GameOut,date:string,lines:Record<string,SeasonLine>|null):void {
 if(!out.observed||!lines)return;
 const host=out.home.teamId,dateCode=Number(date.replaceAll('-',''));
 const book=(id:string,teamId:string)=>{
  const line=lines[id]??= {teamId,days:0,lost:0,bat:null,pit:null};
  return line.observed??= {v:1,parks:{}};
 };
 const park=(b:ObservationSeason)=>b.parks[host]??= {};
 for(const side of ['home','away'] as const){
  const own=out[side],other=out[side==='home'?'away':'home'];
  const packet:ObservedTeam=out.observed[side];
  const raw=observationRows(packet);
  const bips:(number[][]|undefined)[]=[],against:(number[][]|undefined)[]=[],pWeights:number[]=[],models:number[][]=[];
  for(const r of raw.b)models[r[0]!]=r.slice(1);
  const batBooks=own.batting.map(b=>book(b.id,own.teamId)),pitBooks=other.pitching.map(p=>book(p.id,other.teamId));
  for(const row of raw.pa){
   const [bi,pi,code,advance,ev,la]=row,b=own.batting[bi!]!,p=other.pitching[pi!]!;
   if(!b||!p)throw Error('Observation box index is invalid');
   const res=code!%12,count=Math.floor(code!/12)%12,pitch=Math.floor(code!/144),outs=Math.floor(advance!/8),runs=advance!%8;
   const bb=batBooks[bi!]!,pb=pitBooks[pi!]!;
   const bats=bb.bat??= {},pits=pb.pit??= {},pc=pb.pitchCounts??= {};
   countInto(bats,count,res,outs,runs);countInto(pits,count,res,outs,runs);const cr=pc[pitch*12+count]??=[0,0,0];cr[0]!++;cr[1]!+=outs;cr[2]!+=runs;
   pWeights[pi!]=1+(pWeights[pi!]??0);
   if(ev!==undefined&&la!==undefined){
    const pair=[ev,la];(bips[bi!]??=[]).push(pair);(against[pi!]??=[]).push(pair);
   }
  }
  for(let bi=0;bi<models.length;bi++){const model=models[bi];if(!model)continue;const b=own.batting[bi]!,n=b.pa;if(n) {const row=park(batBooks[bi!]!);row.b=add(row.b,[n,...model.map(x=>x*n)]);const angle=String(Math.round(model[3]!/10));(row.attack??={})[angle]=(row.attack?.[angle]??0)+n;}}
  for(let i=0;i<bips.length;i++)if(bips[i]){const row=park(batBooks[i]!);row.ev=append(row.ev,bips[i]!);}
  for(let i=0;i<against.length;i++)if(against[i]){const row=park(pitBooks[i]!);row.against=append(row.against,against[i]!);}
  for(const [pi,tempo,drift,...spin] of raw.p){
   const p=other.pitching[pi!]!,n=pWeights[pi!]??0;if(!n)continue;
   const row=park(pitBooks[pi!]!);row.p=add(row.p,[n,tempo!*n,drift!*n]);
   (row.form??={})[date]=add(row.form?.[date],[drift!*n,n]);
   for(let i=0;i<spin.length;i+=3)(row.spin??={})[spin[i]!]=[spin[i+1]!,spin[i+2]!,dateCode];
  }
  for(const [bi,pos,n,prob,made,err] of raw.d){
   const b=own.batting[bi!]!,model=models[bi!]!,row=park(batBooks[bi!]!);
   row.f=add(row.f,[n!,prob!,made!,err!,model[5]!*n!,model[6]!*n!,model[7]!*n!]);
   (row.field??={})[pos!]=add(row.field?.[pos!],[n!,prob!,made!,err!]);
  }
  for(const [bi,n,extra] of raw.r){
   const b=own.batting[bi!]!,row=park(batBooks[bi!]!);row.r=add(row.r,[n!,extra!]);
  }
 }
}
/** Bounded structural validation; missing books in old saves are valid and never synthesized. */
export function validObservations(value:unknown):boolean {
 if(value===undefined)return true;
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const b=value as ObservationSeason;
 const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
 const array=(x:unknown,n:number)=>Array.isArray(x)&&x.length===n&&x.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<1e12);
 const rows=(x:unknown,n:number,limit:number)=>x===undefined||obj(x)&&Object.keys(x).length<=limit&&Object.entries(x).every(([k,r])=>/^(0|[1-9]\d*)$/.test(k)&&Number(k)<limit&&array(r,n));
 if(b.v!==1||!obj(b.parks)||Object.keys(b.parks).length>128||!rows(b.bat,12,12)||!rows(b.pit,12,12)||!rows(b.pitchCounts,3,204))return false;
 try{return Object.entries(b.parks).every(([id,x])=>{
  if(!id||['__proto__','constructor','prototype'].includes(id)||!obj(x))return false;
  const p=x as ObservationPark;
  if(p.b!==undefined&&!array(p.b,9)||p.p!==undefined&&!array(p.p,3)||p.f!==undefined&&!array(p.f,7)||p.r!==undefined&&!array(p.r,2)||!rows(p.spin,3,17)||!rows(p.field,4,10))return false;
  if(p.attack!==undefined&&(!obj(p.attack)||Object.keys(p.attack).length>41||!Object.entries(p.attack).every(([k,n])=>Number.isInteger(Number(k))&&Number(k)>=-10&&Number(k)<=30&&Number.isSafeInteger(n)&&n>=0)))return false;
  for(const encoded of [p.ev,p.against])if(encoded!==undefined&&(typeof encoded!=='string'||encoded.length>200000||!observationBalls(encoded).every(r=>r.length===2&&r[0]!>=0&&r[0]!<=4095&&r[1]!>=-90&&r[1]!<=165)))return false;
  return p.form===undefined||obj(p.form)&&Object.keys(p.form).length<=366&&Object.entries(p.form).every(([date,row])=>/^\d{4}-\d\d-\d\d$/.test(date)&&array(row,2));
 });}catch{return false;}
}
