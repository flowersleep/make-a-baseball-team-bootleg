import {expect,it} from 'vitest';
import {packUSWorkerState,unpackUSWorkerState} from '../src/leagues/us/worker-state-transfer';
import {advanceUSRecruitment} from '../src/leagues/us/recruitment-actions';
import {availableUSAmateurProspects} from '../src/leagues/us/draft-session';
import {usRecruitmentFixture} from './fixtures/us-recruitment';
import {encodeJSONParts,decodeJSONParts} from '../desktop/json-parts.mjs';
function freeze<T>(v:T):T{if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);for(const x of Object.values(v))freeze(x);}return v;}
function fixture(){
 const s=usRecruitmentFixture();
 // Receipt-shaped sentinels test transport only, not historical season validity.
 s.records!.archives=[{year:2025,results:{p:{hits:12}},scores:[{home:3,away:1}]} as never];
 s.records!.completedSeasons=[{year:2026,financialPending:['economy'],scores:[{home:5,away:2}]} as never];
 s.records!.budget={forecasts:[{year:2004}],winters:[{year:2025}],actuals:[{year:2025,clubs:{a:{payroll:123456}}}]} as never;
 return s;
}
it('preserves the whole recruitment transition over structured clone while reusing only unchanged archive objects',()=>{
 const source=fixture();source.date='2026-07-11';source.season.liveAdministration!.through='2026-07-10';
 const before=JSON.stringify(source);freeze(source);
 const workerSource=structuredClone(source),draft=workerSource.recruitment!.years[2026]!.draft!,id=availableUSAmateurProspects(draft)[0]!;
 const next=advanceUSRecruitment(workerSource,{type:'recruitment',sourceYear:2026,command:{kind:'pick',id}}),packet=packUSWorkerState(workerSource,next);
 const received=unpackUSWorkerState(source,structuredClone(packet));
 expect(received).toEqual(next);expect(JSON.stringify(source)).toBe(before);
 expect(received.records!.archives[0]).toBe(source.records!.archives[0]);
 expect(received.records!.archives).not.toBe(source.records!.archives);
 expect(received.records!.budget!.actuals![0]).toBe(source.records!.budget!.actuals![0]);
 expect(decodeJSONParts(encodeJSONParts(received))).toEqual(JSON.parse(JSON.stringify(next)));
 expect(packet.state.records!.archives).toEqual([null]);expect(next.records!.archives[0]).not.toBeNull();
});
it('transmits newly closed/replaced financial receipts and preserves ordering when historical lists are extended',()=>{
 const source=fixture(),before=JSON.stringify(source);freeze(source);
 const workerSource=structuredClone(source),r=workerSource.records!,completed=r.completedSeasons![0]!;
 const next={...workerSource,records:{...r,archives:[...r.archives,{year:2026} as never],completedSeasons:[{...completed,financialPending:[]},{year:2027} as never],budget:{...r.budget!,actuals:[...r.budget!.actuals!,{year:2026} as never]}}};
 const result=unpackUSWorkerState(source,structuredClone(packUSWorkerState(workerSource,next)));
 expect(result).toEqual(next);expect(result.records!.completedSeasons![0]).not.toBe(completed);
 expect(result.records!.completedSeasons![0]!.financialPending).toEqual([]);expect(source.records!.completedSeasons![0]!.financialPending).toEqual(['economy']);
 expect(result.records!.archives).toHaveLength(2);expect(result.records!.budget!.actuals).toHaveLength(2);expect(JSON.stringify(source)).toBe(before);
});
it('does not reuse equal-looking copies and preserves absent or empty archival fields',()=>{
 const source=fixture(),next=structuredClone(source);next.records!.archives[0]!.year=2024;delete next.records!.budget!.actuals;next.records!.completedSeasons=[];
 const packet=packUSWorkerState(source,next);expect(packet.archiveRefs).toBeUndefined();
 expect(unpackUSWorkerState(source,structuredClone(packet))).toEqual(next);
 expect(source.records!.archives[0]!.year).toBe(2025);
});
it('rejects invalid archive references before touching the supplied source or wire packet',()=>{
 const source=fixture(),packet=packUSWorkerState(source,{...source}),before=JSON.stringify(source);freeze(source);
 const badIndex=structuredClone(packet);badIndex.archiveRefs!.archives![0]=99;const wireBefore=JSON.stringify(badIndex);
 expect(()=>unpackUSWorkerState(source,badIndex)).toThrow();expect(JSON.stringify(badIndex)).toBe(wireBefore);
 const badPlaceholder=structuredClone(packet);badPlaceholder.state.records!.archives[0]={year:1999} as never;expect(()=>unpackUSWorkerState(source,badPlaceholder)).toThrow();
 const badPath=structuredClone(packet);(badPath.archiveRefs as Record<string,unknown>).personnel={0:0};expect(()=>unpackUSWorkerState(source,badPath)).toThrow();
 expect(JSON.stringify(source)).toBe(before);
});
