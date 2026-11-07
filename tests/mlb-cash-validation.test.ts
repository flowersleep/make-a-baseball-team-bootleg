import { expect, it } from 'vitest';
import { createProfileCashBook, openProfileCashAccount, prepareProfileCash, commitProfileCash, type ProfileCashBook, type ProfileCashOpening, type ProfileCashRequest, type ProfileCashPayment } from '../src/league/profile-cash-book';
import { assertProfileCashBookSemantics, verifyProfileCashAuthority, type ProfileCashEvidenceContext } from '../src/league/profile-cash-validation';
const opening=(clubId:string,amountCents=10000):ProfileCashOpening=>({id:`open:${clubId}`,clubId,openedOn:'2026-01-01',amountCents,source:{kind:'approved-standard-budget',plan:'standard',evidenceRef:`budget:${clubId}`}});
const fact=(id:string,date='2026-07-15')=>({id,basis:'actual' as const,date,accountingYear:2026,evidenceRef:`evidence:${id}`,category:'test-real-core'});
const pay=(id:string,fromClubId:string,amountCents:number,date='2026-07-15'):ProfileCashPayment=>({...fact(id,date),kind:'payment',fromClubId,amountCents,admission:'elective'});
function commit(b:ProfileCashBook,r:ProfileCashRequest,on=r.date){return commitProfileCash(b,prepareProfileCash(b,r,on));}
const hold=(id:string,reservationId:string,amountCents:number,date='2026-07-15'):ProfileCashRequest=>({...fact(id,date),kind:'reserve',clubId:'a',reservationId,amountCents});
function fixture(){
 const b=createProfileCashBook('saved-book');openProfileCashAccount(b,opening('a'));openProfileCashAccount(b,opening('b',5000));
 openProfileCashAccount(b,{...opening('c',0),source:{kind:'owner-operating-capital',plan:'lean',evidenceRef:'separate-owner-capital'}});
 openProfileCashAccount(b,{...opening('d',2000),source:{kind:'F-est-carryover',evidenceRef:'transition:d',estimate:{basis:'F-est',throughYear:2025,closingCashCents:2000,evidenceRef:'estimated-close:d'}}});
 commit(b,hold('reserve-tax','tax',1000));commit(b,hold('reserve-bonus','bonus',2000));
 commit(b,hold('increase-bonus','bonus',2500,'2026-07-16'));
 commit(b,{...fact('release-tax','2026-07-16'),kind:'release',clubId:'a',reservationId:'tax'});
 commit(b,hold('reserve-future','future',1000,'2026-07-16'));
 const transfer:ProfileCashPayment={...pay('transfer','a',12000,'2026-07-17'),toClubId:'b',admission:'obligation',consumeReservationIds:['bonus'],draftYear:2025};
 commit(b,transfer);commit(b,{...fact('inflow-1','2026-07-18'),kind:'payment',toClubId:'a',amountCents:1000});commit(b,transfer,'2026-07-18');
 commit(b,{...fact('inflow-2','2026-07-19'),kind:'payment',toClubId:'a',amountCents:2000});commit(b,transfer,'2026-07-20');
 commit(b,pay('external-out','b',500,'2026-07-20'));
 commit(b,{...pay('still-due','a',4000,'2026-07-21'),admission:'obligation'});
 return b;
}
function freeze<T>(v:T):T {if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
function rejected(b:unknown,pattern?:RegExp){const before=JSON.stringify(b);expect(()=>assertProfileCashBookSemantics(freeze(b))).toThrow(pattern);expect(JSON.stringify(b)).toBe(before);}
const reorder=(v:unknown):unknown=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reorder(x)])):v;

it('reconciles real core inflows, transfers, reservations and unpaid-to-paid retries without mutation',()=>{
 const b=fixture(),before=JSON.stringify(b);freeze(b);assertProfileCashBookSemantics(b);expect(JSON.stringify(b)).toBe(before);
 expect(b.clubs.a).toMatchObject({balanceCents:1000,reservedCents:1000,unpaidCents:4000,lastProcessedOn:'2026-07-21'});
 expect(b.clubs.b!.balanceCents).toBe(16500);expect(b.operations.transfer!.shortages.map(x=>x.shortfallCents)).toEqual([3000,2000]);
 assertProfileCashBookSemantics(JSON.parse(before));assertProfileCashBookSemantics(reorder(b));
});
it('accepts actual duplicate replay without requiring a fabricated exact revision stream',()=>{
 const b=fixture(),before=JSON.stringify(b),paid=b.operations.transfer!.request;
 expect(commit(b,paid,'2026-07-25').changed).toBe(false);expect(JSON.stringify(b)).toBe(before);assertProfileCashBookSemantics(b);
 const pending=b.operations['still-due']!.request;expect(commit(b,pending,'2026-07-25').changed).toBe(false);expect(JSON.stringify(b)).toBe(before);
 const later=structuredClone(b);later.revision+=100;assertProfileCashBookSemantics(later); // Exact historical revision count is not an asserted proof.
});
it('accepts explicit empty books, zero cash and canonical null-prototype maps after JSON cloning',()=>{
 assertProfileCashBookSemantics(createProfileCashBook('empty'));
 const b=fixture();for(const name of ['clubs','operations','reservations'] as const)Object.setPrototypeOf(b[name],null);
 assertProfileCashBookSemantics(b);assertProfileCashBookSemantics(structuredClone(b));
});
const corruptions:[string,(b:any)=>void][]=[
 ['boxed-plan',b=>{b.clubs.c.opening.source.plan=new String('lean');}],['boxed-admission',b=>{b.operations['external-out'].request.admission=new String('elective');}],
 ['balance',b=>{b.clubs.a.balanceCents++;}],['reserve-total',b=>{b.clubs.b.reservedCents=1;}],['unpaid-total',b=>{b.clubs.a.unpaidCents--;}],
 ['duplicate-opening',b=>{b.clubs.b.opening.id=b.clubs.a.opening.id;}],['opening-club',b=>{b.clubs.a.opening.clubId='b';}],
 ['estimate-origin',b=>{b.clubs.d.opening.source.estimate.closingCashCents++;}],['estimate-year',b=>{b.clubs.d.opening.source.estimate.throughYear=2026;}],
 ['unapproved-source',b=>{b.clubs.c.opening.source.plan='invented';}],['unsafe-money',b=>{b.clubs.a.balanceCents=Number.MAX_SAFE_INTEGER+1;}],
 ['negative-revision',b=>{b.revision=-1;}],['old-revision',b=>{b.revision=0;}],['wrong-version',b=>{b.version=2;}],
 ['unknown-payer',b=>{b.operations['external-out'].request.fromClubId='missing';}],['self-transfer',b=>{b.operations.transfer.request.toClubId='a';}],
 ['operation-id',b=>{b.operations.transfer.request.id='elsewhere';}],['invalid-date',b=>{b.operations.transfer.paidOn='2026-02-30';}],
 ['before-opening',b=>{b.operations.transfer.request.date='2025-12-31';}],['missing-party',b=>{delete b.operations['inflow-1'].request.toClubId;}],
 ['estimated-payment',b=>{b.operations.transfer.request.basis='F-est';}],['missing-admission',b=>{delete b.operations.transfer.request.admission;}],
 ['fake-paid-amount',b=>{b.operations.transfer.paidCents--;}],['fake-unpaid-amount',b=>{b.operations['still-due'].unpaidCents--;}],
 ['unpaid-elective',b=>{b.operations['still-due'].request.admission='elective';}],['unpaid-paid-date',b=>{b.operations['still-due'].paidOn='2026-07-21';}],
 ['shortage-evidence',b=>{b.operations.transfer.shortages[0].evidenceRef='other';}],['shortage-repeated',b=>{b.operations.transfer.shortages[1].shortfallCents=3000;}],
 ['shortage-reversed',b=>{b.operations.transfer.shortages[1].recordedOn='2026-07-16';}],['shortage-zero',b=>{b.operations['still-due'].shortages[0].shortfallCents=0;}],
 ['last-date',b=>{b.clubs.b.lastProcessedOn='2026-07-21';}],['orphan-reservation',b=>{b.reservations.orphan={...b.reservations.future,id:'orphan'};}],
 ['missing-reservation',b=>{delete b.reservations.bonus;}],['reservation-owner',b=>{b.reservations.future.clubId='b';}],
 ['reservation-last-op',b=>{b.reservations.future.lastOperationId='external-out';}],['held-value',b=>{b.reservations.future.amountCents++;}],
 ['consumed-evidence',b=>{b.reservations.bonus.evidenceRef='evidence:reserve-bonus';}],['release-evidence',b=>{b.reservations.tax.evidenceRef='evidence:reserve-tax';}],
 ['consumed-held',b=>{b.reservations.bonus.state='held';}],['duplicate-consumption',b=>{b.operations['still-due'].request.consumeReservationIds=['bonus'];}],
 ['foreign-reservation',b=>{b.operations['external-out'].request.consumeReservationIds=['future'];}],['duplicate-reservation-id',b=>{b.operations.transfer.request.consumeReservationIds=['bonus','bonus'];}],
 ['reserve-after-consumption',b=>{b.operations['increase-bonus'].recordedOn='2026-07-18';}],['unsupported-field',b=>{b.hiddenSubsidy=100;}],
];
it.each(corruptions)('rejects %s corruption atomically',(_name,damage)=>{const b=fixture();damage(b);rejected(b);});
it('rejects inherited/hostile records before invoking accessors, and rejects symbols and sparse lists',()=>{
 for(const mutate of [
  (b:any)=>Object.setPrototypeOf(b.clubs,{hidden:b.clubs.a}),
  (b:any)=>{b.operations=Object.create(b.operations);},
  (b:any)=>{Object.defineProperty(b.clubs,'__proto__',{value:b.clubs.a,enumerable:true});},
  (b:any)=>{b[Symbol('hidden')]=1;},
  (b:any)=>{delete b.operations.transfer.shortages[0];},
 ]){const b=fixture();mutate(b);expect(()=>assertProfileCashBookSemantics(b)).toThrow();}
 const b=fixture();let reads=0;Object.defineProperty(b.clubs.a,'balanceCents',{get(){reads++;return 1000;},enumerable:true});
 expect(()=>assertProfileCashBookSemantics(b)).toThrow(/non-JSON/);expect(reads).toBe(0);
});
it('does not treat same-book conservation as proof of a capital source or actual payment cause',()=>{
 const b=fixture();const openings=new Map(Object.values(b.clubs).map(a=>[a.opening.id,JSON.stringify(a.opening)])),receipts=new Map(Object.entries(b.operations).map(([id,r])=>[id,JSON.stringify(r)]));
 // These stand-ins model independently retained authority. They are not production resolvers.
 const context:ProfileCashEvidenceContext={verifyOpeningEvidence:o=>openings.get(o.id)===JSON.stringify(o),verifyOperationEvidence:r=>receipts.get(r.request.id)===JSON.stringify(r)};
 expect(verifyProfileCashAuthority(b,context)).toEqual({kind:'fully-reconciled-actual-cash',cashBookId:b.id,revision:b.revision});
 const fakeOrigin=structuredClone(b);fakeOrigin.clubs.a!.opening.amountCents+=500;fakeOrigin.clubs.a!.balanceCents+=500;
 assertProfileCashBookSemantics(fakeOrigin);expect(()=>verifyProfileCashAuthority(fakeOrigin,context)).toThrow(/opening.*authority/);
 const fakeCause=structuredClone(b),r=fakeCause.operations['external-out']!;if(r.request.kind!=='payment')throw Error('fixture');r.request.amountCents++;r.paidCents++;fakeCause.clubs.b!.balanceCents--;
 assertProfileCashBookSemantics(fakeCause);expect(()=>verifyProfileCashAuthority(fakeCause,context)).toThrow(/operation.*authority/);
 expect(()=>verifyProfileCashAuthority(b,undefined as any)).toThrow(/resolvers/);
});
it('passes only frozen copies to source resolvers and detects a changed source before adoption',()=>{
 const b=fixture(),before=JSON.stringify(b);let count=0;
 const context:ProfileCashEvidenceContext={verifyOpeningEvidence(o){expect(Object.isFrozen(o)).toBe(true);expect(Object.isFrozen(o.source)).toBe(true);count++;return true;},verifyOperationEvidence(r){expect(Object.isFrozen(r.request)).toBe(true);expect(Object.isFrozen(r.shortages)).toBe(true);count++;return true;}};
 verifyProfileCashAuthority(b,context);expect(count).toBe(Object.keys(b.clubs).length+Object.keys(b.operations).length);expect(JSON.stringify(b)).toBe(before);
 expect(()=>verifyProfileCashAuthority(b,{...context,verifyOpeningEvidence(){b.revision++;return true;}})).toThrow(/resolver changed/);
});
