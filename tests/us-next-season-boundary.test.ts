import {expect,it} from 'vitest';
import {usNextSeasonFirstGame} from '../src/leagues/us/next-season-boundary';
import {usExpansionOpeningSchedule} from '../src/leagues/us/expansion-transition';
import {moveUSWinterClockBefore} from '../src/leagues/us/live-winter';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {usSetupFixture} from './fixtures/us-game';
import type {USGameState} from '../src/leagues/us/state';
it('takes the first actual major or affiliate fixture and observes edited/excluded dates',()=>{
 const s=usSetupFixture(),first=usNextSeasonFirstGame(s);
 expect(first).toBe(usExpansionOpeningSchedule(s,2026,false).map(g=>g.date).sort()[0]);
 s.setup.calendars.MLB.opening='2026-03-25';s.setup.calendars.MLB.excluded.push('2026-03-25');expect(usNextSeasonFirstGame(s)).toBe('2026-03-26');
 s.setup.calendars.AAA.opening='2026-03-20';expect(usNextSeasonFirstGame(s)).toBe('2026-03-20');
});
it('uses the actual30-club major template during the approved E1 preparation season',()=>{
 const s=usSetupFixture();s.setup.entry='afterMinors';
 expect(usNextSeasonFirstGame(s)).toBe(usExpansionOpeningSchedule(s,2026,true).map(g=>g.date).sort()[0]);
});
it('rejects crossing the first game before copying state or changing payroll',()=>{
 const s={...usSetupFixture(),phase:'offseason',date:'2026-02-02',winter:{}} as unknown as Extract<USGameState,{phase:'offseason'}>;
 const before=JSON.stringify(s);expect(()=>moveUSWinterClockBefore(s,addCalendarDays(usNextSeasonFirstGame(s),1))).toThrow();expect(JSON.stringify(s)).toBe(before);
});
