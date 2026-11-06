import {expect,it} from 'vitest';
import {usSeptemberFixture} from './fixtures/us-september';
import {needsUSSeptemberSelection,previewUSSeptemberSelection,prepareUSSeptemberSelections,selectUSSeptemberPlayerInPlace} from '../src/leagues/us/september-selection';
import {isPitcher,currentValue} from '../src/league/players';
import {validateUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
it('leaves the user choice untouched and commits an actual Major contract plus legal recall without changing prior eligibility',()=>{
 const {s,candidates}=usSeptemberFixture(),before=JSON.stringify(s),id=candidates[0]!;
 expect(needsUSSeptemberSelection(s,s.userClub)).toBe(true);expect(prepareUSSeptemberSelections(s)).toBe(false);expect(JSON.stringify(s)).toBe(before);
 const preview=previewUSSeptemberSelection(s,s.userClub,id);expect(preview.organizations[s.userClub]!.MLB).toHaveLength(28);expect(JSON.stringify(s)).toBe(before);
 s.season.postseasonEligibility={cutoff:'2027-08-31',clubs:{[s.userClub]:[...s.personnel.reserve40[s.userClub]!]}};
 const reloaded=JSON.parse(JSON.stringify(s));selectUSSeptemberPlayerInPlace(s,s.userClub,id);selectUSSeptemberPlayerInPlace(reloaded,reloaded.userClub,id);expect(s).toEqual(reloaded);
 expect(s.personnel.contracts[id]).toMatchObject({kind:'major',signedOn:'2027-09-01'});expect(s.personnel.reserve40[s.userClub]).toHaveLength(40);expect(s.season.organizations[s.userClub]!.MLB).toContain(id);
 expect(s.season.organizations[s.userClub]!.MLB.filter(id=>isPitcher(s.personnel.players[id]!))).toHaveLength(14);expect(s.season.postseasonEligibility.clubs[s.userClub]).not.toContain(id);
 expect(s.season.rosterTransactions!.events.filter(e=>e.date==='2027-09-01').map(e=>e.kind)).toEqual(['select','recall']);validateUSRosterTransactionBook(s.season.rosterTransactions!);
});
it('uses source currentValue for CPU selection and refuses an unfunded minimum exception',()=>{
 const {s,candidates}=usSeptemberFixture(),club=s.userClub;
 s.userClub='not-this-club';expect(prepareUSSeptemberSelections(s)).toBe(true);
 const selected=s.season.rosterTransactions!.events.find(e=>e.kind==='select')!.id;
 expect(selected).toBe([...candidates].sort((a,b)=>currentValue(s.personnel.players[b]!)-currentValue(s.personnel.players[a]!)||a.localeCompare(b,'en'))[0]);
 const bad=usSeptemberFixture();bad.s.freeAgency!.session.market!.budgets[bad.s.userClub]!.payrollLimitUSD=0;
 bad.s.records!.budget!.cash.opening[bad.s.userClub]!.usd=0;
 const before=JSON.stringify(bad.s);expect(()=>previewUSSeptemberSelection(bad.s,bad.s.userClub,bad.candidates[0]!)).toThrow();expect(JSON.stringify(bad.s)).toBe(before);expect(s.personnel.rights[club]).toHaveLength(175);
 bad.s.userClub='another-club';const cpuBefore=JSON.stringify(bad.s);expect(prepareUSSeptemberSelections(bad.s)).toBe(false);expect(JSON.stringify(bad.s)).toBe(cpuBefore);
});
it('records the approved S-min exception without raising budgets, paying twice or changing the source preview',()=>{
 const {s,candidates}=usSeptemberFixture(),club=s.userClub,id=candidates[0]!;
 s.freeAgency!.session.market!.budgets[club]!.payrollLimitUSD=1;
 const before=JSON.stringify(s),preview=previewUSSeptemberSelection(s,club,id);
 expect(JSON.stringify(s)).toBe(before);
 const receipt=Object.values(preview.transactions.septemberMinimums!)[0]!;
 expect(receipt.policy).toBe('S-min');expect(receipt.annualUSD).toBe(780000);
 expect(receipt.remainingBaseUSD).toBe(Math.round(780000*27/186*100)/100);
 const copy=JSON.parse(before),cash=JSON.stringify(s.records!.budget!.cash);
 selectUSSeptemberPlayerInPlace(s,club,id);selectUSSeptemberPlayerInPlace(copy,club,id);
 expect(s).toEqual(copy);expect(JSON.stringify(s.records!.budget!.cash)).toBe(cash);
 expect(s.freeAgency!.session.market!.budgets[club]!.payrollLimitUSD).toBe(1);
 validateUSRosterTransactionBook(s.season.rosterTransactions!);
 const broken=structuredClone(s.season.rosterTransactions!);Object.values(broken.septemberMinimums!)[0]!.remainingBaseUSD=0;
 expect(()=>validateUSRosterTransactionBook(broken)).toThrow();
});
it('does not exempt above-minimum contracts or a new overrun in a previously affordable club',()=>{
 const f=usSeptemberFixture(),id=f.candidates[0]!,club=f.s.userClub;
 f.s.freeAgency!.session.market!.budgets[club]!.payrollLimitUSD=1;
 f.s.personnel.contracts[id]!.salaries.find(r=>r.year===f.s.year)!.majorUSD=780001;
 const before=JSON.stringify(f.s);expect(()=>previewUSSeptemberSelection(f.s,club,id)).toThrow();expect(JSON.stringify(f.s)).toBe(before);
});
