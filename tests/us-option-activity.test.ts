import {expect,it} from 'vitest';
import {usOptionActivity} from '../src/leagues/us/option-activity';
import type {USRosterTransactionEvent} from '../src/leagues/us/roster-transactions';
const option=(date:string,exception=false):USRosterTransactionEvent=>({requestId:date,date,id:'p',kind:'option',fromClub:'c',toClub:'c',fromLevel:'MLB',toLevel:'AAA',...(exception?{preparationException:true}:{})});
it('excludes spring assignments but counts actual championship days for a recall',()=>{
 const events=['2027-02-21','2027-02-25','2027-03-01','2027-03-05','2027-03-10'].map(d=>option(d));
 expect(usOptionActivity(events,'p','2027-03-25','2027-03-26','2027-09-27')).toEqual({assignmentsThisSeason:0,daysSinceLastOption:0});
 expect(usOptionActivity(events,'p','2027-04-05','2027-03-26','2027-09-27')).toEqual({assignmentsThisSeason:0,daysSinceLastOption:10});
 events.push(option('2027-04-05'));expect(usOptionActivity(events,'p','2027-04-20','2027-03-26','2027-09-27')).toEqual({assignmentsThisSeason:1,daysSinceLastOption:15});
});
it('does not turn preparation exemptions, future actions or winter days into option activity',()=>{
 const events=[option('2027-04-01',true),option('2027-05-01')];
 expect(usOptionActivity(events,'p','2027-04-30','2027-03-26','2027-09-27')).toEqual({assignmentsThisSeason:0,daysSinceLastOption:null});
 expect(usOptionActivity([option('2027-09-20')],'p','2027-11-18','2027-03-26','2027-09-27')).toEqual({assignmentsThisSeason:1,daysSinceLastOption:8});
});
