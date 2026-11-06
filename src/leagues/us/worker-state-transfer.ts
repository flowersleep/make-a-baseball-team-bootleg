/** Live workers read complete archives, but need not send the same immutable
 * receipts back as another heap-sized copy. References exist only on the worker
 * wire; native saves always contain the complete ordinary game state. */
import type {USGameState} from './state';
const paths=['archives','completedSeasons','budget.forecasts','budget.winters','budget.actuals'] as const;
type ArchivePath=typeof paths[number];
type References=Partial<Record<ArchivePath,Record<number,number>>>;
export interface USWorkerStatePacket {state:USGameState;archiveRefs?:References}
const archive=(s:USGameState,key:ArchivePath):unknown[]|undefined=>{
 const r=s.records;if(!r)return undefined;
 return key==='archives'?r.archives:key==='completedSeasons'?r.completedSeasons:key==='budget.forecasts'?r.budget?.forecasts:key==='budget.winters'?r.budget?.winters:r.budget?.actuals;
};
function withArchives(s:USGameState,changed:Partial<Record<ArchivePath,unknown[]>>):USGameState {
 if(!Object.keys(changed).length)return s;
 if(!s.records)throw new Error('US_RULE:workerArchive');
 const records={...s.records,...(Object.keys(changed).some(k=>k.startsWith('budget.'))?{budget:{...s.records.budget}}:{})};
 for(const key of paths)if(changed[key]){
  const target=key.startsWith('budget.')?records.budget:records;
  if(!target)throw new Error('US_RULE:workerArchive');
  (target as unknown as Record<string,unknown>)[key.split('.').at(-1)!]=changed[key];
 }
 return {...s,records} as USGameState;
}
export function packUSWorkerState(source:USGameState,next:USGameState):USWorkerStatePacket {
 const refs:References={},changed:Partial<Record<ArchivePath,unknown[]>>={};
 for(const key of paths){
  const before=archive(source,key),after=archive(next,key);if(!before?.length||!after?.length)continue;
  const positions=new Map(before.map((row,index)=>[row,index])),links:Record<number,number>={};
  const rows=after.map((row,index)=>{
   const old=positions.get(row);
   if(row===null||typeof row!=='object'||old===undefined)return row;
   links[index]=old;return null;
  });
  if(Object.keys(links).length){refs[key]=links;changed[key]=rows;}
 }
 return Object.keys(refs).length?{state:withArchives(next,changed),archiveRefs:refs}:{state:next};
}
export function unpackUSWorkerState(source:USGameState,packet:USWorkerStatePacket):USGameState {
 if(!packet.archiveRefs)return packet.state;
 const changed:Partial<Record<ArchivePath,unknown[]>>={};
 for(const [rawKey,links] of Object.entries(packet.archiveRefs)){
  if(!paths.includes(rawKey as ArchivePath)||!links||typeof links!=='object'||Array.isArray(links))throw new Error('US_RULE:workerArchive');
  const key=rawKey as ArchivePath,before=archive(source,key),wire=archive(packet.state,key);
  if(!before||!wire||!Array.isArray(wire))throw new Error('US_RULE:workerArchive');
  const rows=[...wire];
  for(const [rawIndex,old] of Object.entries(links)){
   const index=Number(rawIndex);
   if(String(index)!==rawIndex||!Number.isSafeInteger(index)||index<0||index>=rows.length||rows[index]!==null||!Number.isSafeInteger(old)||old<0||old>=before.length||!before[old]||typeof before[old]!=='object')throw new Error('US_RULE:workerArchive');
   rows[index]=before[old];
  }
  changed[key]=rows;
 }
 return withArchives(packet.state,changed);
}
