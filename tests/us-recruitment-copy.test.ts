import {expect,it} from 'vitest';
import {usRecruitmentFixture} from './fixtures/us-recruitment';
import {advanceUSRecruitment} from '../src/leagues/us/recruitment-actions';
import {pickUSAmateur,availableUSAmateurProspects} from '../src/leagues/us/draft-session';
import {acknowledgeUSRecruitmentEvent,acknowledgeUSRecruitmentEventsInPlace,nextUSRecruitmentEvent} from '../src/leagues/us/recruitment-calendar';
import {copyUSLiveState} from '../src/leagues/us/live-copy';

function freeze<T>(v:T):T{if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);for(const x of Object.values(v))freeze(x);}return v;}
it('keeps completed receipt snapshots immutable while a private transaction appends or replaces its list',()=>{
 const source=usRecruitmentFixture();
 // Receipt-shaped sentinel exercises copy ownership only, not season validity.
 source.records!.completedSeasons=[{year:2025,payrollReceipt:{through:'2025-12-31'},financialPending:[]} as never];
 const before=JSON.stringify(source);freeze(source);
 const copy=copyUSLiveState(source),list=copy.records!.completedSeasons!,old=list[0]!;
 list.push({...old,year:2026});
 copy.records!.completedSeasons=list.map(r=>r===old?{...r,financialPending:['economy']}:r);
 copy.personnel.rights[source.userClub]!.push('private-test');
 expect(source.records!.completedSeasons).toHaveLength(1);
 expect(source.records!.completedSeasons![0]!.financialPending).toEqual([]);
 expect(JSON.stringify(source)).toBe(before);
 expect(JSON.parse(JSON.stringify(copy)).records.completedSeasons.map((r:{year:number})=>r.year)).toEqual([2025,2026]);
});
it('negotiates from a frozen source and then signs without changing any earlier snapshot',()=>{
 const source=usRecruitmentFixture();source.date='2026-07-11';source.season.liveAdministration!.through='2026-07-10';
 const d=source.recruitment!.years[2026]!.draft!,id=availableUSAmateurProspects(d)[0]!,before=JSON.stringify(source);freeze(source);
 const pick=advanceUSRecruitment(source,{type:'recruitment',sourceYear:2026,command:{kind:'pick',id}}),picked=JSON.stringify(pick);freeze(pick);
 const offered=advanceUSRecruitment(pick,{type:'recruitment',sourceYear:2026,command:{kind:'draftOffer',id,bonusUSD:d.slots[0]!.slotUSD*3}}),offerBefore=JSON.stringify(offered);freeze(offered);
 const signed=advanceUSRecruitment(offered,{type:'recruitment',sourceYear:2026,command:{kind:'draftSign',id}});
 expect(signed.personnel.rights[source.userClub]).toContain(id);expect(source.personnel.players[id]).toBeUndefined();
 expect(JSON.stringify(source)).toBe(before);expect(JSON.stringify(pick)).toBe(picked);expect(JSON.stringify(offered)).toBe(offerBefore);
 expect(advanceUSRecruitment(JSON.parse(offerBefore),{type:'recruitment',sourceYear:2026,command:{kind:'draftSign',id}})).toEqual(signed);
});
function deadlines(){
 const s=usRecruitmentFixture(),c=s.recruitment!,y=c.years[2026]!,d=y.draft!;
 const candidates=availableUSAmateurProspects(d).filter(id=>d.prospects[id]!.signingDeadline===d.ordinaryDeadline).slice(0,3);
 while(y.draft!.next<y.draft!.slots.length){const slot=y.draft!.slots[y.draft!.next]!;y.draft=pickUSAmateur(y.draft!,slot.clubId,candidates.shift()??null,slot.date);}
 y.internationalNegotiations!.completed=y.internationalNegotiations!.dates.filter(day=>day<d.ordinaryDeadline);y.international!.clockDate=y.internationalNegotiations!.completed.at(-1)!;
 const due=nextUSRecruitmentEvent(c)!;expect(due.date).toBe(d.ordinaryDeadline);expect(due.events).toHaveLength(3);return {c,date:due.date,ids:due.events.map(e=>e.id)};
}
it('batches same-day acknowledgements exactly as the immutable sequential API',()=>{
 const {c,date,ids}=deadlines(),before=JSON.stringify(c);let expected=c;
 for(const id of ids)expected=acknowledgeUSRecruitmentEvent(expected,id,date);
 const actual=structuredClone(c);acknowledgeUSRecruitmentEventsInPlace(actual,ids,date);
 expect(actual).toEqual(expected);expect(JSON.stringify(c)).toBe(before);
});
it('rejects an invalid or duplicate deadline batch before changing any acknowledgement',()=>{
 const {c,date,ids}=deadlines(),before=JSON.stringify(c);
 expect(()=>acknowledgeUSRecruitmentEventsInPlace(c,[ids[0]!,'missing'],date)).toThrow();expect(JSON.stringify(c)).toBe(before);
 expect(()=>acknowledgeUSRecruitmentEventsInPlace(c,[ids[0]!,ids[0]!],date)).toThrow();expect(JSON.stringify(c)).toBe(before);
});
