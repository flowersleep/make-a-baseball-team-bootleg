import {expect,it} from 'vitest';
import {usRecruitmentFixture} from './fixtures/us-recruitment';
import {pickUSAmateur,closeUSAmateurDraft} from '../src/leagues/us/draft-session';
import {settleUSLiveDraftPool,validateUSLiveDraftPoolState,usDraftPoolCashAdjustments} from '../src/leagues/us/live-draft-pool';
import {nextUSRecruitmentEvent,validateUSRecruitmentCalendar} from '../src/leagues/us/recruitment-calendar';
import {assessUSDraftPool} from '../src/leagues/us/amateur-rules';
import {accountUSDraftPool} from '../src/leagues/us/draft-pool-accounting';
import {recordUSCashAdjustments} from '../src/leagues/us/cash-ledger';
it('keeps required accounting on the calendar after a draft closes and restores identical receipts',()=>{
 const s=usRecruitmentFixture(),y=s.recruitment!.years[2026]!;
 while(y.draft!.next<y.draft!.slots.length){const slot=y.draft!.slots[y.draft!.next]!;y.draft=pickUSAmateur(y.draft!,slot.clubId,null,slot.date)}
 y.draft=closeUSAmateurDraft(y.draft!,'2026-07-28');
 y.internationalNegotiations!.completed=y.internationalNegotiations!.dates.filter(d=>d<'2026-07-29');y.international!.clockDate=y.internationalNegotiations!.completed.at(-1)!;
 // This calendar-only fixture has no observed games or commercial revenue.
 // A minimal labelled test record supplies the coordinator's required source year.
 s.records!.archives=[{year:2025,regular:[]} as never];s.records!.budget!.actuals=[{year:2025,clubs:{}} as never];s.date='2026-07-29';
 expect(nextUSRecruitmentEvent(s.recruitment!)?.events[0]?.kind).toBe('draftPoolInitial');
 const resumed=JSON.parse(JSON.stringify(s));settleUSLiveDraftPool(s,2026,'initial');settleUSLiveDraftPool(resumed,2026,'initial');expect(resumed).toEqual(s);
 expect(s.recruitment!.years[2026]!.poolAccounting!.initial!.rights).toEqual([]);
 expect(nextUSRecruitmentEvent(s.recruitment!)?.date).not.toBe('2026-07-29');
 s.date='2027-07-04';settleUSLiveDraftPool(s,2026,'final');
 expect(()=>validateUSRecruitmentCalendar(s.recruitment!)).not.toThrow();expect(()=>validateUSLiveDraftPoolState(s)).not.toThrow();
 expect(()=>settleUSLiveDraftPool(s,2026,'final')).toThrow();
 const forged=structuredClone(s);forged.recruitment!.years[2026]!.poolAccounting!.final!.clubs.pop();expect(()=>validateUSRecruitmentCalendar(forged.recruitment!)).toThrow();
});
it('requires the final receipt and dated cash postings to agree after reload',()=>{
 const s=usRecruitmentFixture(),ids=s.clubs.slice(0,3).map(c=>c.id),clubs=ids.map((id,i)=>({id,payee:i>0,wins:70+i,losses:92-i,commercialRevenueUSD:100000,assessment:assessUSDraftPool([{id:'slot',round:1,slotUSD:1000,outcome:'signed',bonusUSD:i?1000:1010}])}));
 const input={seed:s.seed,sourceYear:2026,ordinaryDeadline:'2026-07-27',nextDraftDate:'2027-07-11',clubs};
 const initial=accountUSDraftPool({...input,stage:'initial',date:'2026-07-29'}),final=accountUSDraftPool({...input,stage:'final',date:'2027-07-04',initial});
 s.recruitment!.years[2026]!.poolAccounting={initial,final};s.date='2027-07-04';
 expect(()=>validateUSLiveDraftPoolState(s)).toThrow();
 s.records!.budget!.cash=recordUSCashAdjustments(s.records!.budget!.cash,usDraftPoolCashAdjustments(final));
 expect(()=>validateUSLiveDraftPoolState(JSON.parse(JSON.stringify(s)))).not.toThrow();
 s.records!.budget!.cash.adjustments![0]!.usd--;
 expect(()=>validateUSLiveDraftPoolState(s)).toThrow();
});
