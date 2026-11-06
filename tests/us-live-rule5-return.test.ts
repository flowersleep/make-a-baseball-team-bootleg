import {expect,it} from 'vitest';
import {usRule5ReturnFixture} from './fixtures/us-rule5-return';
import {fileUSLiveRule5Return,previewUSLiveRule5Return,answerUSLiveRule5Return,processUSLiveRule5Returns,nextUSLiveRule5ReturnDate} from '../src/leagues/us/live-rule5-return';
import {validateUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
import {usCashBalance} from '../src/leagues/us/cash-ledger';
import {attachUSRule5SalaryShares} from '../src/leagues/us/rule5-salary-observation';
import {payrollAssignment} from '../src/leagues/us/payroll-ledger';
it('waits for the original user club and atomically returns ownership, fee and continuing salary',()=>{
 const {s,id,job,original,selector}=usRule5ReturnFixture(),old=structuredClone(s.personnel.contracts[id]!),cash=usCashBalance(s.records.budget!.cash,original);
 fileUSLiveRule5Return(s,job);const noticeId=Object.keys(s.winter!.transactions.rule5Returns!)[0]!;
 processUSLiveRule5Returns(s);expect(s.personnel.contracts[id]!.clubId).toBe(selector);expect(s.winter!.transactions.rule5Returns![noticeId]!.clubResponse).toBeUndefined();
 const before=JSON.stringify(s),plan=previewUSLiveRule5Return(s,noticeId,'AAA');expect(JSON.stringify(s)).toBe(before);expect(plan.forecast[0]!.returning!.totalUSD).toBeGreaterThan(0);
 answerUSLiveRule5Return(s,noticeId,'accept','AAA');expect(s.personnel.contracts[id]).toEqual({...old,clubId:original});expect(s.personnel.rights[original]).toHaveLength(175);expect(s.winter!.organizations[original]!.AAA).toContain(id);expect(s.personnel.reserve40[selector]).not.toContain(id);expect(s.personnel.reserve40[original]).not.toContain(id);
 expect(usCashBalance(s.records.budget!.cash,original)).toBe(cash-50000);expect(s.winter!.transactions.rule5Transfers![noticeId]!.salaryShare.baseline.kind).toBe('minorUPC');
 validateUSRosterTransactionBook(JSON.parse(JSON.stringify(s.winter!.transactions)));
 const assignments={[id]:payrollAssignment(s.personnel.contracts[id]!,2027,'2020-07-15','AAA','development')};attachUSRule5SalaryShares(assignments,s.personnel.contracts,s.winter!.transactions,s.date);expect(assignments[id]!.rule5Share?.noticeId).toBe(noticeId);
 const done=JSON.stringify(s);expect(()=>answerUSLiveRule5Return(s,noticeId,'accept','AAA')).toThrow();expect(JSON.stringify(s)).toBe(done);
});
it('records an explicit decline without return fees and assigns only after actual waiver clearance',()=>{
 const {s,id,job,selector}=usRule5ReturnFixture();fileUSLiveRule5Return(s,job);const n=Object.keys(s.winter!.transactions.rule5Returns!)[0]!;
 answerUSLiveRule5Return(s,n,'reject');expect(s.personnel.contracts[id]!.clubId).toBe(selector);expect(s.winter!.organizations[selector]!.AAA).toContain(id);expect(s.personnel.reserve40[selector]).not.toContain(id);expect(s.records.budget!.cash.transfers??[]).toHaveLength(0);
});
it('rejects incomplete trial and missing actual salary evidence without inventing a CPU decision',()=>{
 const f=usRule5ReturnFixture();Object.values(f.s.winter!.transactions.rule5Trials!)[0]!.days.pop();expect(()=>fileUSLiveRule5Return(f.s,f.job)).toThrow();
 const g=usRule5ReturnFixture();fileUSLiveRule5Return(g.s,g.job);g.s.userClub=g.selector;g.s.records.archives=[];const before=JSON.stringify(g.s);expect(()=>processUSLiveRule5Returns(g.s)).toThrow();expect(JSON.stringify(g.s)).toBe(before);
});
it('waits a real day for the player and uses the new saved notice for a legal FA election',()=>{
 const {s,id,job}=usRule5ReturnFixture();s.personnel.careers[id]!.service=[2024,2025,2026].map(year=>({year,days:172,basis:'recorded'}));
 fileUSLiveRule5Return(s,job);processUSLiveRule5Returns(s);expect(nextUSLiveRule5ReturnDate(s,job)).toBe('2027-09-02');expect(Object.keys(s.winter!.transactions.consents)).toHaveLength(0);
 s.date='2027-09-02';s.winter!.payroll.through='2027-09-01';s.playing!.season.registration.through='2027-09-01';
 processUSLiveRule5Returns(s);const notice=Object.values(s.winter!.transactions.rule5Returns!)[0]!;
 expect(notice.playerResponse?.respondedAt).toBe('2027-09-02T17:00:00.000Z');expect(notice.playerResponse?.decision).toBe('electFreeAgency');expect(s.personnel.contracts[id]).toBeUndefined();expect(s.personnel.players[id]!.status).toBe('freeAgent');expect(s.records.budget!.cash.transfers??[]).toHaveLength(0);
 validateUSRosterTransactionBook(s.winter!.transactions);
});
it('applies the approved CPU room/budget decision without a reserve-place charge for a return',()=>{
 const {s,id,job,original,selector}=usRule5ReturnFixture();s.userClub=selector;fileUSLiveRule5Return(s,job);processUSLiveRule5Returns(s);
 expect(s.personnel.contracts[id]!.clubId).toBe(original);expect(s.personnel.reserve40[original]).not.toContain(id);expect(s.personnel.rights[original]).toHaveLength(175);
 const f=usRule5ReturnFixture();f.s.userClub=f.selector;f.s.records.budget!.cash.opening[f.original]!.usd=0;fileUSLiveRule5Return(f.s,f.job);processUSLiveRule5Returns(f.s);
 expect(f.s.personnel.contracts[f.id]!.clubId).toBe(f.selector);expect(Object.values(f.s.winter!.transactions.rule5Returns!)[0]!.clubResponse).toMatchObject({decision:'reject',basis:'cpu'});expect(f.s.records.budget!.cash.transfers??[]).toHaveLength(0);
});
it('lets the original user club accept after the actual player response on the same date',()=>{
 const {s,id,job,original}=usRule5ReturnFixture();s.personnel.careers[id]!.service=[2024,2025,2026].map(year=>({year,days:172,basis:'recorded'}));
 s.personnel.contracts[id]!.majorSalaryGuaranteed=true;s.personnel.contracts[id]!.salaries[0]!.majorUSD=100000000;
 fileUSLiveRule5Return(s,job);s.date='2027-09-02';s.winter!.payroll.through='2027-09-01';s.playing!.season.registration.through='2027-09-01';processUSLiveRule5Returns(s);
 const n=Object.values(s.winter!.transactions.rule5Returns!)[0]!;expect(n.playerResponse?.decision).toBe('accept');expect(n.clubResponse).toBeUndefined();
 answerUSLiveRule5Return(s,n.id,'accept','AAA');expect(s.personnel.contracts[id]!.clubId).toBe(original);expect(s.winter!.transactions.rule5Returns![n.id]!.clubResponse!.at).toBe(n.playerResponse!.clubNotifiedAt);validateUSRosterTransactionBook(s.winter!.transactions);
});
