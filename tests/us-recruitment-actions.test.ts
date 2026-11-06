import {it,expect} from 'vitest';
import {usRecruitmentFixture} from './fixtures/us-recruitment';
import {advanceUSRecruitment} from '../src/leagues/us/recruitment-actions';
import {validateUSRecruitmentCalendar} from '../src/leagues/us/recruitment-calendar';
import {validatePersonnel} from '../src/leagues/us/personnel';
import {usCashBalance} from '../src/leagues/us/cash-ledger';
import {settleUSPayroll,recordUSPayrollDay,payrollAssignment} from '../src/leagues/us/payroll-ledger';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {pickUSAmateur,expireUSAmateurNegotiations,usAmateurDraftPool} from '../src/leagues/us/draft-session';
import {accountUSDraftPool} from '../src/leagues/us/draft-pool-accounting';
import {currentUSPlayingPlacements} from '../src/leagues/us/in-season-market';
it('processes source college intent on September1 without granting a contract or professional activity',()=>{
 let s=usRecruitmentFixture();const y=s.recruitment!.years[2026]!;
 // Empty-selection calendar fixture: all draft choices are explicitly passed.
 while(y.draft!.next<y.draft!.slots.length){const slot=y.draft!.slots[y.draft!.next]!;y.draft=pickUSAmateur(y.draft!,slot.clubId,null,slot.date)}
 // The isolated academic test starts after the required July accounting event.
 // All-zero, no-game inputs are synthetic evidence, not a history simulation.
 y.poolAccounting!.initial=accountUSDraftPool({seed:s.seed,sourceYear:2026,date:'2026-07-29',stage:'initial',ordinaryDeadline:y.draft!.ordinaryDeadline,nextDraftDate:'2027-07-11',clubs:y.draft!.clubs.map(id=>({id,wins:null,losses:null,commercialRevenueUSD:null,payee:true,assessment:usAmateurDraftPool(y.draft!,id)}))});
 y.internationalNegotiations!.completed=y.internationalNegotiations!.dates.filter(d=>d<'2026-09-01');y.international!.clockDate=y.internationalNegotiations!.completed.at(-1)!;
 s.date='2026-09-01';s.season.liveAdministration!.through='2026-08-31';
 const before=JSON.stringify(s.personnel),a=advanceUSRecruitment(s,{type:'recruitment',sourceYear:2026,command:{kind:'advance'}});
 expect(a.recruitment!.years[2026]!.academicProcessedOn).toBe('2026-09-01');
 for(const r of Object.values(a.recruitment!.years[2026]!.evidence!.academics))expect(!!r.enrollment).toBe(r.intendsCollege&&r.initialYearsRemaining>0);
 expect(JSON.stringify(a.personnel)).toBe(before);expect(()=>validateUSRecruitmentCalendar(a.recruitment!)).not.toThrow();
 expect(()=>advanceUSRecruitment(a,{type:'recruitment',sourceYear:2026,command:{kind:'advance'}})).toThrow();
});
it('commits an accepted international signing to ownership, cash, training and salary once across save/load',()=>{
 const s=usRecruitmentFixture(),m=s.recruitment!.years[2026]!.international!,id=Object.keys(m.prospects).at(-1)!;
 const offered=advanceUSRecruitment(s,{type:'recruitment',sourceYear:2026,command:{kind:'internationalOffer',id,bonusUSD:m.prospects[id]!.askUSD*3}});
 const a=advanceUSRecruitment(offered,{type:'recruitment',sourceYear:2026,command:{kind:'advance'}}),b=advanceUSRecruitment(JSON.parse(JSON.stringify(offered)),{type:'recruitment',sourceYear:2026,command:{kind:'advance'}});
 expect(a).toEqual(b);expect(s.personnel.players[id]).toBeUndefined();
 expect(a.personnel.rights[s.userClub]).toContain(id);expect(a.season.foundingTraining!.rosters[s.userClub]).toContain(id);
 expect(a.records!.annualBook.minorTerms[id]!.signedOn).toBe('2026-01-15');expect(a.personnel.careers[id]!.service).toEqual([{year:2026,days:0,basis:'recorded'}]);
 expect(usCashBalance(a.records!.budget!.cash,s.userClub)).toBe(70000000-m.prospects[id]!.askUSD*3);
 expect(()=>validatePersonnel(a.personnel)).not.toThrow();expect(()=>validateUSRecruitmentCalendar(a.recruitment!)).not.toThrow();
 expect(()=>advanceUSRecruitment(a,{type:'recruitment',sourceYear:2026,command:{kind:'advance'}})).toThrow();
 const ledger=a.season.liveAdministration!.payroll;
 recordUSPayrollDay(ledger,'2026-01-15',{[id]:payrollAssignment(a.personnel.contracts[id]!,2026,'2026-01-15','Rookie','contractOnly')});
 const receipt=settleUSPayroll(ledger,a.season.foundingTraining!.calendars);expect(receipt.players[id]!.minorT0USD).toBe(37.14);expect(receipt.players[id]!.majorUSD).toBe(0);expect(receipt.players[id]!.signingBonusUSD).toBe(m.prospects[id]!.askUSD*3);
});
it('keeps user selection unsigned, runs original CPU draft scoring, and settles a non40 release',()=>{
 let s=usRecruitmentFixture();s.date='2026-07-11';s.season.liveAdministration!.through='2026-07-10';s.season.liveAdministration!.payroll.through='2026-07-10';
 // The market's projection must follow recruitment, including old saved maps.
 s.freeAgency={placements:{}} as never;
 // This fixture supplies an explicit empty preceding-round history; it is not a played-season receipt.
 const y=s.recruitment!.years[2026]!;y.internationalNegotiations!.completed=y.internationalNegotiations!.dates.filter(d=>d<s.date!);y.international!.clockDate=y.internationalNegotiations!.completed.at(-1)!;
 const id=Object.keys(y.draft!.prospects)[0]!;
 s=advanceUSRecruitment(s,{type:'recruitment',sourceYear:2026,command:{kind:'pick',id}});expect(s.personnel.players[id]).toBeUndefined();expect(s.personnel.rights[s.userClub]).toEqual([]);
 s=advanceUSRecruitment(s,{type:'recruitment',sourceYear:2026,command:{kind:'draftOffer',id,bonusUSD:y.draft!.slots[0]!.slotUSD*3}});
 s=advanceUSRecruitment(s,{type:'recruitment',sourceYear:2026,command:{kind:'draftSign',id}});expect(s.personnel.players[id]!.teamId).toBe(s.userClub);
 expect(s.freeAgency!.placements[id]).toBe('Reserve');
 const oldProjection=JSON.parse(JSON.stringify(s));delete oldProjection.freeAgency.placements[id];
 expect(currentUSPlayingPlacements(oldProjection)[id]).toBe('Reserve');expect(oldProjection.freeAgency.placements[id]).toBeUndefined();
 const restored=JSON.parse(JSON.stringify(s));s=advanceUSRecruitment(s,{type:'recruitment',sourceYear:2026,command:{kind:'advance'}});
 expect(s).toEqual(advanceUSRecruitment(restored,{type:'recruitment',sourceYear:2026,command:{kind:'advance'}}));
 expect(s.recruitment!.years[2026]!.draft!.next).toBe(32);expect(s.personnel.rights['us:cpu']).toHaveLength(1);
 s.personnel.contracts[id]!.minorTerminationGuaranteeUSD=12345;const before=usCashBalance(s.records!.budget!.cash,s.userClub);
 s=advanceUSRecruitment(s,{type:'recruitment',sourceYear:2026,command:{kind:'minorRelease',id}});
 expect(s.personnel.players[id]!.status).toBe('freeAgent');expect(s.season.foundingTraining!.rosters[s.userClub]).not.toContain(id);expect(usCashBalance(s.records!.budget!.cash,s.userClub)).toBe(before-12345);
 expect(s.season.rosterTransactions!.releasedObligations[0]!.amountUSD).toBe(12345);
 expect(s.freeAgency!.placements[id]).toBeUndefined();expect(currentUSPlayingPlacements(s)[id]).toBeUndefined();
});
