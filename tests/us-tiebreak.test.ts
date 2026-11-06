import {it,expect} from 'vitest';
import {resolveUSPlace,qualifyUSLeague,type USTieContext} from '../src/leagues/us/tiebreak';
import {addCalendarDays,dateSchedule,defaultUSCalendar} from '../src/leagues/us/calendar';
import {majorSchedule} from '../src/leagues/us/schedule';
import type {USClub} from '../src/leagues/us/types';
import type {USScore} from '../src/leagues/us/season';
const clubs:USClub[]=[{id:'a',league:'A',division:'east'},{id:'b',league:'A',division:'central'},{id:'c',league:'A',division:'west'},{id:'d',league:'A',division:'west'},{id:'x',league:'A',division:'east'},{id:'y',league:'A',division:'central'},{id:'z',league:'B',division:'west'}];
function fixture(){
 const scores:USScore[]=[];
 const win=(winner:string,loser:string,date?:string)=>scores.push({id:'g'+scores.length,level:'MLB',date:date??addCalendarDays('2026-03-01',scores.length),home:winner,away:loser,hs:1,as:0,innings:9});
 const series=(a:string,b:string,w:number,l:number)=>{for(let n=0;n<w;n++)win(a,b);for(let n=0;n<l;n++)win(b,a)};
 const equalize=(ids:string[],target=20)=>{
  let cursor=0;
  const pad=(winner:string,loser:string)=>{let date:string;do{date=addCalendarDays('2026-01-01',cursor++);}while(scores.some(s=>s.date===date&&[s.home,s.away].some(id=>id===winner||id===loser)));win(winner,loser,date)};
  for(const id of ids){const won=scores.filter(g=>g.home===id).length,lost=scores.filter(g=>g.away===id).length;for(let n=won;n<target;n++)pad(id,'z');for(let n=lost;n<target;n++)pad('z',id);}
 };
 const context=():USTieContext=>({clubs,scores,secondHalfStart:'2026-07-17',drawSeed:'tie-test'});
 return {scores,win,series,equalize,context};
}
it('uses head-to-head first and intra-division percentage even for clubs in different divisions',()=>{
 const f=fixture();f.series('a','b',2,1);f.equalize(['a','b']);
 expect(resolveUSPlace(['b','a'],f.context())).toMatchObject({status:'resolved',winner:'a'});
 const g=fixture();g.series('a','b',1,1);g.series('a','x',1,2);g.series('b','y',1,3);g.equalize(['a','b']);
 const r=resolveUSPlace(['b','a'],g.context());expect(r).toMatchObject({status:'resolved',winner:'a'});expect(r.steps.at(-1)?.criterion).toBe('division');
});
it('uses league record only after head-to-head and division records are tied',()=>{
 const f=fixture();f.series('a','b',1,1);f.series('a','x',1,1);f.series('b','y',1,1);f.series('a','c',2,0);f.series('b','c',0,2);f.equalize(['a','b']);
 const r=resolveUSPlace(['b','a'],f.context());expect(r).toMatchObject({status:'resolved',winner:'a'});expect(r.steps.at(-1)?.criterion).toBe('league');
});
it('uses the supplied All-Star break and walks backward through first-half games',()=>{
 const f=fixture();f.series('a','b',1,1);f.series('a','x',1,1);f.series('b','y',1,1);
 f.win('c','a','2026-07-10');f.win('b','c','2026-07-11');f.win('a','c','2026-07-17');f.win('c','b','2026-07-18');f.equalize(['a','b']);
 const r=resolveUSPlace(['b','a'],f.context());expect(r).toMatchObject({status:'resolved',winner:'a'});expect(r.steps.at(-1)?.criterion).toBe('afterBreak');
 const g=fixture();g.series('a','b',1,1);g.series('a','x',1,1);g.series('b','y',1,1);
 g.win('c','a','2026-06-20');g.win('b','c','2026-06-21');g.win('a','c','2026-07-10');g.win('c','b','2026-07-11');
 for(const id of ['a','b']){g.win(id,'c',id==='a'?'2026-08-01':'2026-08-03');g.win('c',id,id==='a'?'2026-08-02':'2026-08-04');}g.equalize(['a','b']);
 const back=resolveUSPlace(['b','a'],g.context());expect(back).toMatchObject({status:'resolved',winner:'a'});expect(back.steps.at(-1)).toMatchObject({criterion:'precedingGames',extraGames:1});
});
it('awards a three-club tie to a club that won both series despite lower combined percentage',()=>{
 const f=fixture();f.series('a','b',2,1);f.series('a','c',4,3);f.series('b','c',6,0);f.equalize(['a','b','c']);
 const r=resolveUSPlace(['b','c','a'],f.context());expect(r).toMatchObject({status:'resolved',winner:'a'});expect(r.steps.at(-1)?.criterion).toBe('allSeries');
 const records=r.steps.at(-1)!.records;expect(records.b!.wins/records.b!.games).toBeGreaterThan(records.a!.wins/records.a!.games);
});
it('restarts the two-club procedure when three-club division records eliminate one club',()=>{
 const f=fixture();f.win('a','b');f.win('b','c');f.win('c','a');f.series('a','x',2,2);f.series('b','y',1,1);f.series('c','d',0,2);f.equalize(['a','b','c']);
 const r=resolveUSPlace(['c','b','a'],f.context());expect(r).toMatchObject({status:'resolved',winner:'a'});
 expect(r.steps.some(s=>s.criterion==='division'&&s.remaining.length===2)).toBe(true);expect(r.steps.at(-1)?.criterion).toBe('headToHead');
});
it('reduces a four-club combined tie to the head-to-head series between its two leaders',()=>{
 const f=fixture();f.series('a','b',2,0);f.series('a','c',0,2);f.series('a','d',2,0);f.series('b','c',2,0);f.series('b','d',2,0);f.series('c','d',1,1);f.equalize(['a','b','c','d']);
 const r=resolveUSPlace(['d','c','b','a'],f.context());expect(r).toMatchObject({status:'resolved',winner:'a'});expect(r.steps.at(-1)?.candidates).toHaveLength(2);
});
it('refuses missing records instead of substituting a draw',()=>{
 const f=fixture();for(const id of ['a','b','c','d','x'])f.series(id,'z',1,1);
 expect(resolveUSPlace(['a','b','c','d','x'],f.context())).toMatchObject({status:'unresolved',reason:'missingGames'});
 expect(resolveUSPlace(['a','b'],f.context())).toMatchObject({status:'unresolved',reason:'missingGames'});
});
it('applies the approved five-club extension and serializes a stable final draw',()=>{
 const ids=['a','b','c','d','x'],full:USClub[]=ids.map(id=>({id,league:'A',division:'east'})),scores:USScore[]=[];
 for(const home of ids)for(const away of ids)if(home!==away)scores.push({id:'d'+scores.length,level:'MLB',date:addCalendarDays('2026-08-01',scores.length),home,away,hs:1,as:0,innings:9});
 const context:USTieContext={clubs:full,scores,secondHalfStart:'2026-07-17',drawSeed:'saved-draw'};
 const r=resolveUSPlace(ids,context);expect(r.status).toBe('resolved');if(r.status!=='resolved')return;
 expect(r.draw).toBeDefined();expect(r.draw!.candidates).toEqual(ids);expect(r.steps.at(-1)?.criterion).toBe('draw');
 const saved=JSON.parse(JSON.stringify(r));expect(resolveUSPlace([...ids].reverse(),JSON.parse(JSON.stringify(context)))).toMatchObject({winner:saved.winner,draw:saved.draw});
 const outcomes=new Set(Array.from({length:30},(_,n)=>{const t=resolveUSPlace(ids,{...context,drawSeed:'varied-'+n});return t.status==='resolved'?t.winner:''}));expect(outcomes.size).toBeGreaterThan(1);
});
it('excludes tied opponents from the added first-half games in a multi-club tie',()=>{
 const f=fixture();f.win('a','b','2026-07-10');f.win('b','c','2026-07-11');f.win('c','a','2026-07-12');
 for(const [id,other] of [['a','x'],['b','y'],['c','d']] as const){
  f.win(id==='c'?other:id,id==='c'?id:other,'2026-06-01');f.win(id==='c'?id:other,id==='c'?other:id,'2026-06-02');
  f.win(id,other,'2026-08-01');f.win(other,id,'2026-08-02');
 }
 f.equalize(['a','b','c']);
 const r=resolveUSPlace(['a','b','c'],f.context());expect(r).toMatchObject({status:'resolved',winner:'c'});expect(r.steps.at(-1)).toMatchObject({criterion:'precedingGames',extraGames:1});
});
it('resolves division winners separately and seeds them ahead of better-record wild cards',()=>{
 const full:USClub[]=(['A','B'] as const).flatMap(league=>(['east','central','west'] as const).flatMap((division,d)=>Array.from({length:d===0?6:5},(_,n)=>({id:`${league}${division}${n}`,league,division}))));
 const ranks=new Map(full.map((c,i)=>[c.id,i]));
 const scores=dateSchedule(majorSchedule(full,0),defaultUSCalendar(2026,'MLB')).map(g=>({...g,level:'MLB' as const,hs:ranks.get(g.home)!<ranks.get(g.away)!?1:0,as:ranks.get(g.home)!<ranks.get(g.away)!?0:1,innings:9}));
 const r=qualifyUSLeague('A',{clubs:full,scores,secondHalfStart:'2026-07-17',drawSeed:'qualify'});
 expect(r).toMatchObject({status:'resolved',seeds:['Aeast0','Acentral0','Awest0','Aeast1','Aeast2','Aeast3']});
 const reversed=qualifyUSLeague('A',{clubs:[...full].reverse(),scores:[...scores].reverse(),secondHalfStart:'2026-07-17',drawSeed:'qualify'});
 if(r.status!=='resolved'||reversed.status!=='resolved')throw Error('qualification failed');expect(reversed.seeds).toEqual(r.seeds);
 expect(()=>qualifyUSLeague('A',{clubs:full,scores:scores.slice(1),secondHalfStart:'2026-07-17',drawSeed:'qualify'})).toThrow();
});
it('rejects contradictory results and unordered same-day fixtures before resolving a berth',()=>{
 const f=fixture();f.win('a','b');f.scores.push({...f.scores[0]!,id:'other'});
 expect(()=>resolveUSPlace(['a','b'],f.context())).toThrow();
 f.scores.pop();f.scores[0]!.as=1;expect(()=>resolveUSPlace(['a','b'],f.context())).toThrow();
});
it('uses explicit doubleheader numbers for historical games and accepts neither a missing nor a repeated number',()=>{
 const f=fixture();f.win('a','b');f.win('a','b');
 f.scores[0]!.gameNumber=1;f.scores[1]!.gameNumber=2;f.scores[1]!.date=f.scores[0]!.date;
 expect(resolveUSPlace(['a','b'],f.context())).toMatchObject({status:'resolved',winner:'a'});
 f.scores.reverse();expect(resolveUSPlace(['a','b'],f.context())).toMatchObject({status:'resolved',winner:'a'});
 f.scores[0]!.gameNumber=1;expect(()=>resolveUSPlace(['a','b'],f.context())).toThrow();
});
