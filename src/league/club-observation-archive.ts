/** Lossless archive for completed seasons; active books remain fast numeric accumulators. */
import type { ObservationPark,ObservationSeason } from './club-observations';
import { observationBalls,validObservations } from './club-observations';
import { packRows,unpackRows } from '../content/data/observation-codec';
export interface ObservationArchive {v:1;packed:{c:string;p:Record<string,string>}}
export type ObservationRecord=ObservationSeason|ObservationArchive;
const decoded=new WeakMap<ObservationArchive,ObservationSeason>();
export function archiveObservations(book:ObservationSeason):ObservationArchive {
 const count:number[][]=[];
 for(const [tag,key] of ['bat','pit','pitchCounts'].entries())for(const [code,row] of Object.entries(book[key as 'bat'|'pit'|'pitchCounts']??{}))count.push([tag,Number(code),...row]);
 const parks:Record<string,string>={};
 for(const [id,p] of Object.entries(book.parks)){
  const rows:number[][]=[];
  for(const [tag,key] of ['b','p','f','r'].entries())if(p[key as 'b'|'p'|'f'|'r'])rows.push([tag,...p[key as 'b'|'p'|'f'|'r']!]);
  for(const [code,r] of Object.entries(p.spin??{}))rows.push([4,Number(code),...r]);
  for(const [date,r] of Object.entries(p.form??{}))rows.push([5,Number(date.replaceAll('-','')),...r]);
  for(const [pos,r] of Object.entries(p.field??{}))rows.push([6,Number(pos),...r]);
  for(const [angle,n] of Object.entries(p.attack??{}))rows.push([7,Number(angle),n]);
  // Exact point strings are already compact: carry them unchanged instead of decoding every winter.
  parks[id]=`${packRows(rows)}!${p.ev??''}!${p.against??''}`;
 }
 return {v:1,packed:{c:packRows(count),p:parks}};
}
export function openObservations(record:ObservationRecord):ObservationSeason {
 if(!('packed' in record))return record;
 const cached=decoded.get(record);if(cached)return cached;
 const book:ObservationSeason={v:1,parks:{}};
 for(const [tag,key,...row] of unpackRows(record.packed.c)){
  const target=(['bat','pit','pitchCounts'] as const)[tag!];if(!target)throw Error('Invalid observation count tag');
  (book[target]??={})[key!]=row;
 }
 for(const [id,encoded] of Object.entries(record.packed.p)){
  if(!id||['__proto__','constructor','prototype'].includes(id))throw Error('Invalid observation park identity');
  const p:ObservationPark={};book.parks[id]=p;
  const parts=encoded.split('!');const [meta,ev,against]=parts;if(parts.length!==1&&parts.length!==3)throw Error('Invalid observation archive fields');
  if(ev)p.ev=ev;if(against)p.against=against;
  for(const [tag,...r] of unpackRows(meta!)){
   if(tag!==undefined&&tag>=0&&tag<4){p[(['b','p','f','r'] as const)[tag!]!]=r;continue;}
   if(tag===4)(p.spin??={})[r[0]!]=r.slice(1);
   else if(tag===5){const d=String(r[0]);(p.form??={})[`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`]=r.slice(1);}
   else if(tag===6)(p.field??={})[r[0]!]=r.slice(1);
   else if(tag===7)(p.attack??={})[r[0]!]=r[1]!;
   else if(tag===8||tag===9){if(r.length%2)throw Error('Invalid observation pairs');const pairs:number[][]=[];for(let i=0;i<r.length;i+=2)pairs.push([r[i]!,r[i+1]!]);p[tag===8?'ev':'against']=packRows(pairs);}
   else throw Error('Invalid observation park tag');
  }
 }
 if(!validObservations(book))throw Error('Invalid observation archive');decoded.set(record,book);return book;
}
export function validObservationRecord(value:unknown):boolean {
 if(value===undefined)return true;
 if(!value||typeof value!=='object'||!('packed' in value))return validObservations(value);
 try{const r=value as ObservationArchive;if(r.v!==1||!r.packed||typeof r.packed.c!=='string'||!r.packed.p||typeof r.packed.p!=='object'||Array.isArray(r.packed.p)||Object.keys(r.packed.p).length>128)return false;return validObservations(openObservations(r));}catch{return false;}
}
