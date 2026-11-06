import {it,expect} from 'vitest';
import {historicalAffiliates,historicalAffiliate,historicalMinorLeagues} from '../src/leagues/us/historical-affiliates';
import {MINOR_LEVELS} from '../src/leagues/us/types';
it('maps exactly five domestic affiliates to every existing club, excluding the Dominican circuit',()=>{
 const rows=historicalAffiliates(),parents=[...new Set(rows.map(r=>r.club))];expect(rows).toHaveLength(150);expect(parents).toHaveLength(30);expect(new Set(rows.map(r=>r.id)).size).toBe(150);
 for(const club of parents)for(const level of MINOR_LEVELS)expect(rows.filter(r=>r.club===club&&r.level===level)).toHaveLength(1);
 expect(rows.some(r=>r.league===130)).toBe(false);expect(()=>historicalAffiliate('us:user','AAA')).toThrow();
});
it('retains the actual uneven league and division sizes rather than dividing every level into two groups',()=>{
 const leagues=historicalMinorLeagues(),sizes=(level:string)=>leagues.filter(l=>l.level===level).map(l=>l.teams).sort((a,b)=>a-b);
 expect(sizes('AAA')).toEqual([10,20]);expect(sizes('AA')).toEqual([8,10,12]);expect(sizes('High-A')).toEqual([6,12,12]);expect(sizes('A')).toEqual([8,10,12]);expect(sizes('Rookie')).toEqual([15,15]);
 for(const l of leagues)expect(l.divisions.reduce((n,d)=>n+d.teams,0)).toBe(l.teams);
 // The six-club Northwest circuit has no divisions; Florida Complex has 4/5/6.
 expect(leagues.find(l=>l.id===126)?.divisions).toEqual([{id:0,teams:6}]);expect(leagues.find(l=>l.id===124)?.divisions.map(d=>d.teams).sort()).toEqual([4,5,6]);
 const first=historicalAffiliates();first[0]!.club='changed';expect(historicalAffiliates()[0]!.club).not.toBe('changed');
});
