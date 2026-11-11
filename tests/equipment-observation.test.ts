import { describe,expect,it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { rng } from '../src/draftroom';
import { simulateGame } from '../src/league/engine/game';
import type { FieldPos,GameIn,PlayEvent,TeamIn } from '../src/league/engine/types';
import { terminalModel,terminalModelFor } from '../src/content/data/observation-model';
import { decodePa } from '../src/content/data/game-observer';
import { packRows,unpackRows } from '../src/content/data/observation-codec';
const positions:FieldPos[]=['CF','SS','2B','1B','3B','LF','RF','DH','C'];
const team=(id:string):TeamIn=>({teamId:id,lineup:positions.map((pos,i)=>({id:`${id}-b${i}`,bats:'R',contact:50,power:50,eye:50,speed:50,defense:50,pos})),
 starter:{id:`${id}-sp`,throws:'R',stuff:50,command:50,breaking:50,stamina:50,pitchLimit:90},
 bullpen:(['CL','SU','HL','HL','LO','MU','MU','LR'] as const).map((role,i)=>({id:`${id}-p${i}`,throws:'R',stuff:50,command:50,breaking:50,stamina:40,pitchLimit:30,role}))});
const play=(seed:string,observe:boolean,log?:PlayEvent[],counts?:number[],options:Partial<GameIn>={})=>{
 const ballRng=rng(`balls:${seed}`),gameRng=rng(seed);
 const g:GameIn={gameId:seed,home:team('home'),away:team('away'),maxInnings:11,park:1,balls:()=>{if(counts)counts[1]!++;return ballRng();},observe,...options};
 return simulateGame(g,()=>{if(counts)counts[0]!++;return gameRng();},log);
};
it('round-trips bounded signed matrices and rejects damaged encodings',()=>{
 const rows=[[],[0,-1,2147483647,-2147483648],[15,32,10000,-500]];expect(unpackRows(packRows(rows))).toEqual(rows);
 for(const s of ['', '!', 'a', '____', 'AQI'])expect(()=>unpackRows(s)).toThrow();
 expect(()=>unpackRows(packRows([[1,2,3]]),2)).toThrow();
});
it('recording changes neither results, existing records, traces nor RNG draws',()=>{
 for(let i=0;i<30;i++){
  const a:PlayEvent[]=[],b:PlayEvent[]=[],ca=[0,0],cb=[0,0],off=play(`observe-${i}`,false,a,ca),on=play(`observe-${i}`,true,b,cb);expect(cb).toEqual(ca);
  const {observed,...kept}=on;expect(observed).toBeDefined();expect(kept).toEqual(off);expect(a).toEqual(b);
  expect(play(`observe-${i}`,true)).toEqual(on);
  for(const side of ['home','away'] as const){const rows=decodePa(observed![side].pa);expect(rows).toHaveLength(on[side].batting.reduce((n,x)=>n+x.pa,0));}
 }
});
it('reports the optional packet size against the unmodified complete game',()=>{
 const rows=Array.from({length:30},(_,i)=>{const game=play(`size-${i}`,true),{observed,...old}=game,a=JSON.stringify(old),b=JSON.stringify(game);return {before:a.length,after:b.length,raw:(b.length-a.length)/a.length,gzip:(gzipSync(b).length-gzipSync(a).length)/gzipSync(a).length};});
 console.log(JSON.stringify({measurementSize:rows,medianRaw:rows.map(x=>x.raw).sort((a,b)=>a-b)[15]}));
 expect(Math.max(...rows.map(x=>x.raw))).toBeLessThanOrEqual(.05);
});

import { recordObservations,observationBalls,validObservations } from '../src/league/club-observations';
import type { SeasonLine } from '../src/league/state';
it('aggregates actual events, free counts and modeled metrics separately for every club',()=>{
 const out=play('aggregates',true),lines:Record<string,SeasonLine>={};recordObservations(out,'2030-04-01',lines);
 for(const side of [out.home,out.away]){
  for(const b of side.batting){const book=lines[b.id]?.observed;if(!book){expect(b.pa).toBe(0);continue;}
   expect(validObservations(book)).toBe(true);
   const rows=Object.values(book.bat??{}),sum=(i:number)=>rows.reduce((n,r)=>n+r[i]!,0);
   expect(sum(0)).toBe(b.pa);expect(sum(1)).toBe(b.ab);expect(sum(2)).toBe(b.h);expect(sum(4)).toBe(b.hr);expect(sum(9)).toBe(b.sh);
   const balls=observationBalls(book.parks[out.home.teamId]?.ev);expect(balls.length).toBe(b.bip?.n??0);
   expect(balls.reduce((n,r)=>n+r[0]!,0)).toBe(b.bip?.ev??0);
  }
  for(const p of side.pitching)expect(Object.values(lines[p.id]?.observed?.pit??{}).reduce((n,r)=>n+r[0]!,0)).toBe(p.bf);
 }
 const before=JSON.stringify(lines);recordObservations(play('old',false),'2030-04-02',lines);expect(JSON.stringify(lines)).toBe(before);
 const clone=JSON.parse(before);expect(Object.values(clone).every((line:any)=>validObservations(line.observed))).toBe(true);
 expect(validObservations({v:1,parks:{home:{ev:'bad!'}}})).toBe(false);
});

it('folded terminal hashing exactly matches the original namespace including Unicode ids',()=>{
 for(const gameId of ['a','관측-試合','emoji⚾'])for(const id of ['b','타자','🧢']){
  const model=terminalModelFor(gameId),b={...team('x').lineup[0]!,id},p={...team('x').starter,observation:{angle:30,mix:[[0,600],[1,200],[3,200]] as [number,number][]}};
  for(let n=1;n<12;n++)for(let result=0;result<12;result++)expect(model(b,p,n,result)).toEqual(terminalModel(gameId,b,p,n,result));
 }
});
it('keeps full repertoire, short games and substitutions within the per-game record budget',()=>{
 const detailed=(id:string,dh:boolean):TeamIn=>{const t=team(id);for(const [i,p] of [t.starter,...t.bullpen].entries())p.observation={angle:20+i*7,mix:[[0,450],[1,200],[3,200],[4,150]]};
  if(!dh){t.pitcherBatters=Object.fromEntries([t.starter,...t.bullpen].map(p=>[p.id,{...t.lineup[0]!,id:p.id,pos:'P',contact:25,power:25}]));t.lineup[7]=t.pitcherBatters[t.starter.id]!;}
  t.bench=t.lineup.slice(0,5).map((b,i)=>({...b,id:`${id}-reserve-${i}`,speed:75,contact:65,defenseAt:{CF:70,SS:65,C:60}}));return t;};
 const records=[];
 for(let i=0;i<40;i++){
  const options:Partial<GameIn>={home:detailed('home',i%2===0),away:detailed('away',i%2===0),...(i%3===0?{stopAfter:{inning:5,top:false}}:{}),...(i%3===1?{regulationInnings:7}:{}),rules:{maxInnings:12,designatedHitter:i%2===0}};
  const a=[0,0],b=[0,0],off=play(`varied-${i}`,false,undefined,a,options),on=play(`varied-${i}`,true,undefined,b,options),{observed,...kept}=on;
  expect(kept).toEqual(off);expect(b).toEqual(a);
  const before=JSON.stringify(off).length,after=JSON.stringify(on).length;records.push({i,before,after,growth:after/before-1});
  expect(JSON.parse(JSON.stringify(observed))).toEqual(observed);
 }
 console.log(JSON.stringify({variedObservationSize:records}));expect(Math.max(...records.map(x=>x.growth))).toBeLessThanOrEqual(.05);
});
