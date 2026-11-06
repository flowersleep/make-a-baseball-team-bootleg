import {beforeAll,it,expect} from 'vitest';
import {generateUSProspectSupply} from '../src/leagues/us/prospect-supply';
import {createUSInternationalSession,submitUSInternationalOffer,leadingUSInternationalOffer,finalizeUSInternationalSigning,checkUSInternationalSession,closeUSInternationalSession,type USInternationalProspect,type USInternationalSession} from '../src/leagues/us/international-session';
let prospects:USInternationalProspect[];
const seed='international-live';
beforeAll(()=>{const supply=generateUSProspectSupply(seed,2026,30,600);prospects=supply.international.slice(0,30).map(id=>({...supply.prospects[id]!,askUSD:10000}));});
function create(askUSD=10000){const clubs=Array.from({length:30},(_,i)=>'club'+String(i).padStart(2,'0'));
 return createUSInternationalSession({seed,year:2026,openedOn:'2026-01-15',negotiationUnitUSD:1,activeFrom:Object.fromEntries(clubs.map(c=>[c,c==='club00'?'2026-07-01':'2026-01-15'])),pools:Object.fromEntries(clubs.map(c=>[c,{initialUSD:6679200,acquiredUSD:0,tradedAwayUSD:0,chargedUSD:0}])),prospects:prospects.map(p=>({...p,askUSD}))});
}
function accepted(source:USInternationalSession,club:string,id:string,date:string){let s=submitUSInternationalOffer(source,club,id,source.prospects[id]!.askUSD*3,date,'easy',20_000_000);const o=s.offers[id]![club]!;if(o.status==='counter')s=submitUSInternationalOffer(s,club,id,o.askUSD,date,'easy',20_000_000);return s;}
it('enforces registration, club start date, cash, pool and roster capacity before first contract',()=>{
 const s=create(10001),id=prospects[0]!.player.id,before=JSON.stringify(s);
 expect(()=>submitUSInternationalOffer(s,'club00',id,10001,'2026-01-15','normal',20000)).toThrow();
 expect(()=>submitUSInternationalOffer(s,'club01',id,10001,'2026-01-15','normal',10000)).toThrow();
 expect(()=>submitUSInternationalOffer(s,'club01',id,7000000,'2026-01-15','normal',10000000)).toThrow();
 const next=accepted(s,'club01',id,'2026-01-15');expect(leadingUSInternationalOffer(next,id)?.status).toBe('accepted');expect(JSON.stringify(s)).toBe(before);
 const options={availableCashUSD:20_000_000,ownedCount:174,maximumOwned:175,level:'Rookie' as const};
 expect(()=>finalizeUSInternationalSigning(next,'club01',id,'2026-01-15',{...options,ownedCount:175})).toThrow();
 const signed=finalizeUSInternationalSigning(next,'club01',id,'2026-01-15',options);
 expect(signed.signing.entry.firstSignedOn).toBe('2026-01-15');expect(signed.signing.player.career).toEqual([]);expect(signed.signing.career.professionalExperienceSeasons).toEqual([]);
 expect(signed.session.signed[id]!.poolChargeUSD).toBe(signed.signing.bonusUSD);expect(checkUSInternationalSession(signed.session)).toBe(true);
 expect(()=>finalizeUSInternationalSigning(signed.session,'club01',id,'2026-01-15',options)).toThrow();
});
it('preserves competing accepted offers and deterministic ownership across JSON resume',()=>{
 const s=create(),id=prospects[0]!.player.id;let next=accepted(s,'club02',id,'2026-07-01');next=accepted(next,'club01',id,'2026-07-01');
 expect(leadingUSInternationalOffer(next,id)!.clubId).toBe('club01');
 const input={availableCashUSD:20_000_000,ownedCount:0,maximumOwned:175,level:'Rookie' as const},copy=JSON.parse(JSON.stringify(next));
 expect(finalizeUSInternationalSigning(next,'club01',id,'2026-07-01',input)).toEqual(finalizeUSInternationalSigning(copy,'club01',id,'2026-07-01',input));
 const signed=finalizeUSInternationalSigning(next,'club01',id,'2026-07-01',input).session;
 signed.pools.club01!.chargedUSD++;expect(checkUSInternationalSession(signed)).toBe(false);
 expect(()=>closeUSInternationalSession(next,'2026-12-15')).toThrow();expect(checkUSInternationalSession(closeUSInternationalSession(next,'2026-12-16'))).toBe(true);
});
it('validates accepted raises without rerolling, reducing the promise or reviving a refused negotiation',()=>{
 const s=create(),id=prospects[0]!.player.id,a=accepted(s,'club01',id,'2026-01-15');
 const raised=submitUSInternationalOffer(a,'club01',id,40000,'2026-01-22','normal',50000);
 expect(checkUSInternationalSession(raised)).toBe(true);expect(raised.offers[id]!.club01!.acceptedUSD).toBe(40000);
 expect(()=>submitUSInternationalOffer(raised,'club01',id,39999,'2026-01-22','normal',50000)).toThrow();
 const changed=structuredClone(raised);changed.offers[id]!.club01!.acceptedUSD=39999;expect(checkUSInternationalSession(changed)).toBe(false);
 changed.offers[id]!.club01!.acceptedUSD=40000;changed.offers[id]!.club01!.history[0]!.response='refused';expect(checkUSInternationalSession(changed)).toBe(false);
});
