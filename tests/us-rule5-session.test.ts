import {expect,it} from 'vitest';
import {createUSRule5Session,beginUSRule5Selection,recordUSRule5Pick,passUSRule5,nextUSRule5Club,availableUSRule5Candidates,validateUSRule5Session} from '../src/leagues/us/rule5-session';
function fixture(){
 const candidates=[{id:'protected',clubId:'a',eligible:true as const,reason:'meetings'},{id:'open',clubId:'a',eligible:true as const,reason:'meetings'},{id:'young',clubId:'a',eligible:false as const,reason:'meetings'}];
 const s=createUSRule5Session(2026,['b','a'],{a:{major:[],minor:['protected']},b:{major:[],minor:[]}},candidates);s.filed=['a','b'];return s;
}
it('resumes independent phases without selecting a player twice or exposing an exempt player',()=>{
 let s=fixture();beginUSRule5Selection(s);expect(availableUSRule5Candidates(s).map(p=>p.id)).toEqual(['protected','open']);
 const pick=recordUSRule5Pick(s,'b','protected');expect(pick.feeUSD).toBe(100000);expect(s.protections.a!.minor).toEqual([]);expect(nextUSRule5Club(s)).toBe('a');
 passUSRule5(s,'a');expect(nextUSRule5Club(s)).toBe('b');expect(s.round).toBe(2);passUSRule5(s,'b');
 s=JSON.parse(JSON.stringify(s));validateUSRule5Session(s);expect(s.stage).toBe('minor');expect(nextUSRule5Club(s)).toBe('b');
 expect(availableUSRule5Candidates(s).map(p=>p.id)).toEqual(['open']);expect(recordUSRule5Pick(s,'b','open').feeUSD).toBe(24000);
 passUSRule5(s,'a');passUSRule5(s,'b');expect(s.stage).toBe('complete');expect(s.protections.b).toEqual({major:['protected'],minor:['open']});
 expect(()=>recordUSRule5Pick(s,'b','open')).toThrow();
});
it('does not consume a turn when the38-player receiving reserve is full',()=>{
 const s=fixture();for(let i=0;i<38;i++){s.candidates['b'+i]={id:'b'+i,clubId:'b',eligible:false,reason:'meetings'};s.protections.b!.minor.push('b'+i)}
 beginUSRule5Selection(s);passUSRule5(s,'b');passUSRule5(s,'a');const before=JSON.stringify(s);
 expect(()=>recordUSRule5Pick(s,'b','open')).toThrow();expect(JSON.stringify(s)).toBe(before);
});
it('requires all filed lists and explicit evidence for an exposed eligibility boundary',()=>{
 const s=fixture();s.filed=['b'];expect(()=>beginUSRule5Selection(s)).toThrow();s.filed.push('a');s.candidates.open!.eligible='unknown';expect(()=>beginUSRule5Selection(s)).toThrow();
 s.protections.a!.major.push('open');expect(()=>beginUSRule5Selection(s)).not.toThrow();
});
