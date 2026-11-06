import {beforeAll,it,expect} from 'vitest';
import {developmentClass,assignOrganization} from '../src/leagues/us/player-supply';
import {createUSSeason,nextUSGame,usStandings,advanceUSRegistration,type USSeason} from '../src/leagues/us/season';
import {playerYearService} from '../src/leagues/us/service-ledger';
import {isPitcher} from '../src/league/players';
let initial:USSeason;
beforeAll(()=>{
 const clubs=[{id:'a',league:'A' as const,division:'east' as const},{id:'b',league:'A' as const,division:'east' as const}];
 const players={},organizations:USSeason['organizations']={},reserve40:USSeason['reserve40']={};
 clubs.forEach((club,i)=>{const pool=developmentClass('us-season',2025,i);pool.forEach(p=>{p.status='active';p.teamId=club.id});Object.assign(players,Object.fromEntries(pool.map(p=>[p.id,p])));const org=assignOrganization(pool);organizations[club.id]=org;reserve40[club.id]=[...org.MLB,...org.AAA.slice(0,14)];});
 initial=createUSSeason({seed:'us-season',year:2026,clubs,players,organizations,reserve40,twoWayQualified:[],schedule:[{id:'major',round:0,level:'MLB',date:'2026-04-01',home:'a',away:'b'},{id:'minor',round:0,level:'AAA',date:'2026-04-01',home:'a',away:'b'},{id:'major2',round:1,level:'MLB',date:'2026-04-02',home:'b',away:'a'}]});
});
it('maintains independent affiliate statistics and rotations, resumes identically from plain JSON',()=>{
 const s=structuredClone(initial),a=nextUSGame(s,0.5,true)!;expect(a.log.length).toBeGreaterThan(50);
 expect(s.rotation['a:MLB']).toBe(1);expect(s.rotation['a:AAA']).toBeUndefined();
 const copy=JSON.parse(JSON.stringify(s)) as USSeason;
 expect(nextUSGame(s,0.5)).toEqual(nextUSGame(copy,0.5));
 expect(s.rotation['a:AAA']).toBe(1);expect(s.rotation['a:MLB']).toBe(1);
 expect(Object.keys(s.lines.AAA).some(id=>Object.hasOwn(s.lines.MLB,id))).toBe(false);
 nextUSGame(s,0.5);nextUSGame(copy,0.5);expect(s).toEqual(copy);expect(nextUSGame(s,0.5)).toBeNull();
 const table=usStandings(s,'MLB');expect(table.reduce((n,c)=>n+c.w,0)).toBe(2);expect(table.reduce((n,c)=>n+c.l,0)).toBe(2);
 expect(Object.values(s.lines.MLB).reduce((n,line)=>n+(line.bat?.r??0),0)).toBe(s.scores.filter(g=>g.level==='MLB').reduce((n,g)=>n+g.hs+g.as,0));
});
it('enforces September 28 and its pitcher cap before any result is committed',()=>{
 const s=structuredClone(initial);s.schedule=s.schedule.slice(0,1).map(g=>({...g,date:'2026-09-01'}));
 expect(()=>nextUSGame(s,0.5)).toThrow();expect(s.next).toBe(0);expect(s.scores).toEqual([]);
 for(const club of s.clubs){const org=s.organizations[club.id]!;const selected=[org.AAA.find(id=>isPitcher(s.players[id]!))!,org.AAA.find(id=>!isPitcher(s.players[id]!))!];org.MLB.push(...selected);org.AAA=org.AAA.filter(id=>!selected.includes(id));s.reserve40[club.id]=[...org.MLB,...org.AAA.slice(0,12)];}
 expect(nextUSGame(s,0.5)?.box.result).not.toBe('tie');
});
it('carries real calendar registration inside the season save and counts off-days only once',()=>{
 const s=structuredClone(initial);s.schedule[2]!.date='2026-04-10';s.registration.closing='2026-04-10';
 nextUSGame(s,0.5);nextUSGame(s,0.5);
 const active=s.organizations.a!.MLB[0]!,minor=s.organizations.a!.Rookie[0]!;
 expect(playerYearService(s.registration,active).service.days).toBe(1);
 advanceUSRegistration(s,'2026-04-05');expect(playerYearService(s.registration,active).service.days).toBe(5);
 const copy=JSON.parse(JSON.stringify(s)) as USSeason;
 nextUSGame(s,0.5);nextUSGame(copy,0.5);expect(s).toEqual(copy);
 expect(playerYearService(s.registration,active).service.days).toBe(10);
 expect(playerYearService(s.registration,minor).service.days).toBe(0);
 expect(s.lines.MLB[active]!.days).toBe(10);
 const before=JSON.stringify(s.registration);advanceUSRegistration(s,'2026-04-10');expect(JSON.stringify(s.registration)).toBe(before);
});
it('plays a seven-inning affiliate doubleheader in order and resumes between games without double-crediting service',()=>{
 const source=structuredClone(initial),base=source.schedule.find(g=>g.level==='AAA')!;
 const s=createUSSeason({...source,schedule:[source.schedule[0]!,{...base,id:'z-first',gameNumber:1,regulationInnings:7},{...base,id:'a-second',gameNumber:2,regulationInnings:7},source.schedule[2]!]});
 nextUSGame(s,0.5);
 const one=nextUSGame(s,0.5,true)!,copy=JSON.parse(JSON.stringify(s)) as USSeason;
 expect(one.box.innings).toBeGreaterThanOrEqual(7);expect(s.scores[1]!.id).toBe('z-first');
 const two=nextUSGame(s,0.5,true)!;expect(two).toEqual(nextUSGame(copy,0.5,true));expect(s).toEqual(copy);
 expect(s.scores[2]!.id).toBe('a-second');expect(s.rotation['a:AAA']).toBe(2);
 expect(playerYearService(s.registration,s.organizations.a!.MLB[0]!).service.days).toBe(1);
 expect(one.box.home.pitching[0]!.id).not.toBe(two.box.home.pitching[0]!.id);
 expect(usStandings(s,'AAA').every(t=>t.g===2)).toBe(true);
});
it('does not play an unsigned player or credit registration before the first contract date',()=>{
 const source=structuredClone(initial),id=source.organizations.a!.MLB[0]!;
 const s=createUSSeason({...source,firstSignedOn:{[id]:'2026-04-02'}}),before=JSON.stringify(s);
 expect(()=>nextUSGame(s,0.5)).toThrow('US_RULE:contract');expect(JSON.stringify(s)).toBe(before);
 advanceUSRegistration(s,'2026-04-02');
 expect(playerYearService(s.registration,id).service.days).toBe(1);
 expect(playerYearService(s.registration,source.organizations.a!.MLB[1]!).service.days).toBe(2);
 expect(s.registration.players[id]).toEqual([{from:'2026-04-01',through:'2026-04-01',status:'unattached'},{from:'2026-04-02',through:'2026-04-02',status:'active'}]);
 expect(()=>createUSSeason({...source,firstSignedOn:{missing:'2026-04-01'}})).toThrow();
});
