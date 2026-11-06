import {expect,it} from 'vitest';
import {calculateUSAnnualAwards} from '../src/leagues/us/awards';
import {developmentClass} from '../src/leagues/us/player-supply';
import {emptyBat,emptyPit} from '../src/league/state';
import type {USClub} from '../src/leagues/us/types';
import type {USAnnualResults} from '../src/leagues/us/annual-results';
it('uses WA1 per-league scoring, actual pitching WAR, US rookie qualification and stable source ties',()=>{
 const raw=developmentClass('awards',2026,0),h=raw.find(p=>p.position==='C')!,p=raw.find(p=>p.role==='SP')!;
 const clubs:USClub[]=[{id:'a1',league:'A',division:'east'},{id:'a2',league:'A',division:'west'},{id:'b1',league:'B',division:'east'},{id:'b2',league:'B',division:'west'}];
 const players=Object.fromEntries(clubs.flatMap(c=>[['h',h],['p',p]].map(([kind,source])=>{const id=c.id+kind;return [id,{...structuredClone(source as typeof p),id,teamId:c.id,status:'active' as const}]})));
 const results:USAnnualResults={year:2026,players:Object.values(players).map(x=>({id:x.id,year:2026,teamId:x.teamId!,age:24,days:172,level:'MLB',war:x.id.endsWith('h')?5:2,bat:x.id.endsWith('h')?{...emptyBat(),g:162,pa:600,ab:500,h:150,hr:20,bb:80,rbi:70,r:70,sb:5}:null,pit:x.id.endsWith('p')?{...emptyPit(),g:30,outs:540,er:x.id.startsWith('a2')?80:50,r:60,k:180,bb:40,hr:20,w:12,l:5}:null}))};
 const rookies=Object.fromEntries(Object.keys(players).map(id=>[id,{atBats:id==='a1h'?131:0,pitchingOuts:0,activeDays:0}]));
 const out=calculateUSAnnualAwards({year:2026,players,results,clubs,gamesByClub:{a1:162,a2:162,b1:162,b2:162},firstPlace:{A:'a1',B:'b1'},champions:{A:'a1',B:'b1'},rookies});
 expect(out.leagues.A.mvp[0]!.id).toBe('a1h');expect(out.leagues.A.rookie[0]!.id).toBe('a2h');expect(out.leagues.B.rookie[0]!.id).toBe('b1h');
 expect(out.leagues.A.titles.some(t=>t.id==='a1h'&&t.kind==='hr')).toBe(true);expect(out.leagues.A.mvp[0]!.score).toBeGreaterThan(5.8);
 expect(out.leagues.A.unresolvedRookies).toEqual([]);expect(out.leagues.A.pitcher.map(r=>r.id)).toEqual(['a1p','a2p']);
});
