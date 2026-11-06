import {beforeAll,it,expect} from 'vitest';
import {postseasonFixture} from '../scripts/us-postseason-fixture';
import {historicalUSSchedule} from '../src/leagues/us/historical-calendar';
import {historicalMinorLeagues} from '../src/leagues/us/historical-affiliates';
import {createUSHistoricalMinorPostseason,refreshUSHistoricalMinorPostseason,nextHistoricalMinorFixture,autoSubmitUSHistoricalMinorPostseasonRosters,nextUSHistoricalMinorPostseasonGame,checkUSHistoricalMinorPostseason,readyHistoricalMinorLeagues} from '../src/leagues/us/historical-minor-postseason';
let source:ReturnType<typeof postseasonFixture>;
beforeAll(()=>{
 source=postseasonFixture(30);const s=source.s,ranks=new Map(s.clubs.map((c,i)=>[c.id,i])),minor=historicalUSSchedule(s.year).filter(g=>g.level!=='MLB');
 s.schedule.push(...minor);s.scores.push(...minor.map(g=>({...g,hs:ranks.get(g.home)!<ranks.get(g.away)!?2:0,as:ranks.get(g.home)!<ranks.get(g.away)!?0:2,innings:g.regulationInnings??9})));s.next=s.schedule.length;
});
it('starts each league as its own regular fixtures finish, without waiting for majors',()=>{
 const s=structuredClone(source.s);s.scores=s.scores.filter(g=>g.date<='2026-07-23');const p=createUSHistoricalMinorPostseason(s,{exhausted:'draw'});
 expect(readyHistoricalMinorLeagues(s).sort()).toEqual([121,124]);expect(refreshUSHistoricalMinorPostseason(p,s).created.sort()).toEqual([121,124]);
 expect(nextHistoricalMinorFixture(p)?.date).toBe('2026-07-25');expect(p.completed).toBe(false);expect(checkUSHistoricalMinorPostseason(p,s)).toBe(true);
});
it('qualifies all actual 13 leagues and completes source-engine titles plus the AAA national game',()=>{
 const s=source.s,before=JSON.stringify(s),p=createUSHistoricalMinorPostseason(s,{exhausted:'draw'}),started=refreshUSHistoricalMinorPostseason(p,s);
 expect(started.unresolved).toEqual([]);expect(started.created).toHaveLength(13);
 for(const q of Object.values(p.leagues)){
  if(q.kind==='complex'){expect(q.seeds).toHaveLength(4);expect(q.series.every(v=>v.winsNeeded===1)).toBe(true);}
  else if(q.kind==='northwest')expect(q.series[0]!.winsNeeded).toBe(3);
  else if(q.kind==='tripleA')expect(q.series[0]!.homeOrder).toEqual(['high','high','high']);
  else expect(q.series).toHaveLength(2);
 }
 autoSubmitUSHistoricalMinorPostseasonRosters(p,s);nextUSHistoricalMinorPostseasonGame(p,s,0.5);
 const copy=JSON.parse(JSON.stringify(p));let automaticTrace=false;
 while(!p.completed){
  autoSubmitUSHistoricalMinorPostseasonRosters(p,s);autoSubmitUSHistoricalMinorPostseasonRosters(copy,s);
  const result=nextUSHistoricalMinorPostseasonGame(p,s,0.5,!automaticTrace)!;
  expect(result).toEqual(nextUSHistoricalMinorPostseasonGame(copy,s,0.5,!automaticTrace));
  if(result.box.innings>9&&!automaticTrace){
   const placements=result.log.flatMap(e=>[...(e.trace?.before??[]),...(e.trace?.after??[]),...(e.trace?.play?[e.trace.play]:[])]).filter(t=>t.kind==='placedRunner');
   expect(placements.length).toBeGreaterThan(0);expect(placements.every(t=>t.inning>=10&&!t.before.bases[1]&&!!t.after.bases[1])).toBe(true);automaticTrace=true;
  }
 }
 expect(automaticTrace).toBe(true);
 expect(p).toEqual(copy);expect(checkUSHistoricalMinorPostseason(p,s)).toBe(true);expect(nextHistoricalMinorFixture(p)).toBeNull();expect(JSON.stringify(s)).toBe(before);
 expect(Object.values(p.leagues).every(q=>q.champion)).toBe(true);expect(p.national?.winner).toBeTruthy();expect(p.national?.dates).toEqual(['2026-09-26']);
 expect(p.scores.length).toBeGreaterThanOrEqual(64);expect(p.scores.length).toBeLessThanOrEqual(94);
 const corrupt=structuredClone(p);corrupt.scores[0]!.home='missing';expect(checkUSHistoricalMinorPostseason(corrupt,s)).toBe(false);
 const badRotation=structuredClone(p);badRotation.rotation['missing:AAA']=0;expect(checkUSHistoricalMinorPostseason(badRotation,s)).toBe(false);
},60000);
it('uses first-half winners and a distinct second-half qualifier in split seasons',()=>{
 const p=createUSHistoricalMinorPostseason(source.s,{exhausted:'draw'});refreshUSHistoricalMinorPostseason(p,source.s);
 for(const q of Object.values(p.leagues))if(q.kind!=='complex')for(const pair of Object.values(q.qualifiers))expect(new Set(pair).size).toBe(2);
 expect(Object.keys(p.leagues)).toHaveLength(historicalMinorLeagues().length);
});
it('can report exhausted ties in strict official-only mode without invoking the approved game fallback',()=>{
 const p=createUSHistoricalMinorPostseason(source.s,{exhausted:'unresolved'}),result=refreshUSHistoricalMinorPostseason(p,source.s);
 expect(result.unresolved.length).toBeGreaterThan(0);
 expect(result.unresolved.every(v=>v.decision.status==='unresolved'&&v.decision.reason==='exhausted')).toBe(true);
 expect(result.unresolved.every(v=>!p.leagues[v.league])).toBe(true);
});
