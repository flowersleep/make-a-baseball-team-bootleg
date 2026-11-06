/** Synthetic regular-season results isolate postseason verification. Never used by production careers. */
import {developmentClass,assignOrganization} from '../src/leagues/us/player-supply';
import {createUSSeason,type USSeason} from '../src/leagues/us/season';
import {createUSClubNames} from '../src/leagues/us/names';
import {historicalUSSchedule} from '../src/leagues/us/historical-calendar';
import {majorSchedule} from '../src/leagues/us/schedule';
import {dateSchedule,defaultUSCalendar} from '../src/leagues/us/calendar';
import {captureUSQualification} from '../src/leagues/us/qualification';
import {isPitcher} from '../src/league/players';
import type {USPostseasonEligibility} from '../src/leagues/us/postseason-flow';
export function postseasonFixture(count:30|32=32){
 const seed=`postseason-audit-${count}`,year=2026;
 const all=createUSClubNames(seed,[{id:'us:user',league:'A',division:'east',city:{ko:'검증',en:'Audit',ja:'検証'}},{id:'us:cpu',league:'B',division:'west',city:{ko:'검증',en:'Audit',ja:'検証'}}]);
 const clubs=count===30?all.filter(c=>!['us:user','us:cpu'].includes(c.id)):all;
 const players:USSeason['players']={},organizations:USSeason['organizations']={},reserve40:USSeason['reserve40']={};
 const template=developmentClass(seed,2025,0);
 for(const club of clubs){
  const pool=structuredClone(template);for(const p of pool){p.id=club.id+'-'+p.id;p.teamId=club.id;p.status='active';}
  const org=assignOrganization(pool);organizations[club.id]=org;const owned=new Set(Object.values(org).flat());
  for(const p of pool)if(owned.has(p.id))players[p.id]=p;
  reserve40[club.id]=[...org.MLB,...org.AAA.filter(id=>isPitcher(players[id]!)).slice(0,7),...org.AAA.filter(id=>!isPitcher(players[id]!)).slice(0,7)];
 }
 const schedule=count===30?historicalUSSchedule(year).filter(g=>g.level==='MLB'):dateSchedule(majorSchedule(clubs,0),defaultUSCalendar(year,'MLB')).map(g=>({...g,level:'MLB' as const}));
 const s=createUSSeason({seed,year,clubs,players,organizations,reserve40,twoWayQualified:[],schedule});
 const ranks=new Map(clubs.map((c,i)=>[c.id,i]));
 s.scores=schedule.map(g=>({...g,hs:ranks.get(g.home)!<ranks.get(g.away)!?2:0,as:ranks.get(g.home)!<ranks.get(g.away)!?0:2,innings:9}));s.next=s.schedule.length;
 captureUSQualification(s,'2026-07-17');
 const eligibility:USPostseasonEligibility={cutoff:'2026-08-31',clubs:structuredClone(reserve40)};
 return {s,eligibility};
}
