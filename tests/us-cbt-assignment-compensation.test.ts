import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {observedUSAssignmentCompensation,type USCBTObservedCompensationYear} from '../src/leagues/us/cbt-assignment-compensation';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USCareerTransactions} from '../src/leagues/us/career-transactions';

const contract:USDContract={clubId:'old',kind:'major',signedYear:2026,signedOn:'2025-11-20',salaries:[2026,2027,2028].map((year,i)=>({year,majorUSD:10000000*(i+1),minorAnnualUSD:127100,minorWeeklyUSD:0})),signingBonusUSD:6000000,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false};
function fixture(assignments=[{id:'claim',date:'2027-06-26',fromClub:'old',toClub:'new'}]){
 const history:USCBTObservedCompensationYear[]=[];
 for(const year of [2025,2026,2027]){
  const dates=Object.fromEntries(['AAA','AA','High-A','A','Rookie'].map(level=>[level,{opening:`${year}-04-01`,lastGame:`${year}-09-20`}])) as Parameters<typeof createT0MinorPayrollCalendar>[2];
  const calendar=createUSPayrollClubCalendar(`${year}-03-26`,`${year}-09-27`,createT0MinorPayrollCalendar(year,`${year}-03-26`,dates)),calendars={old:calendar,new:calendar,third:calendar},ledger=createUSPayrollLedger(year);
  for(let date=ledger.opening;date<=ledger.closing;date=addCalendarDays(date,1)){
   const clubId=assignments.filter(e=>e.date<=date).at(-1)?.toClub??'old',c=date>=contract.signedOn!?{...contract,clubId}:null;
   recordUSPayrollDay(ledger,date,c?.salaries.some(r=>r.year===year)?{p:payrollAssignment(c,year,'2020-07-15','MLB','active')}:{});recordUSPayrollContractEvidence(ledger,date,date,c?{p:c}:{});
  }
  if(year===2025)recordUSPayrollPayment(ledger,{id:'paid-bonus',playerId:'p',clubId:'old',date:contract.signedOn!,kind:'signingBonus',usd:contract.signingBonusUSD});
  history.push({ledger,receipt:settleUSPayroll(ledger,calendars),calendars,receiptId:`observed:${year}`});
 }
 const ownership:USCareerTransactions={version:1,players:{p:{firstSignedOn:'2020-07-15',through:'2027-12-31',qualifyingOffers:[],events:[{id:'first',date:'2020-07-15',fromClub:null,toClub:'old',kind:'firstContract',basis:'generated-contract-transaction'},...assignments.map(e=>({...e,kind:'ownershipChange' as const,basis:'generated-contract-transaction' as const}))]}}};
 return {playerId:'p',contract,assignmentReceiptId:assignments.at(-1)!.id,ownership,history};
}
it('uses actual multi-year salary and the previous-winter bonus, preserving cash on the assignment date',()=>{
 const f=fixture(),before=JSON.stringify(f),r=observedUSAssignmentCompensation(f);
 expect(r.years.map(y=>[y.year,y.majorUSD,y.bonusUSD])).toEqual([[2025,0,6000000],[2026,10000000,0],[2027,Math.round(20000000*92/186*100)/100,0]]);
 expect(r.totalUSD).toBe(Math.round((16000000+20000000*92/186)*100)/100);
 expect(r.years[0]!.paymentReceiptIds).toEqual(['paid-bonus']);expect(r.heldFrom).toBe('2025-11-20');
 expect(JSON.stringify(f)).toBe(before);expect(observedUSAssignmentCompensation(JSON.parse(before))).toEqual(r);
 r.contract.salaries[0]!.majorUSD=1;expect(contract.salaries[0]!.majorUSD).toBe(10000000);
});
it('starts a later assignor at its real acquisition and excludes the former owner bonus and salary',()=>{
 const f=fixture([{id:'first-claim',date:'2026-06-26',fromClub:'old',toClub:'new'},{id:'second-claim',date:'2027-06-26',fromClub:'new',toClub:'third'}]);f.contract={...contract,clubId:'new'};
 const r=observedUSAssignmentCompensation(f);
 expect(r.heldFrom).toBe('2026-06-26');expect(r.years.map(y=>y.year)).toEqual([2026,2027]);
 expect(r.years[0]!.majorUSD).toBeCloseTo(10000000*94/186,2);expect(r.years[1]!.majorUSD).toBeCloseTo(20000000*92/186,2);
 expect(r.years.every(y=>y.bonusUSD===0&&y.paymentReceiptIds.length===0)).toBe(true);
});
it('requires every actual cash year, including a previous-winter payment year, instead of treating gaps as zero',()=>{
 const f=fixture();
 for(const year of [2025,2026,2027])expect(()=>observedUSAssignmentCompensation({...f,history:f.history.filter(h=>h.ledger.year!==year)})).toThrow();
 const partial=structuredClone(f);partial.history[0]!.receipt.complete=false;expect(()=>observedUSAssignmentCompensation(partial)).toThrow();
 const noRows=structuredClone(f),h=noRows.history[1]!;delete h.ledger.players.p;h.receipt=settleUSPayroll(h.ledger,h.calendars);expect(()=>observedUSAssignmentCompensation(noRows)).toThrow();
});
it('rejects ambiguous ownership, changed original terms and duplicate evidence',()=>{
 const f=fixture(),wrongOwner=structuredClone(f);wrongOwner.contract.clubId='new';expect(()=>observedUSAssignmentCompensation(wrongOwner)).toThrow();
 const wrongTerms=structuredClone(f);wrongTerms.contract.salaries[0]!.majorUSD++;expect(()=>observedUSAssignmentCompensation(wrongTerms)).toThrow();
 expect(()=>observedUSAssignmentCompensation({...f,history:[...f.history,f.history[0]!]})).toThrow();
 const noAssignment=structuredClone(f);noAssignment.ownership.players.p!.events.at(-1)!.toClub=null;expect(()=>observedUSAssignmentCompensation(noAssignment)).toThrow();
});
it('rejects altered salary/club receipts, missing or duplicate signing payments and incorrect daily rates',()=>{
 const f=fixture();
 const mutations=[(v:typeof f)=>{v.history[1]!.receipt.players.p!.majorUSD++;},(v:typeof f)=>{v.history[1]!.receipt.playerClubs!.p!.old!.majorUSD++;},(v:typeof f)=>{v.history[0]!.ledger.payments=[];},(v:typeof f)=>{v.history[0]!.ledger.payments.push({...v.history[0]!.ledger.payments[0]!,id:'duplicate-bonus'});},(v:typeof f)=>{v.history[1]!.ledger.players.p![0]!.majorUSD++;}];
 for(const mutate of mutations){const copy=structuredClone(f);mutate(copy);expect(()=>observedUSAssignmentCompensation(copy)).toThrow();}
 const missing=structuredClone(f);missing.history[0]!.ledger.payments=[];missing.history[0]!.receipt=settleUSPayroll(missing.history[0]!.ledger,missing.history[0]!.calendars);expect(()=>observedUSAssignmentCompensation(missing)).toThrow();
});
it('does not mistake the latest reacquisition for all earlier compensation under the same UPC',()=>{
 const f=fixture([{id:'first-claim',date:'2026-06-26',fromClub:'old',toClub:'new'},{id:'return-claim',date:'2027-03-26',fromClub:'new',toClub:'old'},{id:'third-claim',date:'2027-06-26',fromClub:'old',toClub:'third'}]);
 expect(()=>observedUSAssignmentCompensation(f)).toThrow();
});
it('excludes pre-selection Minor UPC terms from the Major compensation basis',()=>{
 const f=fixture();f.contract={...contract,previousTerms:[{...contract,kind:'minor',signedYear:2025,signedOn:'2024-01-15',signingBonusUSD:123,majorSalaryGuaranteed:false,salaries:[{year:2025,majorUSD:780000,minorWeeklyUSD:1200}]}]};
 const r=observedUSAssignmentCompensation(f);expect(r.totalUSD).toBe(observedUSAssignmentCompensation(fixture()).totalUSD);expect(r.heldFrom).toBe('2025-11-20');
});
it('includes observed salary and bonuses under superseded Major UPCs exactly once',()=>{
 const f=fixture(),prior={...contract,signingBonusUSD:1000000,salaries:[{year:2026,majorUSD:2000000,minorAnnualUSD:127100,minorWeeklyUSD:0}]},current={...contract,signedOn:'2026-06-01',previousTerms:[prior]};f.contract=current;
 for(const h of f.history){
  const ledger=createUSPayrollLedger(h.ledger.year);
  for(let date=ledger.opening;date<=ledger.closing;date=addCalendarDays(date,1)){
   const chosen=date<prior.signedOn!?null:date<current.signedOn?prior:{...current,clubId:date<'2027-06-26'?'old':'new'};
   recordUSPayrollDay(ledger,date,chosen?.salaries.some(r=>r.year===ledger.year)?{p:payrollAssignment(chosen,ledger.year,'2020-07-15','MLB','active')}:{});recordUSPayrollContractEvidence(ledger,date,date,chosen?{p:chosen}:{});
  }
  for(const [id,c] of [['prior-bonus',prior],['new-bonus',current]] as const)if(c.signedOn!.startsWith(String(ledger.year)))recordUSPayrollPayment(ledger,{id,playerId:'p',clubId:'old',date:c.signedOn!,kind:'signingBonus',usd:c.signingBonusUSD});
  h.ledger=ledger;h.receipt=settleUSPayroll(ledger,h.calendars);
 }
 const result=observedUSAssignmentCompensation(f);
 expect(result.years[0]!.bonusUSD).toBe(1000000);expect(result.years[1]!.bonusUSD).toBe(6000000);
 expect(result.years[1]!.majorUSD).toBeCloseTo((2000000*67+10000000*119)/186,2);
 expect(result.years.flatMap(r=>r.paymentReceiptIds)).toEqual(['prior-bonus','new-bonus']);
});
