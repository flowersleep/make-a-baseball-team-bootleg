import USWorker from '../../../worker/us.worker?worker&inline';
import {advanceUSProgression} from '../progression';
import type {USGameState} from '../state';
import type {USWorkerReply,USWorkerAction} from '../../../worker/us.worker';
import {stepUSHistory} from '../history-session';
import type {USHistoryProgress} from '../historical-initializer';
import type {USLiveMarketProgress} from '../live-market-round';
import {unpackUSWorkerState} from '../worker-state-transfer';
let sequence=0;
/** One bounded job owns one worker. Errors preserve the previous saved state. */
export function runUSProgression(state:USGameState,action:USWorkerAction,progress?:(done:number,total:number)=>void,historyProgress?:(progress:USHistoryProgress)=>void,marketProgress?:(progress:USLiveMarketProgress)=>void):Promise<USGameState>{
 let worker:Worker;
 try{worker=new USWorker();}catch{return Promise.resolve().then(()=>action.type==='history'?stepUSHistory(state,action.maxGames,historyProgress):advanceUSProgression(state,action,progress,marketProgress));}
 const id=++sequence;
 return new Promise((resolve,reject)=>{
  const finish=()=>{worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;worker.terminate();};
  worker.onmessage=(event:MessageEvent<USWorkerReply>)=>{const message=event.data;if(message.id!==id)return;
   if(message.type==='progress')progress?.(message.done,message.total);
   else if(message.type==='marketProgress')marketProgress?.(message.progress);
   else if(message.type==='historyProgress')historyProgress?.(message.progress);
   else{finish();if(message.type==='done'){try{resolve(unpackUSWorkerState(state,message))}catch(e){reject(e)}}else reject(new Error(message.message));}
  };
  worker.onerror=event=>{finish();reject(new Error(event.message));};
  worker.onmessageerror=()=>{finish();reject(new Error('US_RULE:workerMessage'));};
  try{worker.postMessage({id,state,action})}catch(e){finish();reject(e)}
 });
}
