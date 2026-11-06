import {expect,it} from 'vitest';
import {historicalUSSchedule} from '../src/leagues/us/historical-calendar';
import {createUSClubNames} from '../src/leagues/us/names';
import {registrationLedger} from '../src/leagues/us/service-ledger';
import {createUSPayrollClubCalendars} from '../src/leagues/us/payroll-calendars';
import {historicalAffiliates} from '../src/leagues/us/historical-affiliates';
const clubs=createUSClubNames('payroll-calendars',[{id:'us:user',league:'A',division:'east',city:{ko:'검증',en:'Audit',ja:'検証'}},{id:'us:cpu',league:'B',division:'west',city:{ko:'검증',en:'Audit',ja:'検証'}}]).filter(c=>!['us:user','us:cpu'].includes(c.id));
it('derives all 150 historical affiliate paid calendars including interleague AAA fixtures and league off-days',()=>{
 const schedule=historicalUSSchedule(2026),major=schedule.filter(g=>g.level==='MLB').map(g=>g.date).sort(),season={year:2026,clubs,schedule,registration:registrationLedger(major[0]!,major.at(-1)!)};
 const c=createUSPayrollClubCalendars(season);expect(Object.keys(c)).toHaveLength(30);
 for(const calendar of Object.values(c)){expect(Object.keys(calendar.minorSplitDenominatorDays)).toHaveLength(5);expect(calendar.minorSplitDenominatorDays.AAA).toBeGreaterThanOrEqual(168);expect(calendar.minorSplitDenominatorDays.Rookie).toBeGreaterThanOrEqual(112);}
 const a=historicalAffiliates().find(a=>a.level==='Rookie')!,last=c[a.club]!.minor.levels.Rookie.paidSeasonClosing;
 const late=`2026-07-28`,opponent=historicalAffiliates().find(b=>b.level==='Rookie'&&b.league===a.league&&b.club!==a.club)!.club;
 const extended=createUSPayrollClubCalendars(season,{scores:[{id:'actual-minor-post',date:late,level:'Rookie',home:a.club,away:opponent,hs:2,as:1,innings:9}]});
 expect(last<late).toBe(true);expect(extended[a.club]!.minor.levels.Rookie.paidSeasonClosing).toBe(late);
 const other=historicalAffiliates().find(b=>b.level==='Rookie'&&b.league===a.league&&b.club!==a.club&&b.club!==opponent)!.club;expect(extended[other]!.minor.levels.Rookie.paidSeasonClosing).toBe(c[other]!.minor.levels.Rookie.paidSeasonClosing);
});
