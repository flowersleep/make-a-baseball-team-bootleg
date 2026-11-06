import {it,expect} from 'vitest';
import {historicalUSSchedule,historicalCalendarEvidence} from '../src/leagues/us/historical-calendar';
import {historicalAffiliates} from '../src/leagues/us/historical-affiliates';
import {historicalMinorStandings} from '../src/leagues/us/historical-standings';
import {createUSClubNames} from '../src/leagues/us/names';
import type {USScore} from '../src/leagues/us/season';
const clubs=createUSClubNames('history-tests',[{id:'us:user',league:'A',division:'east',city:{ko:'검증',en:'Audit',ja:'検証'}},{id:'us:cpu',league:'B',division:'west',city:{ko:'검증',en:'Audit',ja:'検証'}}]).filter(c=>!['us:user','us:cpu'].includes(c.id));
it('reconstructs 2,430 major and 9,165 domestic minor games with no duplicates or invented extra rookie games',()=>{
 const games=historicalUSSchedule(2015),expected={MLB:162,AAA:150,AA:138,'High-A':132,A:132};
 expect(games).toHaveLength(11595);expect(new Set(games.map(g=>g.id)).size).toBe(games.length);expect(games.every(g=>g.date.startsWith('2015-'))).toBe(true);
 for(const club of clubs)for(const [level,count] of Object.entries(expected)){
  const schedule=games.filter(g=>g.level===level&&(g.home===club.id||g.away===club.id));expect(schedule).toHaveLength(count);
  if(level==='MLB')expect(schedule.filter(g=>g.home===club.id)).toHaveLength(81);
 }
 expect(clubs.map(c=>games.filter(g=>g.level==='Rookie'&&(g.home===c.id||g.away===c.id)).length).sort((a,b)=>a-b)).toEqual([...Array(5).fill(56),...Array(10).fill(59),...Array(15).fill(60)]);
 // Future-dated extra source record cannot turn a 132-game club into a 133-game club.
 expect(games.some(g=>g.id.endsWith(':864127'))).toBe(false);
});
it('retains cross-league AAA opponents, planned doubleheader order and the approved evidence limits',()=>{
 const games=historicalUSSchedule(2026),aff=historicalAffiliates(),map=new Map(aff.filter(a=>a.level==='AAA').map(a=>[a.club,a.league]));
 expect(games.filter(g=>g.level==='AAA'&&map.get(g.home)!==map.get(g.away))).toHaveLength(48);
 const second=games.filter(g=>g.gameNumber===2);expect(second).toHaveLength(13);
 for(const g of second){const first=games.find(x=>x.date===g.date&&x.level===g.level&&x.gameNumber===1&&[x.home,x.away].includes(g.home)&&[x.home,x.away].includes(g.away))!;expect(first).toBeTruthy();expect(games.indexOf(first)).toBeLessThan(games.indexOf(g));}
 const evidence=historicalCalendarEvidence();expect(evidence.acceptedSevenInningExceptions.games).toHaveLength(18);expect(evidence.realResultsImported).toBe(false);expect(evidence.weatherReplayed).toBe(false);
 for(const e of evidence.acceptedSevenInningExceptions.games)expect(games.find(g=>g.id.endsWith(':'+e.id))?.regulationInnings).toBe(7);
 evidence.acceptedSevenInningExceptions.games.pop();expect(historicalCalendarEvidence().acceptedSevenInningExceptions.games).toHaveLength(18);
 expect(historicalUSSchedule(1889)[0]!.date.startsWith('1889-')).toBe(true);
 expect(()=>historicalUSSchedule(0)).toThrow();
});
it('keeps all thirteen real league/division memberships and counts interleague results in half-season tables',()=>{
 const fixtures=historicalUSSchedule(2026),cross=fixtures.find(g=>g.level==='AAA'&&g.date<'2026-06-21'&&historicalAffiliates().find(a=>a.level==='AAA'&&a.club===g.home)!.league!==historicalAffiliates().find(a=>a.level==='AAA'&&a.club===g.away)!.league)!;
 const scores:USScore[]=[{...cross,hs:3,as:1,innings:9},{...cross,id:'late',date:'2026-08-01',hs:2,as:4,innings:9}];
 const flat=(half:'full'|'first'|'second')=>historicalMinorStandings({year:2026,clubs,scores},'AAA',half).flatMap(l=>l.divisions.flatMap(d=>d.rows));
 expect(flat('full').find(c=>c.id===cross.home)).toMatchObject({w:1,l:1,g:2});
 expect(flat('first').find(c=>c.id===cross.home)).toMatchObject({w:1,l:0,g:1});
 expect(flat('second').find(c=>c.id===cross.away)).toMatchObject({w:1,l:0,g:1});
 for(const level of ['AAA','AA','High-A','A','Rookie'] as const)expect(historicalMinorStandings({year:2026,clubs,scores},level).flatMap(l=>l.divisions.flatMap(d=>d.rows))).toHaveLength(30);
 expect(()=>historicalMinorStandings({year:2026,clubs:clubs.slice(1),scores},'AAA')).toThrow();
});
