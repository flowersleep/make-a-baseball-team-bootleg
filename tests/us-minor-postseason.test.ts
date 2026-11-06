import {beforeAll,it,expect} from 'vitest';
import {postseasonFixture} from '../scripts/us-postseason-fixture';
import {minorSchedule} from '../src/leagues/us/schedule';
import {dateSchedule,defaultUSCalendar} from '../src/leagues/us/calendar';
import {MINOR_LEVELS} from '../src/leagues/us/types';
import {createUSM1Postseason,autoSubmitUSMinorPostseasonRosters,nextUSMinorPostseasonGame,nextUSMinorPostseasonFixture,checkUSM1Postseason,US_M1_POSTSEASON_POLICY} from '../src/leagues/us/minor-postseason';
import {resolveUSMinorPlace} from '../src/leagues/us/minor-tiebreak';
let source:ReturnType<typeof postseasonFixture>;
beforeAll(()=>{
 source=postseasonFixture();const s=source.s,groups=['A','B'].map(l=>s.clubs.filter(c=>c.league===l).map(c=>c.id)),ranks=new Map(s.clubs.map((c,i)=>[c.id,i]));
 for(const level of MINOR_LEVELS){const games=dateSchedule(minorSchedule(groups,level,0),defaultUSCalendar(s.year,level)).map(g=>({...g,level}));s.schedule.push(...games);s.scores.push(...games.map(g=>({...g,hs:ranks.get(g.home)!<ranks.get(g.away)!?2:0,as:ranks.get(g.home)!<ranks.get(g.away)!?0:2,innings:9})));}
 s.next=s.schedule.length;
});
it('plays all five approved M1-C levels through source-engine champions with independent JSON resumes',()=>{
 const s=source.s,before=JSON.stringify(s),champions=[];
 for(const level of MINOR_LEVELS){
  const p=createUSM1Postseason(s,level);expect(p.policy).toEqual(US_M1_POSTSEASON_POLICY);expect(p.series[0]!.high===p.seeds.A[0]||p.series[0]!.low===p.seeds.A[0]).toBe(true);expect([p.series[0]!.high,p.series[0]!.low]).toContain(p.seeds.B[1]);
  const dates=p.series[0]!.dates;autoSubmitUSMinorPostseasonRosters(p,s);nextUSMinorPostseasonGame(p,s,0.5);
  const copy=JSON.parse(JSON.stringify(p));
  while(!p.champion){autoSubmitUSMinorPostseasonRosters(p,s);autoSubmitUSMinorPostseasonRosters(copy,s);expect(nextUSMinorPostseasonGame(p,s,0.5)).toEqual(nextUSMinorPostseasonGame(copy,s,0.5));}
  expect(p).toEqual(copy);expect(checkUSM1Postseason(p,s)).toBe(true);expect(p.series).toHaveLength(3);expect(p.scores.length).toBeGreaterThanOrEqual(6);expect(p.scores.length).toBeLessThanOrEqual(9);expect(nextUSMinorPostseasonFixture(p)).toBeNull();
  for(const match of p.series)expect(p.scores.filter(g=>match.gameIds.includes(g.id)).every(g=>g.home===match.high)).toBe(true);
  expect(Date.parse(p.series[2]!.dates[0]!)-Date.parse(dates[2]!)).toBe(2*86400000);champions.push(p.champion);
 }
 expect(champions).toHaveLength(5);expect(JSON.stringify(s)).toBe(before);
},60000);
it('rejects incomplete regular results, invented variants and unavailable roster actions',()=>{
 const s=structuredClone(source.s);s.scores=s.scores.filter(g=>g.level!=='Rookie');expect(()=>createUSM1Postseason(s,'Rookie')).toThrow('US_RULE:calendar');
 const p=createUSM1Postseason(source.s,'AAA'),before=JSON.stringify(p);expect(()=>nextUSMinorPostseasonGame(p,source.s,0.5)).toThrow('US_RULE:roster');expect(JSON.stringify(p)).toBe(before);
 p.rotation[source.s.clubs[0]!.id]=-1;expect(checkUSM1Postseason(p,source.s)).toBe(false);
});
it('persists a reproducible last-resort draw while keeping missing data unresolved',()=>{
 const s=source.s,ids=s.clubs.slice(0,2).map(c=>c.id),scores=[{id:'a',date:'2026-07-01',level:'AAA' as const,home:ids[0]!,away:ids[1]!,hs:1,as:0,innings:9},{id:'b',date:'2026-07-02',level:'AAA' as const,home:ids[1]!,away:ids[0]!,hs:1,as:0,innings:9}],policy={recent:'last20' as const,exhausted:'draw' as const};
 const d=resolveUSMinorPlace(ids,scores,'AAA','tie',policy);expect(d.status).toBe('resolved');if(d.status==='resolved')expect(d.draw).toBeDefined();expect(resolveUSMinorPlace([...ids].reverse(),scores,'AAA','tie',policy)).toMatchObject(d);
 expect(resolveUSMinorPlace(ids,[],'AAA','tie',policy)).toMatchObject({status:'unresolved',reason:'missingGames'});
});
