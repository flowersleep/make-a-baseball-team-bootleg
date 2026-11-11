import type { ProfileCashBook, ProfileCashOpening, ProfileCashReceipt, ProfileCashRequest } from './profile-cash-book';

export type CashReadonly<T> = T extends object ? { readonly [K in keyof T]: CashReadonly<T[K]> } : T;
export interface ProfileCashEvidenceContext {
  /** Match club/date/amount/plan and F-est closing identity against a separate approved source. */
  verifyOpeningEvidence(opening: CashReadonly<ProfileCashOpening>): boolean;
  /** Match cause, parties, amount, dates and status against separate authoritative receipts.
   * A nonempty evidenceRef or the same cash book is not independent verification. */
  verifyOperationEvidence(receipt: CashReadonly<ProfileCashReceipt>): boolean;
}
export interface ProfileCashAuthority { kind: 'fully-reconciled-actual-cash'; cashBookId: string; revision: number }
function fail(detail: string): never { throw new Error(`Invalid saved cash book: ${detail}`); }
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
function id(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || forbidden.has(value)) fail('identity');
}
function integer(value: unknown, signed = false): asserts value is number {
  if (!Number.isSafeInteger(value) || !signed && (value as number) < 0) fail('safe cent amount or revision');
}
function year(value: unknown): asserts value is number {
  integer(value); if (value < 1 || value > 9999) fail('year');
}
function date(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value) fail('date');
  year(Number(value.slice(0,4)));
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype,null].includes(Object.getPrototypeOf(value))) fail('plain own record required');
  const descriptors=Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).length !== Object.keys(descriptors).length || Object.values(descriptors).some(d=>!d.enumerable || !Object.hasOwn(d,'value'))) fail('non-JSON record properties');
  return value as Record<string,unknown>;
}
function shape(value: unknown, required: readonly string[], optional: readonly string[]=[]): Record<string,unknown> {
  const o=record(value), allowed=new Set([...required,...optional]);
  if (Object.keys(o).some(key=>!allowed.has(key)) || required.some(key=>!Object.hasOwn(o,key))) fail('record shape');
  return o;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value)!==Array.prototype || Reflect.ownKeys(value).length!==value.length+1) fail('dense JSON list required');
  for(let i=0;i<value.length;i++) { const d=Object.getOwnPropertyDescriptor(value,String(i)); if(!d || !d.enumerable || !Object.hasOwn(d,'value')) fail('list element'); }
  return value;
}
function dictionary(value: unknown): Record<string,unknown> { const o=record(value); Object.keys(o).forEach(id); return o; }
function checkOpening(value: unknown, club: string): void {
  const o=shape(value,['id','clubId','openedOn','amountCents','source']); id(o.id); id(o.clubId); date(o.openedOn); integer(o.amountCents);
  if(o.clubId!==club) fail('opening club does not match account');
  const s=record(o.source); id(s.evidenceRef);
  if(s.kind==='restricted-minor-operations') {
    shape(s,['kind','ownerClubId','evidenceRef']); id(s.ownerClubId);
    if(o.amountCents!==0 || s.ownerClubId===club) fail('restricted operations opening');
  } else if(s.kind==='F-est-carryover') {
    shape(s,['kind','estimate','evidenceRef']); const e=shape(s.estimate,['basis','throughYear','closingCashCents','evidenceRef']);
    if(e.basis!=='F-est') fail('estimate basis'); year(e.throughYear); integer(e.closingCashCents,true); id(e.evidenceRef);
    if(e.closingCashCents!==o.amountCents || e.throughYear>=Number(o.openedOn.slice(0,4))) fail('estimate contradicts opening');
  } else {
    shape(s,['kind','plan','evidenceRef']);
    if(s.kind==='approved-standard-budget' ? s.plan!=='standard' : s.kind!=='owner-operating-capital' || s.plan!=='lean'&&s.plan!=='standard'&&s.plan!=='investment') fail('opening source');
  }
}
function checkRequest(value: unknown, key: string): asserts value is ProfileCashRequest {
  const r=record(value), base=['id','basis','date','category','evidenceRef','accountingYear'];
  id(r.id); if(r.id!==key || r.basis!=='actual') fail('request identity or basis'); date(r.date); id(r.category); id(r.evidenceRef); year(r.accountingYear);
  if(Object.hasOwn(r,'draftYear')) year(r.draftYear);
  if(r.kind==='payment') {
    shape(r,[...base,'kind','amountCents','consumeReservationIds'],['draftYear','fromClubId','toClubId','admission']); integer(r.amountCents);
    const from=Object.hasOwn(r,'fromClubId'),to=Object.hasOwn(r,'toClubId');
    if(from) id(r.fromClubId); if(to) id(r.toClubId);
    if(!from&&!to || from&&to&&r.fromClubId===r.toClubId) fail('payment parties');
    if(from ? r.admission!=='elective'&&r.admission!=='obligation' : Object.hasOwn(r,'admission')) fail('payment admission');
    const consume=list(r.consumeReservationIds); consume.forEach(id);
    if(new Set(consume).size!==consume.length || !from&&consume.length || consume.some((v,i)=>i>0&&(consume[i-1] as string)> (v as string))) fail('consumed reservation IDs');
  } else if(r.kind==='reserve' || r.kind==='release') {
    shape(r,[...base,'kind','clubId','reservationId',...(r.kind==='reserve'?['amountCents']:[])],['draftYear']);
    id(r.clubId); id(r.reservationId); if(r.kind==='reserve') integer(r.amountCents);
  } else fail('request kind');
}
function checkReceipt(value: unknown,key:string): asserts value is ProfileCashReceipt {
  const r=shape(value,['request','status','paidCents','unpaidCents','shortfallCents','recordedOn','shortages'],['paidOn']);
  checkRequest(r.request,key); const q=r.request; date(r.recordedOn);
  for(const amount of [r.paidCents,r.unpaidCents,r.shortfallCents]) integer(amount);
  if(r.recordedOn<q.date) fail('receipt precedes event');
  const shortages=list(r.shortages); let previousDate=r.recordedOn,previousShortfall:unknown;
  for(const [i,value] of shortages.entries()) {
    const short=shape(value,['recordedOn','shortfallCents','evidenceRef']); date(short.recordedOn); integer(short.shortfallCents); id(short.evidenceRef);
    if(q.kind!=='payment' || q.admission!=='obligation' || !q.fromClubId || short.shortfallCents===0 || short.shortfallCents>q.amountCents ||
      short.evidenceRef!==q.evidenceRef || short.recordedOn<previousDate || i===0&&short.recordedOn!==r.recordedOn || short.shortfallCents===previousShortfall) fail('shortage history');
    previousDate=short.recordedOn; previousShortfall=short.shortfallCents;
  }
  if(q.kind==='payment') {
    if(r.status==='paid') {
      date(r.paidOn); if(r.paidOn<previousDate || r.paidCents!==q.amountCents || r.unpaidCents!==0 || r.shortfallCents!==0 || !shortages.length&&r.paidOn!==r.recordedOn) fail('paid receipt');
    } else if(r.status==='unpaid') {
      if(q.admission!=='obligation' || !q.fromClubId || !shortages.length || Object.hasOwn(r,'paidOn') || r.paidCents!==0 || r.unpaidCents!==q.amountCents || r.shortfallCents!==previousShortfall) fail('unpaid receipt');
    } else fail('payment status');
  } else if(r.status!==(q.kind==='reserve'?'reserved':'released') || r.paidCents!==0 || r.unpaidCents!==0 || r.shortfallCents!==0 || shortages.length || Object.hasOwn(r,'paidOn')) fail('reservation receipt');
}
interface AccountTotals { balance:bigint; reserved:bigint; unpaid:bigint; last:string }
interface ReservationChain { reserves:ProfileCashReceipt[]; terminal?:ProfileCashReceipt; club:string }
function lastReceiptDate(r:ProfileCashReceipt):string { return r.paidOn ?? r.shortages.at(-1)?.recordedOn ?? r.recordedOn; }

/** Full load/adopt boundary, not a per-event/pitch check. No repairs, external source assumptions,
 * historical event reconstruction, or mutable/global cache. Dictionary order is not evidence. */
export function assertProfileCashBookSemantics(raw:unknown): asserts raw is ProfileCashBook {
  const root=shape(raw,['version','basis','id','revision','clubs','operations','reservations']);
  if(root.version!==1 || root.basis!=='actual') fail('version or basis'); id(root.id); integer(root.revision);
  const clubs=dictionary(root.clubs),operations=dictionary(root.operations),reservations=dictionary(root.reservations);
  const totals=new Map<string,AccountTotals>(),openingIds=new Set<string>();
  for(const [club,value] of Object.entries(clubs)) {
    const a=shape(value,['opening','balanceCents','reservedCents','unpaidCents','lastProcessedOn']); checkOpening(a.opening,club);
    const opening=a.opening as ProfileCashOpening; if(openingIds.has(opening.id)) fail('duplicate opening ID'); openingIds.add(opening.id);
    for(const n of [a.balanceCents,a.reservedCents,a.unpaidCents]) integer(n); date(a.lastProcessedOn);
    if(a.lastProcessedOn<opening.openedOn || (a.reservedCents as number)>(a.balanceCents as number)) fail('account dates or reserved funds');
    totals.set(club,{balance:BigInt(opening.amountCents),reserved:0n,unpaid:0n,last:opening.openedOn});
  }
  const book=raw as ProfileCashBook, chains=new Map<string,ReservationChain>();
  for(const a of Object.values(book.clubs)) if(a.opening.source.kind==='restricted-minor-operations') {
    const owner=book.clubs[a.opening.source.ownerClubId];
    if(!owner || owner.opening.source.kind==='restricted-minor-operations' || a.opening.openedOn<owner.opening.openedOn) fail('restricted operations owner');
  }
  const touch=(club:string,r:ProfileCashReceipt) => {
    const total=totals.get(club); if(!total) fail('request has an unknown party');
    if(r.request.date<book.clubs[club]!.opening.openedOn) fail('request precedes opening');
    const latest=lastReceiptDate(r); if(latest>total.last) total.last=latest; return total;
  };
  const chain=(reservationId:string,club:string):ReservationChain => {
    const old=chains.get(reservationId); if(old&&old.club!==club) fail('reservation owner changes');
    if(old)return old; const created={club,reserves:[]};chains.set(reservationId,created);return created;
  };
  for(const [key,value] of Object.entries(operations)) {
    checkReceipt(value,key); const r=value,q=r.request;
    if(q.kind==='payment') {
      const from=q.fromClubId?touch(q.fromClubId,r):undefined,to=q.toClubId?touch(q.toClubId,r):undefined;
      if(r.status==='paid'){if(from)from.balance-=BigInt(q.amountCents);if(to)to.balance+=BigInt(q.amountCents);}
      if(r.status==='unpaid')from!.unpaid+=BigInt(q.amountCents);
      for(const rid of q.consumeReservationIds ?? []){const c=chain(rid,q.fromClubId!);if(c.terminal)fail('reservation consumed or released more than once');c.terminal=r;}
    } else {
      touch(q.clubId,r); const c=chain(q.reservationId,q.clubId);
      if(q.kind==='reserve')c.reserves.push(r);
      else{if(c.terminal)fail('reservation consumed or released more than once');c.terminal=r;}
    }
  }
  if(Object.keys(reservations).length!==chains.size) fail('missing or orphan reservation');
  for(const [rid,c] of chains) {
    if(!Object.hasOwn(reservations,rid)||!c.reserves.length)fail('reservation lacks an original reserve');
    const r=shape(reservations[rid],['id','clubId','amountCents','state','lastOperationId','evidenceRef']); id(r.id);id(r.clubId);id(r.lastOperationId);id(r.evidenceRef);integer(r.amountCents);
    if(r.id!==rid||r.clubId!==c.club)fail('reservation identity');
    const last=Object.hasOwn(operations,r.lastOperationId)?operations[r.lastOperationId] as ProfileCashReceipt:undefined;
    if(!last)fail('reservation has no last operation');
    if(c.terminal) {
      const terminal=c.terminal,q=terminal.request;
      if(r.lastOperationId!==q.id || r.amountCents!==0 || c.reserves.some(prior=>prior.recordedOn>terminal.recordedOn))fail('reservation terminal operation or chronology');
      if(q.kind==='release') {
        if(r.state!=='released'||r.evidenceRef!==q.evidenceRef)fail('released reservation');
      } else {
        if(r.state!=='consumed')fail('consumed reservation');
        const latest=c.reserves.reduce((max,prior)=>prior.recordedOn>max?prior.recordedOn:max,'');
        if(!c.reserves.some(prior=>prior.recordedOn===latest&&prior.request.evidenceRef===r.evidenceRef))fail('consumed reservation lost its reserve evidence');
      }
    } else {
      const q=last.request;
      if(q.kind!=='reserve'||q.reservationId!==rid||r.state!=='held'||r.amountCents!==q.amountCents||r.evidenceRef!==q.evidenceRef||c.reserves.some(prior=>prior.recordedOn>last.recordedOn))fail('held reservation final state');
      totals.get(c.club)!.reserved+=BigInt(r.amountCents);
    }
  }
  for(const [club,total] of totals) {
    const a=book.clubs[club]!;
    if(BigInt(a.balanceCents)!==total.balance)fail('balance does not equal opening plus paid inflows minus paid outflows');
    if(BigInt(a.reservedCents)!==total.reserved)fail('reserved funds do not equal held reservations');
    if(BigInt(a.unpaidCents)!==total.unpaid)fail('unpaid funds do not equal outstanding obligations');
    if(a.lastProcessedOn!==total.last)fail('account last processing date has no matching receipt');
  }
  // Retries may advance revision. There is no complete revision/event stream, so enforce only
  // the provable lower bound, never a fabricated exact revision count.
  if(BigInt(root.revision)<BigInt(Object.keys(clubs).length)+BigInt(Object.keys(operations).length))fail('revision predates its openings and operations');
}
function frozenCopy<T>(value:T):CashReadonly<T> {
  const copy=structuredClone(value);const freeze=(v:unknown):void=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}};freeze(copy);return copy as CashReadonly<T>;
}
/** Semantic reconciliation plus mandatory external source checks. This is evidence linkage, not
 * cryptographic authentication. Caller must resolve real authoritative facts, not echo saved refs. */
export function verifyProfileCashAuthority(raw:unknown, context:ProfileCashEvidenceContext):ProfileCashAuthority {
  assertProfileCashBookSemantics(raw);
  if(!context||typeof context.verifyOpeningEvidence!=='function'||typeof context.verifyOperationEvidence!=='function')fail('external evidence resolvers required');
  const before=JSON.stringify(raw);
  for(const a of Object.values(raw.clubs))if(context.verifyOpeningEvidence(frozenCopy(a.opening))!==true)fail('opening has no matching external authority');
  for(const receipt of Object.values(raw.operations))if(context.verifyOperationEvidence(frozenCopy(receipt))!==true)fail('operation has no matching external authority');
  if(JSON.stringify(raw)!==before)fail('external resolver changed the validated book');
  return {kind:'fully-reconciled-actual-cash',cashBookId:raw.id,revision:raw.revision};
}
