import {beforeAll,it,expect} from 'vitest';
import {postseasonFixture} from '../scripts/us-postseason-fixture';
import {createUSMajorPostseason,autoSubmitUSPostseasonRosters,nextUSMajorPostseasonGame,nextUSPostseasonFixture,submitUSPostseasonRoster,checkUSMajorPostseason,type USMajorPostseason} from '../src/leagues/us/postseason-flow';
import {majorPostseasonCalendar2026} from '../src/leagues/us/postseason-calendar';
let source:ReturnType<typeof postseasonFixture>;
beforeAll(()=>{source=postseasonFixture();});
it('requires real eligibility evidence and an explicit calendar when the season ends too late',()=>{
 const {s,eligibility}=source;
 expect(()=>createUSMajorPostseason(s,{...eligibility,cutoff:'2026-09-01'})).toThrow();
 const e=structuredClone(eligibility);delete e.clubs[s.qualification!.leagues[0].seeds[0]!];expect(()=>createUSMajorPostseason(s,e)).toThrow();
 const c=majorPostseasonCalendar2026(2026);c.ds.A[0]='2026-10-01';expect(()=>createUSMajorPostseason(s,eligibility,c)).toThrow();
 const late=structuredClone(s);late.scores.at(-1)!.date='2026-09-29';expect(()=>createUSMajorPostseason(late,eligibility)).toThrow();
 expect(majorPostseasonCalendar2026(2034).lcs.A).toEqual(['2034-10-12','2034-10-13','2034-10-15','2034-10-16','2034-10-17','2034-10-19','2034-10-20']);
});
it('locks the submitted 26-player series roster and leaves state untouched on rejected actions',()=>{
 const {s,eligibility}=source,p=createUSMajorPostseason(s,eligibility),before=JSON.stringify(p);
 expect(()=>nextUSMajorPostseasonGame(p,s,0.5)).toThrow('US_RULE:roster');expect(JSON.stringify(p)).toBe(before);
 autoSubmitUSPostseasonRosters(p,s);const match=p.series[0]!,ids=match.rosters[match.high]!;
 expect(()=>submitUSPostseasonRoster(p,s,match.id,match.high,ids.slice(1))).toThrow();
 const game=nextUSMajorPostseasonGame(p,s,0.5)!;const started=p.series.find(v=>v.id===game.fixture.seriesId)!;
 expect(()=>submitUSPostseasonRoster(p,s,started.id,started.high,started.rosters[started.high]!)).toThrow('US_RULE:roster');
 expect(checkUSMajorPostseason(p,s)).toBe(true);
});
it('plays the complete original-engine bracket, resumes identically and keeps regular records untouched',()=>{
 const {s,eligibility}=source,p=createUSMajorPostseason(s,eligibility),regularBefore=JSON.stringify(s);let copy:USMajorPostseason|undefined;
 while(!p.champion){
  autoSubmitUSPostseasonRosters(p,s);
  if(p.scores.length===4)copy=JSON.parse(JSON.stringify(p));
  const a=nextUSMajorPostseasonGame(p,s,0.5,p.scores.length===4)!;
  if(copy){autoSubmitUSPostseasonRosters(copy,s);const b=nextUSMajorPostseasonGame(copy,s,0.5,copy.scores.length===4);expect(b).toEqual(a);expect(copy).toEqual(p);}
 }
 expect(JSON.stringify(s)).toBe(regularBefore);expect(p.series).toHaveLength(11);expect(p.scores.length).toBeGreaterThanOrEqual(32);expect(p.scores.length).toBeLessThanOrEqual(53);
 expect(nextUSMajorPostseasonGame(p,s,0.5)).toBeNull();expect(nextUSPostseasonFixture(p)).toBeNull();
 for(const match of p.series){
  expect(match.wins[match.winner!]).toBe(match.winsNeeded);expect(match.gameIds.length).toBeLessThanOrEqual(match.winsNeeded*2-1);
  if(match.round==='wc')expect(p.scores.filter(g=>match.gameIds.includes(g.id)).every(g=>g.home===match.high)).toBe(true);
  if(match.round==='ds'){
   const seeds=p.seeds[match.league as 'A'|'B'];expect(match.high).toBe(match.id.endsWith('ds1')?seeds[0]:seeds[1]);
   const predecessor=p.series.find(v=>v.id===match.id.replace(/ds1$/,'wc45').replace(/ds2$/,'wc36'))!;expect(match.low).toBe(predecessor.winner);
  }
 }
 const world=p.series.find(v=>v.round==='ws')!;expect(world.high).toBe(p.worldHomeDecision!.winner);
 expect(Object.values(p.lines).every(l=>l.days===0&&l.lost===0)).toBe(true);
 expect(Object.values(p.lines).reduce((n,l)=>n+(l.bat?.r??0),0)).toBe(p.scores.reduce((n,g)=>n+g.hs+g.as,0));
 expect(checkUSMajorPostseason(p,s)).toBe(true);
 const corrupt=structuredClone(p),one=corrupt.series[0]!;one.wins[one.high]=(one.wins[one.high]??0)+1;expect(checkUSMajorPostseason(corrupt,s)).toBe(false);
},60000);
it('accepts 30-club historical qualification and reaches a champion through the same engine',()=>{
 const {s,eligibility}=postseasonFixture(30),p=createUSMajorPostseason(s,eligibility);
 while(!p.champion){autoSubmitUSPostseasonRosters(p,s);nextUSMajorPostseasonGame(p,s,0.5);}
 expect(checkUSMajorPostseason(p,s)).toBe(true);expect(p.series).toHaveLength(11);expect(s.clubs.some(c=>c.id===p.champion)).toBe(true);
},60000);
it('keeps legal active26 when aging has removed the second catcher',()=>{
 const {s,eligibility}=structuredClone(source),p=createUSMajorPostseason(s,eligibility);
 for(const club of s.clubs){let retained=false;for(const id of s.reserve40[club.id]??[]){const player=s.players[id]!;if(player.position==='C'){if(retained)player.position='1B';else retained=true;}}}
 const before=JSON.stringify(s);autoSubmitUSPostseasonRosters(p,s);
 for(const match of p.series)for(const club of [match.high,match.low])expect(match.rosters[club]).toHaveLength(26);
 expect(nextUSMajorPostseasonGame(p,s,0.5)?.box.result).not.toBe('tie');expect(JSON.stringify(s)).toBe(before);expect(checkUSMajorPostseason(p,s)).toBe(true);
});
