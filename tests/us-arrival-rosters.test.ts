import {expect,it} from 'vitest';
import {historicalDevelopmentAdditions,assignHistoricalOrganization} from '../src/leagues/us/historical-supply';
import {chooseUSMajorOpeningRoster} from '../src/leagues/us/expansion-rosters';
import {usOpeningSelectionProblem} from '../src/leagues/us/opening-selection';
import {usMarketActiveSize,usArrivalRosterSizes} from '../src/leagues/us/arrival-roster-plan';
import type {USPersonnel} from '../src/leagues/us/personnel';
import type {USMarketContext} from '../src/leagues/us/market-context';
import {isPitcher} from '../src/league/players';
it('reuses source evaluations for a September28-player proposal without changing abilities or losing affiliates',()=>{
 const rows=historicalDevelopmentAdditions('arrival-28',2027,'club',[]).map(r=>r.player),original=assignHistoricalOrganization(rows),before=JSON.stringify(rows);
 const pool=Object.fromEntries(rows.map(p=>[p.id,p])),reserve=[...original.MLB,...original.AAA.filter(id=>isPitcher(pool[id]!)).slice(0,7),...original.AAA.filter(id=>!isPitcher(pool[id]!)).slice(0,7)],personnel:USPersonnel={players:pool,identities:{},careers:{},contracts:{},rights:{club:rows.map(p=>p.id)},reserve40:{club:reserve}};
 const chosen=chooseUSMajorOpeningRoster(personnel,'club',28);
 expect(chosen).toHaveLength(28);expect(chosen.filter(id=>isPitcher(personnel.players[id]!)).length).toBeLessThanOrEqual(14);
 expect(usOpeningSelectionProblem(chosen,reserve,personnel.players,28)).toBe(null);expect(usOpeningSelectionProblem(chosen,reserve,personnel.players)).toBe('count');
 const sizes={MLB:28,AAA:26,AA:28,'High-A':30,A:30,Rookie:33},org=assignHistoricalOrganization(rows,new Set(reserve),chosen,sizes);
 expect(Object.values(org).map(ids=>ids.length)).toEqual([28,26,28,30,30,33]);expect(new Set(Object.values(org).flat()).size).toBe(175);expect(JSON.stringify(rows)).toBe(before);
 expect(()=>assignHistoricalOrganization(rows,new Set(reserve),chosen,{...sizes,AAA:28})).toThrow();
});
it('uses28 only during September regular play and26 in other periods',()=>{
 const s={date:'2027-08-31',playing:{year:2027,season:{registration:{closing:'2027-09-27'}}}} as USMarketContext;
 expect(usMarketActiveSize(s)).toBe(26);s.date='2027-09-01';expect(usMarketActiveSize(s)).toBe(28);s.date='2027-09-28';expect(usMarketActiveSize(s)).toBe(26);
});
it('preserves real affiliate sizes and uses the existing largest-vacancy placement to account for an arrival',()=>{
 const lengths={MLB:26,AAA:28,AA:27,'High-A':30,A:30,Rookie:33};
 const s={playing:{},personnel:{rights:{club:Array.from({length:175},(_,i)=>String(i))}},winter:{organizations:{club:Object.fromEntries(Object.entries(lengths).map(([l,n])=>[l,Array.from({length:n},(_,i)=>l+i)]))}}} as unknown as USMarketContext;
 expect(usArrivalRosterSizes(s,'club',26)).toEqual({...lengths,AA:28});
 const org=s.winter!.organizations.club!;org.MLB.push('september-arm','september-bat');org.AAA.splice(0,2);org.AA.push('new');
 expect(usArrivalRosterSizes(s,'club',28)).toEqual({MLB:28,AAA:26,AA:28,'High-A':30,A:30,Rookie:33});
});
