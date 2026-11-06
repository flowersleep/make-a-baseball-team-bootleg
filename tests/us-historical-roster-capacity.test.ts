import {expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {isPitcher} from '../src/league/players';
import {canCompleteUSHistoricalRoles,countUSHistoricalRoles,historicalUSSigningCapacity,reconcileUSHistoricalReserve,fillUSHistoricalMajorVacancies} from '../src/leagues/us/historical-roster-capacity';

it('restores retained active players after market outrights without overflowing the reserve list',()=>{
 const reserve=Array.from({length:40},(_,i)=>String(i)),active=[...reserve.slice(0,24),'retained','promoted'];
 const result=reconcileUSHistoricalReserve(reserve,active,(a,b)=>Number(a)-Number(b));
 expect(result.reserve).toHaveLength(40);expect(active.every(id=>result.reserve.includes(id))).toBe(true);
 expect(result.outrighted).toEqual(['24','25']);expect(reserve).toHaveLength(40);
 expect(reconcileUSHistoricalReserve(result.reserve,active,(a,b)=>Number(a)-Number(b))).toEqual({reserve:result.reserve,outrighted:[]});
});
import {historicalDevelopmentPool,selectHistoricalDevelopmentAdditions,assignHistoricalOrganization} from '../src/leagues/us/historical-supply';

it('leaves real vacancies for playable squads and counts accepted offers in the same round',()=>{
 const pool=developmentClass('roles',2026,0),pitcher=pool.find(isPitcher)!,hitter=pool.find(p=>!isPitcher(p)&&p.position!=='C')!,catcher=pool.find(p=>p.position==='C')!;
 const owned=Array.from({length:174},(_,i)=>({...structuredClone(i<117?pitcher:i<168?hitter:catcher),id:`owned-${i}`}));
 const players=Object.fromEntries([...owned,{...pitcher,id:'p'},{...hitter,id:'h'},{...catcher,id:'c'}].map(p=>[p.id,p]));
 const guard=historicalUSSigningCapacity({players,rights:{club:owned.map(p=>p.id)}});
 expect(guard.fits('club','p')).toBe(false);expect(guard.fits('club','h')).toBe(false);expect(guard.fits('club','c')).toBe(true);
 guard.accept('club','c');expect(guard.fits('club','c')).toBe(false);
 expect(canCompleteUSHistoricalRoles({total:175,pitchers:133,hitters:42,catchers:5})).toBe(false);
});
it('fills the last lawful catcher vacancy without dropping incumbents to satisfy a two-catcher preference',()=>{
 const source=historicalDevelopmentPool('catcher-vacancy',2026,'club'),pitcher=source.find(x=>isPitcher(x.player))!.player,hitter=source.find(x=>!isPitcher(x.player)&&x.player.position!=='C')!.player,catcher=source.find(x=>x.player.position==='C')!.player;
 const owned=Array.from({length:174},(_,i)=>({...structuredClone(i<117?pitcher:i<168?hitter:catcher),id:`owned-${i}`}));
 const recruits=selectHistoricalDevelopmentAdditions(owned,source);expect(recruits).toHaveLength(1);expect(recruits[0]!.player.position).toBe('C');
 const players=[...owned,...recruits.map(r=>r.player)],org=assignHistoricalOrganization(players);
 expect(Object.values(org).flat()).toHaveLength(175);expect(new Set(Object.values(org).flat()).size).toBe(175);
 expect(countUSHistoricalRoles(org.MLB.map(id=>players.find(p=>p.id===id)!))).toMatchObject({pitchers:13,hitters:13,catchers:2});
 for(const [level,ids] of Object.entries(org))if(level!=='MLB')expect(countUSHistoricalRoles(ids.map(id=>players.find(p=>p.id===id)!)).catchers).toBeGreaterThanOrEqual(1);
});
it('keeps an affiliate catcher when the most valuable active replacement would take its only remaining catcher',()=>{
 const pool=developmentClass('retained-catcher',2026,0),arm=pool.find(isPitcher)!,bat=pool.find(p=>!isPitcher(p)&&p.position!=='C')!,c=pool.find(p=>p.position==='C')!;
 const rows=Array.from({length:175},(_,i)=>({...structuredClone(i<87?arm:i<168?bat:c),id:String(i)})),players=Object.fromEntries(rows.map(p=>[p.id,p]));
 const fixed=[...rows.slice(0,13),...rows.slice(87,97),...rows.slice(168,170)].map(p=>p.id);
 const next=fillUSHistoricalMajorVacancies(fixed,['170','97',...rows.map(p=>p.id)],players,rows.map(p=>p.id));
 expect(next).toEqual([...fixed,'97']);
 const org=assignHistoricalOrganization(rows,new Set(next),next);
 for(const level of ['AAA','AA','High-A','A','Rookie'] as const)expect(org[level].some(id=>players[id]!.position==='C')).toBe(true);
});
