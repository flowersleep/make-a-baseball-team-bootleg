import {expect,it} from 'vitest';
import {usOpeningAssignmentsBegin,requireUSOpeningAssignmentDate} from '../src/leagues/us/opening-calendar';
import {approveUSOpeningRoster,advanceUSOpeningAssignments,nextUSOpeningActionDate} from '../src/leagues/us/opening-roster-session';
import {openUSLiveNextSeason} from '../src/leagues/us/live-season-opening';
import type {USGameState} from '../src/leagues/us/state';
import {usSetupFixture} from './fixtures/us-game';
type Winter=Extract<USGameState,{phase:'offseason'}>;
function fixture(lead?:15|33):Winter {
 const base=usSetupFixture();
 return {...base,year:2026,date:'2027-02-02',setup:{...base.setup,...(lead?{openingRosterLeadDays:lead}:{})},winter:{opening:{stage:'resolving',notices:{},blocked:[]},rosterJobs:{}}} as unknown as Winter;
}
it('defaults to approved R-camp and blocks actual opening assignments before that date',()=>{
 const s=fixture(),before=JSON.stringify(s);
 expect(usOpeningAssignmentsBegin(s)).toBe('2027-02-21');expect(nextUSOpeningActionDate(s)).toBe('2027-02-21');
 for(const action of [requireUSOpeningAssignmentDate,approveUSOpeningRoster,advanceUSOpeningAssignments,openUSLiveNextSeason])expect(()=>action(s)).toThrow();
 expect(JSON.stringify(s)).toBe(before);
});
it('retains explicit saved lead times while the adopted default uses33 days',()=>{
 const early=fixture(33),late=fixture(15);
 expect(usOpeningAssignmentsBegin(early)).toBe('2027-02-21');expect(usOpeningAssignmentsBegin(late)).toBe('2027-03-11');
 expect(nextUSOpeningActionDate(early)).toBe('2027-02-21');expect(nextUSOpeningActionDate(late)).toBe('2027-03-11');
 expect(()=>advanceUSOpeningAssignments(early)).toThrow();expect(()=>advanceUSOpeningAssignments(late)).toThrow();
 early.date='2027-02-21';late.date='2027-03-11';expect(()=>requireUSOpeningAssignmentDate(early)).not.toThrow();expect(()=>requireUSOpeningAssignmentDate(late)).not.toThrow();
});
it('uses the selected season and edited opening date, and retains a later response date',()=>{
 const s=fixture(33);s.year=2027;s.date='2028-02-01';s.setup.calendars.MLB.opening='2027-03-26';expect(usOpeningAssignmentsBegin(s)).toBe('2028-02-22');
 s.setup.calendars.MLB.opening='2027-04-02';expect(usOpeningAssignmentsBegin(s)).toBe('2028-02-29');
 s.date='2028-03-01';s.winter!.opening!.notices={p:{respondsOn:'2028-03-02'} as never};expect(nextUSOpeningActionDate(s)).toBe('2028-03-02');
});
