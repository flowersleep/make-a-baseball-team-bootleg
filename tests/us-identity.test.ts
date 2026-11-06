import {it,expect} from 'vitest';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {developmentClass} from '../src/leagues/us/player-supply';
import {defaultUSCalendar} from '../src/leagues/us/calendar';
it('generates persistent names in all three languages for all approved birthplace pools',()=>{
 const countries=new Set<string>();
 for(let i=0;i<16000;i++){
  const identity=createUSIdentity('identity-test','p'+i);countries.add(identity.birthCountry);
  expect(Object.values(identity.names).every(n=>!!n.trim())).toBe(true);
  expect(/[가-힣]/.test(identity.names.en+identity.names.ja)).toBe(false);
  expect(identity.amateurBiographyAvailable).toBe(false);
 }
 expect(countries.size).toBe(19);
 expect(createUSIdentity('stable','player')).toEqual(JSON.parse(JSON.stringify(createUSIdentity('stable','player'))));
});
it('replaces incompatible identity fields without altering source abilities or scouting',()=>{
 const p=developmentClass('identity-core',2025,0)[0]!,hidden=JSON.stringify(p.hidden),scouting=JSON.stringify(p.scouting),identity=createUSIdentity('identity-core',p.id);
 applyUSIdentity(p,identity);
 expect(p.name).toBe(identity.names.ko);expect(p.education.history).toEqual([]);expect(p.education.school).toBe('');
 expect(JSON.stringify(p.hidden)).toBe(hidden);expect(JSON.stringify(p.scouting)).toBe(scouting);expect(p.service.military).toBe('exempt');
});
it('applies approved editable D1 windows to the chosen year without changing the rule baseline',()=>{
 expect(defaultUSCalendar(2031,'MLB')).toEqual({opening:'2031-03-26',closing:'2031-09-27',excluded:['2031-07-13','2031-07-14','2031-07-15','2031-07-16']});
 expect(defaultUSCalendar(2031,'AAA').opening).toBe('2031-04-01');expect(defaultUSCalendar(2031,'Rookie').closing).toBe('2031-08-31');
});
