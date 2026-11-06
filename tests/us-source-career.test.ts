import {it,expect} from 'vitest';
import {bootstrap} from '../src/league/history';
import {setEra} from '../src/league/era';
import {sourceCareerCollector} from '../src/leagues/us/source-career';
it('observes original initialization without changing the original players or results',()=>{
 setEra(null);
 const expected=bootstrap('career-observer-regression');
 const collector=sourceCareerCollector(),actual=bootstrap('career-observer-regression',false,collector.observe);
 expect(actual).toEqual(expected);
 expect(Object.keys(collector.histories).length).toBeGreaterThan(100);
 const veteran=Object.values(actual.players).find(p=>(collector.histories[p.id]?.length??0)>5)!;
 const read=collector.read(veteran,2015);
 expect(read.estimated).toBe(true);expect(read.history.every(h=>h.basis==='bootstrapEstimate')).toBe(true);
 const before=read.total;veteran.service.creditedSeasons=99;veteran.service.carriedDays=144;
 expect(collector.read(veteran,2015).total).toBe(before);
},60000);
