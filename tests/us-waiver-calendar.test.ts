import {it,expect} from 'vitest';
import {createUSWaiverBulletin,defaultUSWaiverCalendar} from '../src/leagues/us/waiver-calendar';
import {usWaiverPriority} from '../src/leagues/us/waiver-priority';
const seasons=[2026,2027].map(year=>({majorOpening:`${year}-03-26`,majorClosing:`${year}-09-27`,voluntaryReportDate:`${year}-02-11`}));
it('distinguishes release/outright deadlines, winter weekends, editable holidays and end-of-camp business days',()=>{
 const c=defaultUSWaiverCalendar();
 expect(createUSWaiverBulletin(c,'2026-11-19','outright',seasons).claimsCloseOn).toBe('2026-11-23');
 expect(createUSWaiverBulletin(c,'2026-11-19','release',seasons).claimsCloseOn).toBe('2026-11-20');
 expect(createUSWaiverBulletin(c,'2026-12-24','outright',seasons).claimsCloseOn).toBe('2026-12-29');
 expect(createUSWaiverBulletin({...c,holidays:[]},'2026-12-24','outright',seasons).claimsCloseOn).toBe('2026-12-28');
 expect(createUSWaiverBulletin(c,'2026-08-29','outright',seasons).claimsCloseAt).toBe('2026-08-31T13:00:00-04:00');
 expect(createUSWaiverBulletin(c,'2026-03-20','outright',seasons).claimsCloseOn).toBe('2026-03-22');
 expect(createUSWaiverBulletin(c,'2026-03-23','outright',seasons).claimsCloseOn).toBe('2026-03-25');
 expect(createUSWaiverBulletin(c,'2026-12-31','release',seasons).claimsCloseOn).toBe('2027-01-04');
});
it('uses the approved expansion priority, changes after day30 and demotes previous claims for the same player',()=>{
 const input={clubs:['u','cpu','old','best','seller'],waivingClub:'seller',claimsCloseOn:'2027-04-24',majorOpening:'2027-03-26',majorClosing:'2027-09-27',firstExpansionMajorOpening:'2027-03-26',expansion:['u','cpu'] as [string,string],previousClaimsThisSpring:[] as string[],records:{u:[{year:2027,wins:20,losses:5}],cpu:[{year:2027,wins:10,losses:15}],old:[{year:2026,wins:60,losses:102},{year:2027,wins:5,losses:20}],best:[{year:2026,wins:100,losses:62},{year:2027,wins:15,losses:10}],seller:[]}};
 expect(usWaiverPriority(input).order).toEqual(['u','cpu','old','best']);
 expect(usWaiverPriority({...input,claimsCloseOn:'2027-04-25'}).order).toEqual(['old','cpu','best','u']);
 expect(usWaiverPriority({...input,previousClaimsThisSpring:['u']}).order).toEqual(['cpu','old','best','u']);
});
