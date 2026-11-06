import { describe,it,expect } from 'vitest';
import { auditSchedule, majorSchedule, minorSchedule, validateClubs } from '../src/leagues/us/schedule';
import { MINOR_LEVELS, type USClub } from '../src/leagues/us/types';
import { US_RULES } from '../src/leagues/us/rules';
import { createUSClubNames } from '../src/leagues/us/names';

const clubs:USClub[]=(['A','B'] as const).flatMap(league=>(['east','central','west'] as const).flatMap((division,index)=>Array.from({length:index===0?6:5},(_,i)=>({id:`${league}-${division}-${i}`,league,division}))));
describe('32-club schedules',()=>{
 it('gives every club 162 games and 81 home games for ten seasons with no simultaneous games',()=>{
  for(let year=0;year<10;year++){
   const rounds=majorSchedule(clubs,year),all=rounds.flat();
   expect(all).toHaveLength(2592);
   expect(auditSchedule(rounds,clubs.map(c=>c.id),162,81).size).toBe(32);
   for(const club of clubs){
    const own=all.filter(g=>g.home===club.id||g.away===club.id);
    const inter=own.filter(g=>clubs.find(c=>c.id===(g.home===club.id?g.away:g.home))!.league!==club.league);
    expect(inter).toHaveLength(48);
    const div=own.filter(g=>{const opponent=clubs.find(c=>c.id===(g.home===club.id?g.away:g.home))!;return opponent.league===club.league&&opponent.division===club.division;});
    expect(div).toHaveLength(club.division==='east'?54:48);
   }
  }
 });
 it('rotates the one 10-game division opponent across all five rivals',()=>{
  const rivals=new Set<string>();
  for(let year=0;year<5;year++){
   const counts:Record<string,number>={};
   for(const g of majorSchedule(clubs,year).flat())if([g.home,g.away].includes('A-east-0')){const id=g.home==='A-east-0'?g.away:g.home;counts[id]=(counts[id]??0)+1;}
   const few=Object.entries(counts).filter(([id,n])=>id.startsWith('A-east')&&n===10);expect(few).toHaveLength(1);rivals.add(few[0]![0]);
  }expect(rivals.size).toBe(5);
 });
 it('creates independent full schedules at all five minor levels',()=>{
  for(const level of MINOR_LEVELS)for(let year=0;year<3;year++){
   const groups=['A','B'].map(side=>Array.from({length:16},(_,i)=>`${side}:${level}:${i}`));
   const rounds=minorSchedule(groups,level,year),games=US_RULES.minorGames[level];
   expect(rounds.flat()).toHaveLength(games*16);
   expect(auditSchedule(rounds,groups.flat(),games,games/2).size).toBe(32);
   expect(rounds.flat().every(g=>g.home[0]===g.away[0])).toBe(true);
  }
 });
 it('rejects malformed alignments and duplicate identities',()=>{
  expect(()=>validateClubs(clubs.slice(1))).toThrow();
  expect(()=>validateClubs([...clubs.slice(1),clubs[1]!])).toThrow();
  expect(()=>majorSchedule(clubs,-1)).toThrow();
 });
});
describe('location plus fictional nickname',()=>{
 it('avoids known exact team names from other sports without repeating nicknames',()=>{
  for(let i=0;i<250;i++){
   const names=createUSClubNames('collision-'+i,[{id:'user',league:'A',division:'east',city:{ko:'도시A',en:'City A',ja:'都市A'}},{id:'cpu',league:'B',division:'east',city:{ko:'도시B',en:'City B',ja:'都市B'}}]);
   expect(names.some(c=>['Atlanta Falcons','Los Angeles Sparks','Chicago Wolves'].includes(c.names.en))).toBe(false);
   expect(new Set(names.map(c=>c.names.en.slice(c.city.en.length+1))).size).toBe(32);
  }
 });
 const locations=[{id:'user',league:'A',division:'east',city:{ko:'사용자 도시',en:'User City',ja:'ユーザーの都市'}},{id:'cpu',league:'B',division:'west',city:{ko:'컴퓨터 도시',en:'Computer City',ja:'コンピューターの都市'}}] as const;
 it('uses stable unique three-language names without changing on JSON load',()=>{
  const a=createUSClubNames('name-test',[locations[0],locations[1]]);
  expect(a).toHaveLength(32);expect(a).toEqual(createUSClubNames('name-test',[locations[0],locations[1]]));
  expect(a).not.toEqual(createUSClubNames('other-seed',[locations[0],locations[1]]));
  for(const lc of ['ko','en','ja'] as const){expect(new Set(a.map(c=>c.names[lc])).size).toBe(32);expect(a.every(c=>c.names[lc].startsWith(c.city[lc]))).toBe(true);}
  expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  expect(a.filter(c=>c.legacyDisplayId)).toHaveLength(20);
 });
 it('preserves typed user names literally across locales',()=>{
  const a=createUSClubNames('name-test',[{...locations[0],userName:'우리의 Team'},locations[1]]);
  expect(a.find(c=>c.id==='user')!.names).toEqual({ko:'우리의 Team',en:'우리의 Team',ja:'우리의 Team'});
 });
});
