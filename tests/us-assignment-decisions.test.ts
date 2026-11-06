import {expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {keepValue} from '../src/league/players';
import {chooseUSAssignmentResponse,chooseUSCPUDesignationCandidate} from '../src/leagues/us/assignment-decisions';
it('keeps legal response rights separate from value and preserves a resumable decision',()=>{
 const pool=developmentClass('assignment-policy',2026,0).sort((a,b)=>keepValue(b,2026)-keepValue(a,2026));
 const p=pool.find(p=>pool.some(q=>q.id!==p.id&&q.role===p.role&&q.position===p.position&&keepValue(q,2026)<keepValue(p,2026)))!,other=pool.find(q=>q.id!==p.id&&q.role===p.role&&q.position===p.position&&keepValue(q,2026)<keepValue(p,2026))!;
 const facts={receiptId:'observed-contract-projection',retainedSalaryUSD:1000,electionReceivableUSD:0,mayRefuse:true,mayElectFreeAgency:true},saved=JSON.stringify(p);
 const refusal=chooseUSAssignmentResponse('assignment',2026,p,[other],facts);expect(refusal.decision).toBe('refuse');expect(refusal.reason).toBe('activeRoleCompetition');
 expect(chooseUSAssignmentResponse('assignment',2026,p,[other],{...facts,mayRefuse:false}).decision).toBe('electFreeAgency');
 expect(chooseUSAssignmentResponse('assignment',2026,p,[other],{...facts,mayRefuse:false,mayElectFreeAgency:false}).decision).toBe('accept');
 const retention=chooseUSAssignmentResponse('assignment',2026,p,[],{...facts,retainedSalaryUSD:1_000_000_000});expect(retention.decision).toBe('accept');
 expect(chooseUSAssignmentResponse('assignment',2026,JSON.parse(saved),[],{...facts,retainedSalaryUSD:1_000_000_000})).toEqual(retention);expect(JSON.stringify(p)).toBe(saved);
 expect(chooseUSCPUDesignationCandidate(2026,p,[other],[other.id])).toBeNull();expect(chooseUSCPUDesignationCandidate(2026,p,[other],[])).toBe(other.id);
});
